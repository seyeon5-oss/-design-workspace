// Google Gemini API 연결 (무료 키 사용 가능)
// 키는 이 브라우저(localStorage)에만 저장되고, 코드·GitHub에는 올라가지 않는다.

import type { SourceType, WorkspaceData } from "./types";
import { askClaude, insideClaude } from "./claudeHost";

// Claude 안에서는 Claude가, 그 밖에서는 Gemini 키가 AI를 맡는다.
export function aiAvailable(): boolean {
  return insideClaude() || !!getApiKey();
}

export function aiEngine(): "claude" | "gemini" {
  return insideClaude() ? "claude" : "gemini";
}

const KEY_STORAGE = "rw-gemini-key";
const MODEL_STORAGE = "rw-gemini-model";
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";

export const SOURCE_TYPE_LIST: SourceType[] = ["논문", "기사", "통계", "보고서", "인터뷰", "설문", "현장 조사", "공간 사례"];

function safeGet(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function safeSet(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* 저장 불가 환경은 무시 */
  }
}

export function getApiKey(): string {
  return safeGet(KEY_STORAGE);
}

// 키에 들어갈 수 있는 글자만 남긴다 (영문·숫자·. _ -)
export function cleanKey(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, "");
}

export function looksLikeKey(value: string): boolean {
  return /^[A-Za-z0-9._-]{30,}$/.test(value);
}

export function setApiKey(value: string) {
  safeSet(KEY_STORAGE, cleanKey(value));
}

export function getModel(): string {
  return safeGet(MODEL_STORAGE) || DEFAULT_MODEL;
}

export function setModel(value: string) {
  safeSet(MODEL_STORAGE, value.trim() === DEFAULT_MODEL ? "" : value.trim());
}

export interface WebLink {
  title: string;
  url: string;
}

export interface AiReply {
  text: string;
  links: WebLink[];
  searched: boolean;
}

interface GeminiPart {
  text?: string;
}

interface GeminiResponse {
  candidates?: {
    content?: { parts?: GeminiPart[] };
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] };
  }[];
  error?: { message?: string; status?: string; code?: number };
}

export class AiError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
  }
}

function friendlyError(status: number, message: string): string {
  if (status === 400 && /api key/i.test(message)) return "API 키가 올바르지 않아요. 키를 다시 확인해 주세요.";
  if (status === 401 || status === 403) return "API 키를 쓸 수 없어요. 키를 다시 확인해 주세요.";
  if (status === 404) return "모델 이름을 찾을 수 없어요. 설정에서 모델 이름을 확인해 주세요.";
  if (status === 429) return "무료 사용 횟수를 잠깐 넘었어요. 1분쯤 뒤에 다시 눌러 주세요.";
  if (status >= 500) return "구글 서버가 잠깐 바빠요. 잠시 뒤 다시 시도해 주세요.";
  return message || "AI 요청에 실패했어요.";
}

const FALLBACK_MODELS = ["gemini-3.1-flash-lite", "gemini-3.8-flash"];
const TIMEOUT_MS = 45000;

async function callGemini(prompt: string, useSearch: boolean, model = getModel(), temperature?: number): Promise<AiReply> {
  const key = cleanKey(getApiKey());
  if (!key) throw new AiError("먼저 설정에서 API 키를 넣어 주세요.");
  if (!looksLikeKey(key)) throw new AiError("API 키가 잘못 붙여졌어요. 설정에서 키를 다시 붙여 넣어 주세요.");
  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
  };
  if (useSearch) body.tools = [{ google_search: {} }];
  if (temperature !== undefined) body.generationConfig = { temperature };
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: controller.signal,
      },
    );
  } catch {
    throw new AiError("응답이 너무 오래 걸려요. 잠시 뒤 다시 시도해 주세요.", 504);
  } finally {
    window.clearTimeout(timer);
  }
  const json = (await response.json().catch(() => ({}))) as GeminiResponse;
  if (!response.ok) throw new AiError(friendlyError(response.status, json.error?.message ?? ""), response.status);
  const candidate = json.candidates?.[0];
  const text = (candidate?.content?.parts ?? []).map((part) => part.text ?? "").join("").trim();
  const links: WebLink[] = [];
  for (const chunk of candidate?.groundingMetadata?.groundingChunks ?? []) {
    if (chunk.web?.uri && !links.some((link) => link.url === chunk.web?.uri)) {
      links.push({ title: chunk.web.title ?? chunk.web.uri, url: chunk.web.uri });
    }
  }
  if (!text) throw new AiError("AI가 답을 만들지 못했어요. 질문을 조금 바꿔서 다시 해 주세요.");
  return { text, links, searched: useSearch };
}

