// Google Gemini API 연결 (무료 키 사용 가능)
// 키는 이 브라우저(localStorage)에만 저장되고, 코드·GitHub에는 올라가지 않는다.

import type { SourceType, WorkspaceData } from "./types";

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

export interface FoundSource {
  title: string;
  type: SourceType;
  publisher: string;
  publishedAt: string;
  url: string;
  summary: string;
}

export function findSourcesPrompt(topic: string, context: string): string {
  return [
    "너는 실내디자인 학과 졸업작품 리서치를 돕는 조수야.",
    `주제: ${topic}`,
    `학생의 현재 리서치 상황:\n${context}`,
    "인터넷에서 이 주제의 근거가 될 실제 자료(통계, 기사, 보고서, 논문, 공간 사례)를 5개 찾아 줘.",
    "실제로 있는 자료만 쓰고, 모르는 칸은 빈 문자열로 둬. 지어내지 마.",
    "요약은 쉬운 한국어로 2문장 이내, 숫자가 있으면 숫자를 넣어 줘.",
    "아래 JSON 배열만 출력해. 다른 말은 쓰지 마.",
    '[{"title":"","type":"통계|기사|보고서|논문|공간 사례","publisher":"","publishedAt":"","url":"","summary":""}]',
  ].join("\n");
}

export function parseFoundSources(reply: AiReply): FoundSource[] {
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
    .map((item, index) => {
      const text = (key: string) => (typeof item[key] === "string" ? (item[key] as string).trim() : "");
      const type = SOURCE_TYPE_LIST.find((value) => value === text("type")) ?? "기사";
      const url = /^https?:\/\//.test(text("url")) ? text("url") : reply.links[index]?.url ?? "";
      return { title: text("title"), type, publisher: text("publisher"), publishedAt: text("publishedAt"), url, summary: text("summary") };
    })
    .filter((item) => item.title);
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
