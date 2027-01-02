import type { WorkspaceData } from "./types";

export type Module =
  | "home"
  | "issues"
  | "questions"
  | "sources"
  | "evidence"
  | "quantitative"
  | "qualitative"
  | "affinity"
  | "causes"
  | "insights"
  | "spatial"
  | "cases"
  | "arguments"
  | "logic"
  | "counterarguments"
  | "final-research"
  | "program"
  | "concept"
  | "style";

export type WorkModule = Exclude<Module, "home">;

export interface StageInfo {
  id: "find" | "collect" | "analyze" | "organize" | "space";
  label: string;
  summary: string;
  modules: WorkModule[];
}

export interface ModuleInfo {
  id: WorkModule;
  label: string;
  /** 화면 상단 '이 화면에서 할 일' 한 줄 안내 */
  todo: string;
  /** 비어 있을 때 보여줄 첫 행동 안내 */
  firstStep: string;
}

export const STAGES: StageInfo[] = [
  { id: "find", label: "주제 찾기", summary: "다룰 사회문제를 고르고, 확인할 질문을 정해요.", modules: ["issues", "questions"] },
  { id: "collect", label: "자료 모으기", summary: "자료를 등록하고, 필요한 근거와 데이터를 정리해요.", modules: ["sources", "evidence", "quantitative", "qualitative"] },
  { id: "analyze", label: "분석하기", summary: "근거를 묶고 원인을 찾아 인사이트와 공간 기회를 도출해요.", modules: ["affinity", "causes", "insights", "spatial", "cases"] },
  { id: "organize", label: "정리하기", summary: "논리를 점검하고 문제 정의와 보고서로 정리해요.", modules: ["arguments", "logic", "counterarguments", "final-research"] },
  { id: "space", label: "공간으로", summary: "리서치를 공간 프로그램, 콘셉트, 스타일로 발전시켜요.", modules: ["program", "concept", "style"] },
];

export const MODULE_INFO: Record<WorkModule, ModuleInfo> = {
  issues: { id: "issues", label: "사회문제 고르기", todo: "다룰 만한 사회문제 후보를 적고, 기준별로 점수를 매겨 비교해요.", firstStep: "어떤 문제를 다룰지 먼저 한 가지 적어 볼까요?" },
  questions: { id: "questions", label: "조사 질문", todo: "문제를 확인하려면 무엇을 알아야 하는지 질문과 가설로 적어요.", firstStep: "이 문제에서 꼭 확인하고 싶은 질문을 하나 적어 볼까요?" },
  sources: { id: "sources", label: "자료 모음", todo: "논문, 기사, 통계 같은 자료를 등록하고 출처를 남겨요.", firstStep: "읽은 자료 하나를 등록해 볼까요?" },
  evidence: { id: "evidence", label: "근거와 주장", todo: "자료에서 중요한 문장을 뽑아 근거로 남기고, 주장과 연결해요.", firstStep: "자료에서 중요한 문장 하나를 근거로 뽑아 볼까요?" },
  quantitative: { id: "quantitative", label: "숫자 데이터 분석", todo: "통계·설문 숫자 데이터를 불러와 표와 그래프로 비교해요.", firstStep: "CSV 파일을 불러오거나 표를 직접 입력해 볼까요?" },
  qualitative: { id: "qualitative", label: "인터뷰 분석", todo: "인터뷰·관찰 응답에 코드를 붙여 반복되는 이야기를 찾아요.", firstStep: "인터뷰 응답 하나를 등록해 볼까요?" },
  affinity: { id: "affinity", label: "근거 묶기", todo: "비슷한 근거 카드를 끌어다 그룹으로 묶어요.", firstStep: "근거 카드를 만들어 비슷한 것끼리 모아 볼까요?" },
  causes: { id: "causes", label: "원인 찾기", todo: "문제가 왜 생기는지 원인과 결과를 선으로 이어 정리해요.", firstStep: "문제 현상 하나와 그 원인을 이어 볼까요?" },
  insights: { id: "insights", label: "인사이트", todo: "분석에서 발견한 점을 인사이트로 정리하고 근거를 연결해요.", firstStep: "지금까지 발견한 점을 한 문장으로 적어 볼까요?" },
  spatial: { id: "spatial", label: "공간 기회 검토", todo: "인사이트가 공간 디자인으로 해결될 수 있는지 따져 봐요.", firstStep: "인사이트 하나를 골라 공간으로 바꿀 수 있는지 적어 볼까요?" },
  cases: { id: "cases", label: "사례 비교", todo: "비슷한 문제를 다룬 실제 공간·정책 사례를 모아 비교해요.", firstStep: "참고할 사례 하나를 등록해 볼까요?" },
  arguments: { id: "arguments", label: "논리 지도", todo: "주장과 근거, 반론을 선으로 이어 논리 흐름을 그려요.", firstStep: "핵심 주장 하나를 놓고 근거를 이어 볼까요?" },
  logic: { id: "logic", label: "논리 점검", todo: "근거가 빠진 곳이나 비약이 없는지 단계별로 확인해요.", firstStep: "자동 점검 결과부터 확인해 볼까요?" },
  counterarguments: { id: "counterarguments", label: "반론 검토", todo: "내 주장에 대한 반론과 대안을 적고 어떻게 판단했는지 남겨요.", firstStep: "가장 먼저 나올 것 같은 반론 하나를 적어 볼까요?" },
  "final-research": { id: "final-research", label: "문제 정의 · 보고서", todo: "최종 문제를 정의하고 설계 방향, 브리프, 보고서로 정리해요.", firstStep: "최종 문제 정의 초안을 적어 볼까요?" },
  program: { id: "program", label: "공간 프로그램", todo: "필요한 실과 면적, 가까워야 할 실을 근거와 함께 정해요.", firstStep: "꼭 필요한 실 하나를 적어 볼까요?" },
  concept: { id: "concept", label: "콘셉트 · 모티브", todo: "인사이트에서 콘셉트를 만들고 형태·재료·빛·색으로 옮겨요.", firstStep: "인사이트 하나로 콘셉트 문장을 적어 볼까요?" },
  style: { id: "style", label: "스타일 · 무드보드", todo: "콘셉트에 맞는 실제 레퍼런스를 찾고 무드보드로 정리해요.", firstStep: "콘셉트를 고르고 레퍼런스를 찾아볼까요?" },
};