// 인터넷 검색을 먼저 시도하고, 무료 키에서 검색이 막히면 검색 없이 답한다.
// 검색 → 검색 없이 → 가벼운 모델 순서로 시도한다. 키 문제는 바로 알려 준다.
function retryable(error: unknown): boolean {
  if (!(error instanceof AiError) || /키/.test(error.message)) return false;
  const status = error.status ?? 0;
  return status === 400 || status === 403 || status === 404 || status === 429 || status >= 500;
}

export async function ask(prompt: string, wantSearch: boolean, temperature?: number): Promise<AiReply> {
  if (insideClaude()) return askClaude(prompt, wantSearch);
  const models = [getModel(), ...FALLBACK_MODELS.filter((model) => model !== getModel())];
  const attempts: [string, boolean][] = [];
  models.forEach((model, index) => {
    if (wantSearch && index < 2) attempts.push([model, true]);
    attempts.push([model, false]);
  });
  let lastError: unknown = new AiError("AI 요청에 실패했어요.");
  for (const [model, search] of attempts) {
    try {
      return await callGemini(prompt, search, model, temperature);
    } catch (error) {
      lastError = error;
      if (!retryable(error)) throw error;
    }
  }
  throw lastError;
}

export function projectContext(data: WorkspaceData): string {
  const lines: string[] = [];
  if (data.candidates.length) lines.push(`사회문제 후보: ${data.candidates.map((item) => item.title).join(", ")}`);
  if (data.questions.length) lines.push(`조사 질문: ${data.questions.map((item) => item.title).join(" / ")}`);
  if (data.sources.length) lines.push(`이미 모은 자료: ${data.sources.slice(0, 15).map((item) => item.title).join(", ")}`);
  return lines.length ? lines.join("\n") : "아직 입력한 내용이 없음";
}

// 실제로 있는 검색 사이트만 쓴다. AI는 검색어와 사이트만 고르고, 자료 자체는 지어내지 않는다.
export const SEARCH_SITES = {
  kosis: { name: "KOSIS 국가통계포털", kind: "통계", url: (q: string) => `https://kosis.kr/search/search.do?query=${encodeURIComponent(q)}` },
  seoul: { name: "서울 열린데이터광장", kind: "통계", url: (q: string) => `https://data.seoul.go.kr/dataList/datasetList.do?searchValue=${encodeURIComponent(q)}` },
  riss: { name: "RISS 학술연구정보", kind: "논문", url: (q: string) => `https://www.riss.kr/search/Search.do?isDetailSearch=N&searchGubun=true&viewYn=OP&query=${encodeURIComponent(q)}` },
  dbpia: { name: "DBpia 논문", kind: "논문", url: (q: string) => `https://www.dbpia.co.kr/search/topSearch?searchOption=all&query=${encodeURIComponent(q)}` },
  scholar: { name: "구글 학술검색", kind: "논문", url: (q: string) => `https://scholar.google.com/scholar?q=${encodeURIComponent(q)}` },
  news: { name: "네이버 뉴스", kind: "기사", url: (q: string) => `https://search.naver.com/search.naver?where=news&query=${encodeURIComponent(q)}` },
  policy: { name: "정책브리핑", kind: "보고서", url: (q: string) => `https://www.korea.kr/search/searchList.do?srchWord=${encodeURIComponent(q)}` },
  archdaily: { name: "ArchDaily 공간 사례", kind: "공간 사례", url: (q: string) => `https://www.archdaily.com/search/all?q=${encodeURIComponent(q)}` },
  google: { name: "구글 검색", kind: "기타", url: (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
} as const;

export type SearchSiteId = keyof typeof SEARCH_SITES;

export interface SearchPlan {
  need: string;
  keyword: string;
  site: SearchSiteId;
  tip: string;
}

export function searchPlanPrompt(topic: string, context: string): string {
  return [
    "너는 실내디자인 졸업작품 리서치를 돕는 깐깐한 조교야.",
    `주제: ${topic}`,
    `학생의 현재 리서치 상황:\n${context}`,
    "학생이 직접 찾아야 할 자료를 6개 정해 줘. 자료 제목이나 숫자를 지어내지 말고, '무엇을 확인할지'와 '어디서 어떤 검색어로 찾을지'만 알려 줘.",
    "통계·논문·기사·공간 사례가 골고루 섞이게 해. 검색어는 그 사이트에서 실제로 결과가 나올 만큼 짧게(2~4단어).",
    `사이트는 이 중에서만 골라: ${Object.entries(SEARCH_SITES).map(([id, site]) => `${id}(${site.name})`).join(", ")}`,
    "tip에는 찾을 때 조심할 점(오래된 자료, 표본이 작음, 정의가 다름 등)을 한 문장으로.",
    "아래 JSON 배열만 출력해.",
    '[{"need":"확인할 것","keyword":"검색어","site":"kosis","tip":"조심할 점"}]',
  ].join("\n");
}

export function parseSearchPlans(reply: AiReply): SearchPlan[] {
  const match = reply.text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(match[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => {
      const text = (key: string) => (typeof item[key] === "string" ? (item[key] as string).trim() : "");
      const site = (text("site") in SEARCH_SITES ? text("site") : "google") as SearchSiteId;
      return { need: text("need"), keyword: text("keyword"), site, tip: text("tip") };
    })
    .filter((item) => item.keyword);
}

export function askPrompt(question: string, context: string): string {
  return [
    "너는 실내디자인 학과 졸업작품 리서치를 돕는 조수야.",
    `학생의 현재 리서치 상황:\n${context}`,
    `질문: ${question}`,
    "쉬운 한국어로 짧게 답해 줘. 할 일 위주로, 5줄 이내. 확실하지 않은 사실은 확실하지 않다고 말해.",
  ].join("\n");
}

export interface CriterionScore {
  score: number;
  reason: string;
}

// 문제 후보를 기준별로 1~5점 평가한다. 결과는 기준 id → 점수·이유.
export async function scoreCandidate(
  candidate: { title: string; background: string; causes: string; affectedUsers: string; existingSolutions: string; limitations: string; spatialPotential: string; feasibility: string },
  criteria: { id: string; name: string }[],
): Promise<Record<string, CriterionScore>> {
  const info = [
    `문제: ${candidate.title}`,
    candidate.affectedUsers && `영향받는 사람: ${candidate.affectedUsers}`,
    candidate.background && `사회적 배경: ${candidate.background}`,
    candidate.causes && `원인: ${candidate.causes}`,
    candidate.existingSolutions && `기존 해결책: ${candidate.existingSolutions}`,
    candidate.limitations && `한계: ${candidate.limitations}`,
    candidate.spatialPotential && `공간 개입 가능성 메모: ${candidate.spatialPotential}`,
    candidate.feasibility && `실현 가능성 메모: ${candidate.feasibility}`,
  ].filter(Boolean).join("\n");
  const prompt = [
    "너는 실내디자인 졸업작품 주제를 심사하는 깐깐한 지도교수야. 칭찬보다 냉정한 평가가 목적이야.",
    "아래 사회문제를 기준마다 하나씩 따져서 1~5점을 매겨.",
    "",
    "[채점 규칙]",
    "- 3점이 보통이다. 4점은 분명한 근거가 있을 때만, 5점은 아주 예외적일 때만 준다.",
    "- 학생이 적은 정보만 근거로 삼아라. 정보가 비어 있거나 막연하면 그 항목은 2~3점으로 깎는다.",
    "- 주제가 넓고 막연하면(대상·장소·규모가 안 정해짐) 감점한다.",
    "- 각 기준마다 먼저 '좋은 점'과 '약한 점'을 하나씩 찾고, 그다음 점수를 정한다.",
    "",
    "[기준별 판단 포인트]",
    "- 사회적 영향: 영향받는 사람이 얼마나 많고 구체적인가, 피해가 실제로 확인되는가",
    "- 시급성: 지금 해결해야 할 이유(증가 추세, 정책 공백 등)가 있는가",
    "- 공간 개입 가능성: 공간 디자인으로 바꿀 수 있는 부분이 분명한가, 아니면 제도·돈·프로그램 문제에 가까운가",
    "- 실현 가능성: 졸업작품 범위(대지·규모·자료 확보) 안에서 구체적으로 풀 수 있는가",
    "- 그 밖의 기준은 이름 뜻 그대로 판단",
    "",
    "[학생이 적은 내용]",
    info,
    "",
    `기준: ${criteria.map((criterion, index) => `${index + 1}. ${criterion.name}`).join(", ")}`,
    "",
    "아래 JSON 배열만 출력해. 기준 순서대로. 문장은 쉬운 한국어로 짧게.",
    '[{"criterion":"기준 이름","good":"좋은 점","weak":"약한 점","score":3}]',
  ].join("\n");
  const reply = await ask(prompt, false, 0.2);
  const match = reply.text.match(/\[[\s\S]*\]/);
  if (!match) throw new AiError("AI가 점수를 정리하지 못했어요. 다시 눌러 주세요.");
  let raw: unknown;
  try {
    raw = JSON.parse(match[0]);
  } catch {
    throw new AiError("AI가 점수를 정리하지 못했어요. 다시 눌러 주세요.");
  }
  if (!Array.isArray(raw)) throw new AiError("AI가 점수를 정리하지 못했어요. 다시 눌러 주세요.");
  const result: Record<string, CriterionScore> = {};
  criteria.forEach((criterion, index) => {
    const items = raw as Record<string, unknown>[];
    const item = items.find((entry) => entry && entry.criterion === criterion.name) ?? items[index];
    const score = Math.round(Number(item?.score));
    if (score >= 1 && score <= 5) {
      const text = (key: string) => (typeof item?.[key] === "string" ? (item[key] as string).trim() : "");
      const reason = [text("good") && `좋은 점: ${text("good")}`, text("weak") && `약한 점: ${text("weak")}`, text("reason")].filter(Boolean).join("\n");
      result[criterion.id] = { score, reason };
    }
  });
  if (!Object.keys(result).length) throw new AiError("AI가 점수를 정리하지 못했어요. 다시 눌러 주세요.");
  return result;
}

export interface DraftQuestion {
  step: string;
  title: string;
  hypothesis: string;
  verify: string;
  requiredMaterials: string;
  methods: string;
  falsificationMaterials: string;
  critique: string;
}

// 문제 후보 하나에서 단계별 조사 질문을 뽑는다. 아주 비판적으로.
export async function generateQuestions(
  candidate: { title: string; background: string; causes: string; affectedUsers: string; existingSolutions: string; limitations: string; spatialPotential: string; feasibility: string; rationales: Record<string, string> },
  existingQuestions: string[],
): Promise<DraftQuestion[]> {
  const info = [
    `문제: ${candidate.title}`,
    candidate.affectedUsers && `영향받는 사람: ${candidate.affectedUsers}`,
    candidate.background && `사회적 배경: ${candidate.background}`,
    candidate.causes && `원인: ${candidate.causes}`,
    candidate.existingSolutions && `기존 해결책: ${candidate.existingSolutions}`,
    candidate.limitations && `한계: ${candidate.limitations}`,
    candidate.spatialPotential && `공간 개입 가능성 메모: ${candidate.spatialPotential}`,
    candidate.feasibility && `실현 가능성 메모: ${candidate.feasibility}`,
    Object.values(candidate.rationales).filter(Boolean).length ? `평가 근거 메모: ${Object.values(candidate.rationales).filter(Boolean).join(" / ")}` : "",
  ].filter(Boolean).join("\n");
  const prompt = [
    "너는 실내디자인 졸업작품 리서치를 심사하는 매우 비판적인 지도교수야. 듣기 좋은 말은 하지 마.",
    "아래 사회문제를 조사하기 위한 질문을 단계 순서대로 하나씩 뽑아.",
    "",
    "[단계] 아래 5단계마다 질문 1개씩, 총 5개",
    "1. 실태: 문제가 실제로 얼마나, 누구에게 일어나는가",
    "2. 원인: 왜 생기는가, 그중 공간(환경) 탓인 부분은 무엇인가",
    "3. 사용자: 당사자는 실제로 무엇을 원하고 어떻게 행동하는가",
    "4. 공간: 지금 공간의 어떤 점이 문제를 키우거나 줄이는가",
    "5. 기존 사례: 이미 있는 공간·정책은 왜 충분하지 않은가",
    "",
    "[비판 규칙]",
    "- 질문은 한 문장, 자료로 답을 확인할 수 있게 구체적으로(대상·장소·범위). 막연한 질문 금지.",
    "- 가설은 틀릴 수 있게 써. 결론을 미리 정해 둔 가설이면 critique에서 지적해.",
    "- critique에는 이 질문의 약점, 생길 수 있는 편향, 학생이 놓치기 쉬운 점을 날카롭게 2가지 써.",
    "- 반증 자료에는 가설이 틀렸다고 보여 줄 수 있는 자료를 써.",
    "- 필요한 자료는 실제로 구할 수 있는 것(통계청, 서울시, 논문 검색 등 출처 종류)으로. 없는 자료를 지어내지 마.",
    "- 조사 방법은 학생 혼자 졸업작품 기간에 할 수 있는 것으로(문헌, 통계, 인터뷰 몇 명, 현장 관찰 등).",
    existingQuestions.length ? `- 이미 있는 질문과 겹치지 않게: ${existingQuestions.join(" / ")}` : "",
    "",
    "[학생이 적은 내용]",
    info,
    "",
    "쉬운 한국어로 짧게. 아래 JSON 배열만 출력해.",
    '[{"step":"실태","title":"","hypothesis":"","verify":"","requiredMaterials":"","methods":"","falsificationMaterials":"","critique":""}]',
  ].filter((line) => line !== "").join("\n");
  const reply = await ask(prompt, false, 0.3);
  const match = reply.text.match(/\[[\s\S]*\]/);
  const fail = () => new AiError("AI가 질문을 정리하지 못했어요. 다시 눌러 주세요.");
  if (!match) throw fail();
  let raw: unknown;
  try {
    raw = JSON.parse(match[0]);
  } catch {
    throw fail();
  }
  if (!Array.isArray(raw)) throw fail();
  const list = raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => {
      const text = (key: string) => (typeof item[key] === "string" ? (item[key] as string).trim() : "");
      return {
        step: text("step"),
        title: text("title"),
        hypothesis: text("hypothesis"),
        verify: text("verify"),
        requiredMaterials: text("requiredMaterials"),
        methods: text("methods"),
        falsificationMaterials: text("falsificationMaterials"),
        critique: text("critique"),
      };
    })
    .filter((item) => item.title);
  if (!list.length) throw fail();
  return list;
}

function pickJsonObject(text: string): Record<string, unknown> | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const value = JSON.parse(match[0]);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export interface SourceReview {
  trust: number;
  summary: string;
  weaknesses: string[];
  checks: string[];
}

// 학생이 등록한 자료 정보만 보고 믿을 만한지 비판적으로 따진다.
export async function reviewSource(
  source: { title: string; type: string; author: string; publisher: string; publishedAt: string; url: string; region: string; studyPeriod: string; sampleSize: string; method: string; summary: string },
  questions: string[],
): Promise<SourceReview> {
  const info = [
    `제목: ${source.title}`,
    `유형: ${source.type}`,
    source.author && `저자: ${source.author}`,
    source.publisher && `발행 기관: ${source.publisher}`,
    source.publishedAt && `발행일: ${source.publishedAt}`,
    source.url && `주소: ${source.url}`,
    source.region && `지역: ${source.region}`,
    source.studyPeriod && `조사 기간: ${source.studyPeriod}`,
    source.sampleSize && `표본 수: ${source.sampleSize}`,
    source.method && `조사 방법: ${source.method}`,
    source.summary && `학생 요약: ${source.summary}`,
  ].filter(Boolean).join("\n");
  const prompt = [
    "너는 실내디자인 졸업작품 리서치를 심사하는 매우 비판적인 지도교수야. 듣기 좋은 말은 하지 마.",
    "학생이 등록한 자료 정보만 보고, 졸업작품 근거로 믿고 써도 되는지 따져.",
    "- 모르는 정보(발행 기관, 날짜, 표본 등)가 비어 있으면 그 자체를 약점으로 지적해.",
    "- 자료 내용을 지어내지 마. 네가 이 자료를 직접 읽은 것처럼 쓰지 마.",
    "- trust는 1~5점(3=보통). 기관·날짜·방법이 분명할 때만 4 이상.",
    "- weaknesses: 약점 2~3개, checks: 학생이 원문에서 직접 확인할 것 2개.",
    questions.length ? `학생의 조사 질문: ${questions.join(" / ")}\n이 질문들과 얼마나 관련 있는지도 summary에 한 줄로.` : "",
    "",
    info,
    "",
    "쉬운 한국어로 짧게. 아래 JSON만 출력해.",
    '{"trust":3,"summary":"한 줄 평가","weaknesses":["",""],"checks":["",""]}',
  ].filter(Boolean).join("\n");
  const reply = await ask(prompt, false, 0.2);
  const raw = pickJsonObject(reply.text);
  if (!raw) throw new AiError("AI가 검토를 정리하지 못했어요. 다시 눌러 주세요.");
  const list = (value: unknown) => (Array.isArray(value) ? value.map(str).filter(Boolean) : []);
  const trust = Math.min(5, Math.max(1, Math.round(Number(raw.trust)) || 3));
  return { trust, summary: str(raw.summary), weaknesses: list(raw.weaknesses), checks: list(raw.checks) };
}

export function sourceReviewText(review: SourceReview): string {
  return [
    `[AI 검토] 신뢰도 ${review.trust}/5${review.summary ? ` · ${review.summary}` : ""}`,
    ...review.weaknesses.map((item) => `- 약점: ${item}`),
    ...review.checks.map((item) => `- 원문에서 확인: ${item}`),
  ].join("\n");
}

export interface ClaimReview {
  verdict: string;
  problems: string[];
  missing: string;
  better: string;
}

// 주장과 연결된 근거를 보고 논리를 비판한다.
export async function reviewClaim(
  claim: { text: string; type: string },
  links: { relation: string; excerpt: string; source: string; rationale: string }[],
): Promise<ClaimReview> {
  const prompt = [
    "너는 실내디자인 졸업작품 리서치를 심사하는 매우 비판적인 지도교수야. 듣기 좋은 말은 하지 마.",
    "학생의 주장과 연결된 근거를 보고, 근거가 주장을 정말 받쳐 주는지 따져.",
    "- 근거가 없거나 약하면 분명히 말해. 비약(근거보다 큰 결론), 일반화, 인과 착각, 공간 해결로 바로 넘어가는 점을 찾아.",
    "- verdict는 '충분', '부족', '근거 없음' 중 하나와 이유 한 줄.",
    "- problems: 논리 문제 2~3개, missing: 더 필요한 근거 한 가지, better: 더 정확하게 고친 주장 한 문장.",
    "",
    `주장(${claim.type}): ${claim.text}`,
    links.length
      ? `연결된 근거:\n${links.map((link, index) => `${index + 1}. [${link.relation}] ${link.excerpt} (출처: ${link.source}${link.rationale ? `, 학생 판단: ${link.rationale}` : ""})`).join("\n")}`
      : "연결된 근거: 없음",
    "",
    "쉬운 한국어로 짧게. 아래 JSON만 출력해.",
    '{"verdict":"부족 · 이유","problems":["",""],"missing":"","better":""}',
  ].join("\n");
  const reply = await ask(prompt, false, 0.2);
  const raw = pickJsonObject(reply.text);
  if (!raw) throw new AiError("AI가 검토를 정리하지 못했어요. 다시 눌러 주세요.");
  return {
    verdict: str(raw.verdict),
    problems: Array.isArray(raw.problems) ? raw.problems.map(str).filter(Boolean) : [],
    missing: str(raw.missing),
    better: str(raw.better),
  };
}

export interface ExtractedSource {
  title: string;
  type: SourceType;
  author: string;
  publisher: string;
  publishedAt: string;
  region: string;
  studyPeriod: string;
  sampleSize: string;
  method: string;
  summary: string;
  keyNumbers: string[];
}

// 학생이 붙여 넣은 원문에서만 자료 정보를 뽑는다. 원문에 없는 내용은 빈칸.
export async function extractSource(text: string, url: string, questions: string[]): Promise<ExtractedSource> {
  const body = text.length > 20000 ? `${text.slice(0, 20000)}\n…(뒤 생략)` : text;
  const prompt = [
    "너는 실내디자인 졸업작품 리서치를 돕는 꼼꼼한 조교야.",
    "아래는 학생이 기사·논문·보고서에서 복사해 붙여 넣은 원문이야. 이 원문에 적혀 있는 내용만으로 자료 정보를 채워.",
    "- 원문에 없는 정보는 절대 추측하지 말고 빈 문자열로 둬.",
    `- type은 이 중 하나: ${SOURCE_TYPE_LIST.join(", ")}`,
    "- summary는 쉬운 한국어 2~3문장. 원문에 나온 숫자가 있으면 그대로 넣어.",
    "- keyNumbers는 원문에 나온 중요한 숫자 문장 최대 3개(원문 표현 그대로).",
    questions.length ? `- 학생의 조사 질문(요약할 때 이 질문과 관련된 내용을 우선): ${questions.join(" / ")}` : "",
    url ? `주소: ${url}` : "",
    "",
    "[원문]",
    body,
    "",
    "아래 JSON만 출력해.",
    '{"title":"","type":"기사","author":"","publisher":"","publishedAt":"","region":"","studyPeriod":"","sampleSize":"","method":"","summary":"","keyNumbers":[]}',
  ].filter(Boolean).join("\n");
  const reply = await ask(prompt, false, 0.1);
  const raw = pickJsonObject(reply.text);
  if (!raw) throw new AiError("AI가 자료 정보를 정리하지 못했어요. 다시 눌러 주세요.");
  const type = SOURCE_TYPE_LIST.find((value) => value === str(raw.type)) ?? "기사";
  return {
    title: str(raw.title),
    type,
    author: str(raw.author),
    publisher: str(raw.publisher),
    publishedAt: str(raw.publishedAt),
    region: str(raw.region),
    studyPeriod: str(raw.studyPeriod),
    sampleSize: str(raw.sampleSize),
    method: str(raw.method),
    summary: str(raw.summary),
    keyNumbers: Array.isArray(raw.keyNumbers) ? raw.keyNumbers.map(str).filter(Boolean).slice(0, 3) : [],
  };
}

export interface DraftEvidence {
  excerpt: string;
  value: string;
  unit: string;
  page: string;
  questionIndexes: number[];
  why: string;
  exact: boolean;
}

function squash(value: string): string {
  return value.replace(/\s+/g, "").replace(/[“”"'‘’]/g, "");
}

// 원문(또는 학생 요약)에서 근거 문장을 그대로 뽑는다. 원문에 없는 문장은 exact=false로 표시.
export async function extractEvidence(text: string, sourceTitle: string, questions: string[]): Promise<DraftEvidence[]> {
  const body = text.length > 20000 ? `${text.slice(0, 20000)}\n…(뒤 생략)` : text;
  const prompt = [
    "너는 실내디자인 졸업작품 리서치를 돕는 꼼꼼하고 비판적인 조교야.",
    `자료: ${sourceTitle}`,
    "아래 원문에서 졸업작품의 근거로 쓸 만한 문장을 최대 5개 골라.",
    "- excerpt는 원문 문장을 한 글자도 바꾸지 말고 그대로 복사해. 요약하거나 고쳐 쓰지 마.",
    "- 숫자가 있으면 value(숫자만)와 unit(%, 명, 개소 등)에 나눠 적어. 없으면 빈칸.",
    "- page는 원문에 쪽수가 보일 때만. 없으면 빈칸.",
    "- why에는 이 문장이 왜 근거가 되는지, 또는 근거로 약한 점을 한 문장으로 비판적으로.",
    questions.length ? `- questionIndexes에는 관련 있는 조사 질문 번호(1부터). 관련 없으면 빈 배열.\n조사 질문: ${questions.map((question, index) => `${index + 1}. ${question}`).join(" / ")}` : "- questionIndexes는 빈 배열.",
    "",
    "[원문]",
    body,
    "",
    "아래 JSON 배열만 출력해.",
    '[{"excerpt":"","value":"","unit":"","page":"","questionIndexes":[],"why":""}]',
  ].join("\n");
  const reply = await ask(prompt, false, 0.1);
  const match = reply.text.match(/\[[\s\S]*\]/);
  const fail = () => new AiError("AI가 근거를 정리하지 못했어요. 다시 눌러 주세요.");
  if (!match) throw fail();
  let raw: unknown;
  try {
    raw = JSON.parse(match[0]);
  } catch {
    throw fail();
  }
  if (!Array.isArray(raw)) throw fail();
  const whole = squash(text);
  const list = raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => {
      const excerpt = str(item.excerpt);
      return {
        excerpt,
        value: str(item.value),
        unit: str(item.unit),
        page: str(item.page),
        questionIndexes: Array.isArray(item.questionIndexes) ? item.questionIndexes.map(Number).filter((value) => Number.isInteger(value) && value >= 1 && value <= questions.length) : [],
        why: str(item.why),
        exact: !!excerpt && whole.includes(squash(excerpt)),
      };
    })
    .filter((item) => item.excerpt);
  if (!list.length) throw fail();
  return list;
}

// ---------- 분석 단계 공통 ----------
export async function aiJson(prompt: string, kind: "array" | "object", webSearch = false): Promise<unknown> {
  const value = await aiJsonWithLinks(prompt, kind, webSearch);
  return value.value;
}

export async function aiJsonWithLinks(prompt: string, kind: "array" | "object", webSearch = false): Promise<{ value: unknown; links: AiReply["links"] }> {
  const reply = await ask(prompt, webSearch, 0.2);
  const match = reply.text.match(kind === "array" ? /\[[\s\S]*\]/ : /\{[\s\S]*\}/);
  const fail = () => new AiError("AI가 결과를 정리하지 못했어요. 다시 눌러 주세요.");
  if (!match) throw fail();
  try {
    const value = JSON.parse(match[0]);
    if (kind === "array" ? !Array.isArray(value) : !value || typeof value !== "object" || Array.isArray(value)) throw fail();
    return { value, links: reply.links };
  } catch {
    throw fail();
  }
}

export const CRITIC = "너는 실내디자인 졸업작품 리서치를 심사하는 매우 비판적인 지도교수야. 듣기 좋은 말은 하지 마. 학생이 준 자료 밖의 사실을 지어내지 마. 쉬운 한국어로 짧게 써.";

export function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

export function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(asText).filter(Boolean) : [];
}

export function asIndexes(value: unknown, max: number): number[] {
  return Array.isArray(value) ? [...new Set(value.map(Number).filter((item) => Number.isInteger(item) && item >= 1 && item <= max))] : [];
}

// ---------- Claude 웹 검색으로 진짜 자료 찾기 ----------
export interface RealSource {
  title: string;
  type: SourceType;
  publisher: string;
  publishedAt: string;
  url: string;
  summary: string;
  verified: boolean; // 검색 결과 출처 목록에 실제로 있는 주소인지
}

export function realSourcesPrompt(topic: string, context: string): string {
  return [
    "너는 실내디자인 졸업작품 리서치를 돕는 꼼꼼하고 비판적인 조교야.",
    `주제: ${topic}`,
    `학생의 현재 리서치 상황:\n${context}`,
    "웹 검색으로 이 주제의 근거가 될 실제 자료를 5~6개 찾아 줘. 통계(통계청·KOSIS·지자체), 정부·연구기관 보고서, 논문, 신뢰할 만한 기사, 실제 공간 사례를 골고루.",
    "한국 자료를 우선하고, 최근 5년 자료를 우선해.",
    "검색에서 실제로 연 페이지의 주소만 url에 써. 주소를 지어내지 마. 검색으로 확인 못 한 자료는 넣지 마.",
    "summary는 그 페이지에 실제로 적힌 내용만 쉬운 한국어 2문장으로, 숫자가 있으면 숫자와 기준 연도를 같이.",
    `type은 이 중 하나: ${SOURCE_TYPE_LIST.join(", ")}`,
    "마지막에 아래 JSON 배열만 출력해.",
    '[{"title":"","type":"통계","publisher":"","publishedAt":"","url":"https://","summary":""}]',
  ].join("\n");
}

function sameUrl(a: string, b: string): boolean {
  try {
    const x = new URL(a);
    const y = new URL(b);
    return x.host.replace(/^www\./, "") === y.host.replace(/^www\./, "") && x.pathname.replace(/\/$/, "") === y.pathname.replace(/\/$/, "");
  } catch {
    return false;
  }
}

export function parseRealSources(reply: AiReply): RealSource[] {
  const match = reply.text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(match[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => {
      const text = (key: string) => (typeof item[key] === "string" ? (item[key] as string).trim() : "");
      const url = /^https:\/\//.test(text("url")) ? text("url") : "";
      const type = SOURCE_TYPE_LIST.find((value) => value === text("type")) ?? "기사";
      return { title: text("title"), type, publisher: text("publisher"), publishedAt: text("publishedAt"), url, summary: text("summary"), verified: !!url && reply.links.some((link) => sameUrl(link.url, url)) };
    })
    .filter((item) => item.title);
}