export const WORK_ORDER: WorkModule[] = STAGES.flatMap((stage) => stage.modules);

export function stageOf(module: WorkModule): StageInfo {
  return STAGES.find((stage) => stage.modules.includes(module)) ?? STAGES[0];
}

export function neighbors(module: WorkModule): { prev: WorkModule | null; next: WorkModule | null } {
  const index = WORK_ORDER.indexOf(module);
  return {
    prev: index > 0 ? WORK_ORDER[index - 1] : null,
    next: index >= 0 && index < WORK_ORDER.length - 1 ? WORK_ORDER[index + 1] : null,
  };
}

export function moduleCount(module: WorkModule, data: WorkspaceData): number {
  switch (module) {
    case "issues": return data.candidates.length;
    case "questions": return data.questions.length;
    case "sources": return data.sources.length;
    case "evidence": return data.evidence.length + data.claims.length;
    case "quantitative": return data.quantitativeDatasets.length;
    case "qualitative": return data.qualitativeStudies.length;
    case "affinity": return data.affinityGroups.length + data.affinityCards.length;
    case "causes": return data.causeDiagrams.length;
    case "insights": return data.insights.length;
    case "spatial": return data.spatialOpportunities.length;
    case "cases": return data.caseStudies.length;
    case "arguments": return data.argumentMaps.length;
    case "logic": return data.logicReviews.length;
    case "counterarguments": return data.counterarguments.length;
    case "final-research": return data.finalProblemDefinitions.length + data.designStrategies.length + data.researchReports.length;
    case "program": return data.spaceRooms.length;
    case "concept": return data.designConcepts.length;
    case "style": return data.styleReferences.length;
  }
}

export function stageProgress(stage: StageInfo, data: WorkspaceData): { done: number; total: number } {
  return { done: stage.modules.filter((module) => moduleCount(module, data) > 0).length, total: stage.modules.length };
}

export function nextTask(data: WorkspaceData): WorkModule {
  return WORK_ORDER.find((module) => moduleCount(module, data) === 0) ?? "style";
}

export function isWorkspaceEmpty(data: WorkspaceData): boolean {
  return WORK_ORDER.every((module) => moduleCount(module, data) === 0);
}

export interface SearchHit {
  id: string;
  module: WorkModule;
  kind: string;
  title: string;
  updatedAt: string;
}

function text(value: string | undefined | null, fallback: string): string {
  const trimmed = (value ?? "").trim();
  return trimmed || fallback;
}

/** 검색과 '최근 수정한 항목'에 쓰는 전체 기록 목록 */
export function allRecords(data: WorkspaceData): SearchHit[] {
  const hits: SearchHit[] = [];
  const push = (module: WorkModule, kind: string, items: { id: string; updatedAt: string }[], title: (item: never) => string) => {
    for (const item of items) hits.push({ id: item.id, module, kind, title: title(item as never), updatedAt: item.updatedAt });
  };
  push("issues", "사회문제", data.candidates, (item: { title: string }) => text(item.title, "제목 없는 문제 후보"));
  push("questions", "조사 질문", data.questions, (item: { title: string }) => text(item.title, "제목 없는 질문"));
  push("sources", "자료", data.sources, (item: { title: string }) => text(item.title, "제목 없는 자료"));
  push("evidence", "근거", data.evidence, (item: { excerpt: string }) => text(item.excerpt, "내용 없는 근거"));
  push("evidence", "주장", data.claims, (item: { text: string }) => text(item.text, "내용 없는 주장"));
  push("quantitative", "숫자 데이터", data.quantitativeDatasets, (item: { name: string }) => text(item.name, "이름 없는 데이터"));
  push("qualitative", "인터뷰", data.qualitativeStudies, (item: { title: string }) => text(item.title, "제목 없는 인터뷰"));
  push("affinity", "근거 그룹", data.affinityGroups, (item: { name: string }) => text(item.name, "이름 없는 그룹"));
  push("causes", "원인 지도", data.causeDiagrams, (item: { title: string }) => text(item.title, "제목 없는 원인 지도"));
  push("insights", "인사이트", data.insights, (item: { title: string }) => text(item.title, "제목 없는 인사이트"));
  push("spatial", "공간 기회", data.spatialOpportunities, (item: { problemSpace: string }) => text(item.problemSpace, "공간 기회 검토"));
  push("cases", "사례", data.caseStudies, (item: { title: string }) => text(item.title, "제목 없는 사례"));
  push("arguments", "논리 지도", data.argumentMaps, (item: { title: string }) => text(item.title, "제목 없는 논리 지도"));
  push("counterarguments", "반론", data.counterarguments, (item: { targetClaim: string }) => text(item.targetClaim, "반론 기록"));
  push("final-research", "문제 정의", data.finalProblemDefinitions, (item: { title: string }) => text(item.title, "제목 없는 문제 정의"));
  push("final-research", "설계 전략", data.designStrategies, (item: { title: string }) => text(item.title, "제목 없는 설계 전략"));
  push("final-research", "보고서", data.researchReports, (item: { title: string }) => text(item.title, "제목 없는 보고서"));
  push("program", "실", data.spaceRooms, (item: { name: string }) => text(item.name, "이름 없는 실"));
  push("concept", "콘셉트", data.designConcepts, (item: { title: string }) => text(item.title, "제목 없는 콘셉트"));
  push("style", "레퍼런스", data.styleReferences, (item: { title: string }) => text(item.title, "제목 없는 레퍼런스"));
  return hits;
}

export function searchRecords(data: WorkspaceData, query: string, limit = 12): SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return allRecords(data)
    .filter((hit) => hit.title.toLowerCase().includes(needle) || hit.kind.toLowerCase().includes(needle))
    .slice(0, limit);
}

export function recentRecords(data: WorkspaceData, limit = 6): SearchHit[] {
  return [...allRecords(data)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
}

/** 어려운 용어 짧은 설명 */
export const GLOSSARY: { term: string; meaning: string }[] = [
  { term: "근거", meaning: "자료에서 뽑아낸 사실이나 문장. 주장을 뒷받침하는 재료예요." },
  { term: "주장", meaning: "근거를 바탕으로 내가 말하고 싶은 내용이에요." },
  { term: "인사이트", meaning: "여러 근거를 보고 새롭게 알게 된 점이에요." },
  { term: "반론", meaning: "내 주장에 반대하거나 약하게 만드는 의견·자료예요." },
  { term: "가중치", meaning: "평가 기준마다 얼마나 중요하게 볼지 정하는 비율이에요." },
  { term: "가설", meaning: "아직 확인되지 않았지만 맞을 것 같은 생각이에요." },
];
