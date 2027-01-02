import { Fragment, useState, type ReactNode } from "react";
import { createEntity } from "./domain";
import type {
  AffinityCard, AffinityGroup, CauseEdge, CauseNode, CauseNodeKind, CauseRelation, Insight, InsightEvidenceLink,
  Counterargument, CounterargumentImpact, QualitativeCode, QualitativeCodeCategory, SpatialOpportunity, WorkspaceData,
} from "./types";
import { CRITIC, aiJson, aiJsonWithLinks, asIndexes, asList, asText, aiAvailable } from "./ai";
import { insideClaude } from "./claudeHost";
import { NODE_LABELS, RELATION_LABELS } from "./AnalysisPage";

export type Line = [string, string];
export interface Draft {
  heading: string;
  badge?: string;
  lines: Line[];
  critique?: string;
  bullets?: [string, string[]][];
  payload?: unknown;
}

type AiModule = "quantitative" | "qualitative" | "affinity" | "causes" | "insights" | "spatial" | "cases" | "counterarguments" | "logic" | "final-research";
export const AI_STAGE_MODULES: string[] = ["quantitative", "qualitative", "affinity", "causes", "insights", "spatial", "cases", "counterarguments", "logic", "final-research"];

const NOW = () => new Date().toISOString();

function evidenceList(data: WorkspaceData, limit = 60) {
  return data.evidence.slice(0, limit).map((item, index) => {
    const source = data.sources.find((entry) => entry.id === item.sourceId);
    return `${index + 1}. ${item.excerpt}${item.value ? ` (${item.value}${item.unit})` : ""} — 출처: ${source?.title ?? "미상"}`;
  }).join("\n");
}

export function problemLine(data: WorkspaceData) {
  return data.candidates.length ? `학생의 사회문제: ${data.candidates.map((item) => item.title).join(", ")}` : "";
}

function researchSummary(data: WorkspaceData) {
  const part = (label: string, items: string[], limit = 12) => items.length ? `${label} ${items.length}개:\n${items.slice(0, limit).map((item, index) => `${index + 1}. ${item}`).join("\n")}` : `${label}: 없음`;
  return [
    problemLine(data),
    part("조사 질문", data.questions.map((item) => item.title)),
    part("자료", data.sources.map((item) => `${item.title} (${item.type}, ${item.verification === "unchecked" ? "미확인" : "확인함"})`), 15),
    part("근거", data.evidence.map((item) => item.excerpt.slice(0, 80)), 20),
    part("주장", data.claims.map((item) => `[${item.type}] ${item.text}`)),
    part("인사이트", data.insights.map((item) => `${item.title}: ${item.interpretation.slice(0, 80)}`)),
    part("공간 기회", data.spatialOpportunities.map((item) => `${item.problemSpace} → ${item.potentialPrograms}`.slice(0, 100))),
    part("사례", data.caseStudies.map((item) => item.title)),
    part("반론", data.counterarguments.map((item) => `${item.targetClaim.slice(0, 50)} ← ${item.alternativeCause || item.stakeholderPerspective}`.slice(0, 110))),
    part("최종 문제 정의", data.finalProblemDefinitions.map((item) => JSON.stringify(item).slice(0, 200)), 3),
  ].filter(Boolean).join("\n\n");
}

export function DraftPanel({ title, hint, controls, runLabel, canRun, emptyNote, run, saveLabel, onSave, saveAllLabel, onSaveAll }: {
  title: string;
  hint: string;
  controls?: ReactNode;
  runLabel: string;
  canRun: boolean;
  emptyNote?: ReactNode;
  run: () => Promise<Draft[]>;
  saveLabel?: string;
  onSave?: (draft: Draft) => void;
  saveAllLabel?: string;
  onSaveAll?: (drafts: Draft[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [saved, setSaved] = useState<number[]>([]);
  const [allDone, setAllDone] = useState(false);

  async function go() {
    if (!aiAvailable()) {
      setError("먼저 위쪽 ✨ AI 도우미 → 설정에서 키를 넣어 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    setDrafts([]);
    setSaved([]);
    setAllDone(false);
    try {
      const result = await run();
      if (!result.length) throw new Error("AI가 결과를 만들지 못했어요. 다시 눌러 주세요.");
      setDrafts(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "AI 요청에 실패했어요.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <div className="ai-entry-row"><button className="button ai-open" onClick={() => setOpen(true)}>✨ {title}</button></div>;
  return (
    <section className="ai-question-box">
      <div className="ai-question-head">
        <strong>✨ {title}</strong>
        <button className="icon-button" onClick={() => setOpen(false)} aria-label="닫기">×</button>
      </div>
      <p className="ai-note">{hint}</p>
      {!canRun && emptyNote ? <p className="ai-note">{emptyNote}</p> : (
        <div className="ai-question-form">
          {controls}
          <button className="button primary" onClick={() => void go()} disabled={busy || !canRun}>{busy ? "생각 중…" : runLabel}</button>
        </div>
      )}
      {error && <p className="ai-error" role="alert">{error}</p>}
      {drafts.length > 0 && (
        <div className="ai-question-list">
          {onSaveAll && (
            <div className="ai-results-head">
              <span>{drafts.length}개 나왔어요</span>
              {allDone ? <span className="ai-ok">✓ 반영됨</span> : <button className="button small-button" onClick={() => { onSaveAll(drafts); setAllDone(true); }}>{saveAllLabel}</button>}
            </div>
          )}
          {drafts.map((draft, index) => (
            <article className="ai-q-card" key={`${index}-${draft.heading}`}>
              {draft.badge && <div className="ai-q-step">{draft.badge}</div>}
              <strong>{draft.heading}</strong>
              {draft.lines.filter(([, text]) => text).length > 0 && <dl>{draft.lines.filter(([, text]) => text).map(([label, text]) => <Fragment key={label}><dt>{label}</dt><dd>{text}</dd></Fragment>)}</dl>}
              {draft.bullets?.filter(([, items]) => items.length).map(([label, items]) => <div className="ai-bullets" key={label}><b>{label}</b><ul>{items.map((item) => <li key={item}>{item}</li>)}</ul></div>)}
              {draft.critique && <p className="ai-critique"><b>⚠ 비판</b> {draft.critique}</p>}
              {onSave && !allDone && <div className="ai-card-actions"><span />{saved.includes(index) ? <span className="ai-ok">✓ 저장됨</span> : <button className="text-button" onClick={() => { onSave(draft); setSaved((current) => [...current, index]); }}>{saveLabel}</button>}</div>}
            </article>
          ))}
          <p className="ai-note">AI 결과는 초안이에요. 저장한 뒤에도 직접 고치고 판단해 주세요.</p>
        </div>
      )}
    </section>
  );
}

export default function AiStagePanel({ module, data, updateData, isExample }: {
  module: string;
  data: WorkspaceData;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
}) {
  const [datasetId, setDatasetId] = useState("");
  const [studyId, setStudyId] = useState("");
  const [diagramId, setDiagramId] = useState("");
  const [insightId, setInsightId] = useState("");
  const [caseId, setCaseId] = useState("");
  if (isExample || !AI_STAGE_MODULES.includes(module)) return null;
  const m = module as AiModule;

  if (m === "quantitative") {
    const dataset = data.quantitativeDatasets.find((item) => item.id === datasetId) ?? data.quantitativeDatasets[0];
    return <DraftPanel key={m} title="AI 데이터 해석" hint="표의 숫자를 보고 무엇을 말할 수 있고 무엇은 말할 수 없는지 비판적으로 따져요. 계산은 앱의 그래프로 직접 확인하세요."
      canRun={!!dataset} emptyNote={<>먼저 CSV를 불러오거나 표를 만들어 주세요.</>} runLabel="해석하기"
      controls={<label className="field"><span>데이터</span><select value={dataset?.id ?? ""} onChange={(event) => setDatasetId(event.target.value)}>{data.quantitativeDatasets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      run={async () => {
        if (!dataset) return [];
        const header = dataset.variables.map((variable) => `${variable.name}${variable.unit ? `(${variable.unit})` : ""}`).join(", ");
        const rows = dataset.rows.slice(0, 60).map((row) => dataset.variables.map((variable) => row.values[variable.id] ?? "").join(", ")).join("\n");
        const raw = await aiJson([CRITIC,
          `데이터: ${dataset.name} (${dataset.origin === "original" ? "원본" : "가공"}, 연도 ${dataset.year || "미기록"}, 지역 ${dataset.region || "미기록"}, 표본 ${dataset.sampleSize ?? "미기록"}, 전체 ${dataset.rows.length}줄${dataset.rows.length > 60 ? " 중 앞 60줄" : ""})`,
          problemLine(data), `열: ${header}`, rows,
          "이 데이터로 말할 수 있는 것(findings, 숫자 근거와 함께 최대 3개), 말하면 안 되는 것(cautions: 인과 착각, 표본, 결측, 대표성 등 최대 3개), 더 확인할 것(nextChecks 2개)을 써.",
          '아래 JSON만 출력: {"summary":"한 줄 요약","findings":[""],"cautions":[""],"nextChecks":[""]}'].filter(Boolean).join("\n"), "object") as Record<string, unknown>;
        return [{ heading: asText(raw.summary) || "해석 결과", lines: [], bullets: [["말할 수 있는 것", asList(raw.findings)], ["말하면 안 되는 것", asList(raw.cautions)], ["더 확인할 것", asList(raw.nextChecks)]] }];
      }} />;
  }

  if (m === "qualitative") {
    const study = data.qualitativeStudies.find((item) => item.id === studyId) ?? data.qualitativeStudies[0];
    const categories: QualitativeCodeCategory[] = ["behavior", "emotion", "need", "discomfort", "environment", "custom"];
    return <DraftPanel key={m} title="AI 코드 제안" hint="인터뷰 응답을 읽고 반복되는 이야기를 코드(분류 이름)로 제안해요. 응답이 적으면 억지로 만들지 않고 그렇다고 말해요."
      canRun={!!study && study.responses.length > 0} emptyNote={<>먼저 인터뷰 분석을 만들고 응답을 넣어 주세요.</>} runLabel="코드 제안 받기"
      controls={<label className="field"><span>인터뷰 분석</span><select value={study?.id ?? ""} onChange={(event) => setStudyId(event.target.value)}>{data.qualitativeStudies.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
      run={async () => {
        if (!study) return [];
        const responses = study.responses.slice(0, 40).map((response, index) => `${index + 1}. ${response.text}`).join("\n");
        const existing = study.codes.map((code) => code.name).join(", ");
        const raw = await aiJson([CRITIC, problemLine(data), `인터뷰 응답 ${study.responses.length}개${study.responses.length > 40 ? " 중 앞 40개" : ""}:`, responses,
          existing ? `이미 있는 코드(겹치지 않게): ${existing}` : "",
          `코드를 최대 6개 제안해. category는 ${categories.join("|")} 중 하나. responseIndexes는 그 코드에 해당하는 응답 번호. 2개 이상 응답에서 반복될 때만 코드로 만들어. why에는 이 코드의 약점(해석이 섞였는지, 응답이 적은지)을 비판적으로.`,
          '아래 JSON 배열만 출력: [{"name":"","category":"need","definition":"","keywords":[""],"responseIndexes":[1],"why":""}]'].filter(Boolean).join("\n"), "array") as Record<string, unknown>[];
        return raw.map((item) => {
          const indexes = asIndexes(item.responseIndexes, study.responses.length);
          const category = categories.find((value) => value === asText(item.category)) ?? "custom";
          return { heading: asText(item.name), badge: `응답 ${indexes.length}개`, lines: [["정의", asText(item.definition)], ["키워드", asList(item.keywords).join(", ")]] as Line[], critique: asText(item.why), payload: { category, definition: asText(item.definition), keywords: asList(item.keywords) } };
        }).filter((draft) => draft.heading);
      }}
      saveLabel="코드로 추가"
      onSave={(draft) => {
        if (!study) return;
        const info = draft.payload as { category: QualitativeCodeCategory; definition: string; keywords: string[] };
        const code = createEntity<Omit<QualitativeCode, "id" | "createdAt" | "updatedAt">>({ name: draft.heading, category: info.category, definition: info.definition, criteria: draft.critique ? `[AI 제안] ${draft.critique}` : "", keywords: info.keywords });
        updateData((current) => ({ ...current, qualitativeStudies: current.qualitativeStudies.map((item) => item.id === study.id ? { ...item, codes: [...item.codes, code], updatedAt: NOW() } : item) }));
      }} />;
  }

  if (m === "affinity") {
    return <DraftPanel key={m} title="AI로 근거 묶기" hint="저장한 근거를 비슷한 것끼리 묶는 방법을 제안해요. 마음에 들면 보드에 그대로 묶을 수 있어요."
      canRun={data.evidence.length >= 3} emptyNote={<>근거가 3개 이상 있어야 묶을 수 있어요. 지금 {data.evidence.length}개예요.</>} runLabel="묶는 방법 제안받기"
      run={async () => {
        const raw = await aiJson([CRITIC, problemLine(data), `근거 ${data.evidence.length}개:`, evidenceList(data),
          "비슷한 내용끼리 그룹을 3~6개 만들어. 모든 근거를 억지로 넣지 말고, 어디에도 안 맞으면 빼. name은 그룹 이름(짧게), evidenceIndexes는 근거 번호, insight는 이 그룹에서 보이는 점 한 문장, why는 이 묶음이 약한 이유(근거 수가 적음, 출처가 한쪽에 치우침 등).",
          '아래 JSON 배열만 출력: [{"name":"","evidenceIndexes":[1,2],"insight":"","why":""}]'].join("\n"), "array") as Record<string, unknown>[];
        const max = Math.min(60, data.evidence.length);
        return raw.map((item) => {
          const indexes = asIndexes(item.evidenceIndexes, max);
          return { heading: asText(item.name), badge: `근거 ${indexes.length}개`, lines: [["보이는 점", asText(item.insight)], ["묶인 근거", indexes.map((index) => `#${index} ${data.evidence[index - 1]?.excerpt.slice(0, 40) ?? ""}`).join(" / ")]] as Line[], critique: asText(item.why), payload: indexes };
        }).filter((draft) => draft.heading && (draft.payload as number[]).length);
      }}
      saveAllLabel="이대로 보드에 묶기"
      onSaveAll={(drafts) => updateData((current) => {
        const groups: AffinityGroup[] = [];
        let cards = [...current.affinityCards];
        drafts.forEach((draft, draftIndex) => {
          const index = current.affinityGroups.length + draftIndex;
          const evidenceIds = (draft.payload as number[]).map((number) => current.evidence[number - 1]?.id).filter((id): id is string => !!id);
          const group = createEntity<Omit<AffinityGroup, "id" | "createdAt" | "updatedAt">>({ name: draft.heading, parentId: null, x: 30 + (index % 3) * 390, y: 30 + Math.floor(index / 3) * 310, representativeEvidenceId: evidenceIds[0] ?? null, insight: draft.lines[0]?.[1] ?? "" });
          groups.push(group);
          evidenceIds.forEach((evidenceId, cardIndex) => {
            const x = group.x + 15 + (cardIndex % 2) * 180;
            const y = group.y + 50 + Math.floor(cardIndex / 2) * 100;
            const existing = cards.find((card) => card.evidenceId === evidenceId);
            if (existing) cards = cards.map((card) => card.id === existing.id ? { ...card, groupId: group.id, x, y, updatedAt: NOW() } : card);
            else cards.push(createEntity<Omit<AffinityCard, "id" | "createdAt" | "updatedAt">>({ evidenceId, groupId: group.id, x, y, classification: "normal" }));
          });
        });
        return { ...current, affinityGroups: [...current.affinityGroups, ...groups], affinityCards: cards };
      })} />;
  }

  if (m === "causes") {
    const diagram = data.causeDiagrams.find((item) => item.id === diagramId) ?? data.causeDiagrams[0];
    const kinds: CauseNodeKind[] = ["problem", "cause", "effect", "stakeholder", "user", "space", "environment", "need", "other"];
    const relations: CauseRelation[] = ["causes", "contributes", "influences", "supports", "conflicts", "depends-on", "interacts-with"];
    return <DraftPanel key={m} title="AI 원인 분석 초안" hint="문제와 근거를 보고 원인 → 결과 구조를 제안해요. AI가 만든 연결은 모두 '가설'로 들어가니, 근거로 하나씩 확인하세요."
      canRun={!!diagram && data.candidates.length > 0} emptyNote={<>먼저 이 화면에서 다이어그램을 하나 만들고, 사회문제도 적어 주세요.</>} runLabel="원인 구조 제안받기"
      controls={<label className="field"><span>다이어그램</span><select value={diagram?.id ?? ""} onChange={(event) => setDiagramId(event.target.value)}>{data.causeDiagrams.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
      run={async () => {
        const raw = await aiJson([CRITIC, problemLine(data), data.evidence.length ? `근거:\n${evidenceList(data, 40)}` : "근거: 아직 없음",
          `핵심 문제 1개, 원인 3~5개, 결과 1~3개를 항목(nodes)으로 만들고 연결(edges)을 만들어. kind는 ${kinds.join("|")}, relation은 ${relations.join("|")} 중 하나. 공간(환경) 원인과 제도·돈·관계 같은 비공간 원인을 섞어서, 공간만으로 해결된다는 착각을 하지 않게 해. evidenceIndexes는 그 항목을 받치는 근거 번호(없으면 빈 배열). why에는 이 원인이 약한 이유를 비판적으로.`,
          '아래 JSON만 출력: {"nodes":[{"key":"n1","kind":"problem","title":"","description":"","evidenceIndexes":[],"why":""}],"edges":[{"from":"n2","to":"n1","relation":"causes","rationale":""}]}'].join("\n"), "object") as Record<string, unknown>;
        const nodes = (Array.isArray(raw.nodes) ? raw.nodes : []) as Record<string, unknown>[];
        const edges = (Array.isArray(raw.edges) ? raw.edges : []) as Record<string, unknown>[];
        const titleOf = (key: string) => asText(nodes.find((node) => asText(node.key) === key)?.title);
        return [{
          heading: `항목 ${nodes.length}개 · 연결 ${edges.length}개`,
          lines: [],
          bullets: [["항목", nodes.map((node) => `[${NODE_LABELS[kinds.find((value) => value === asText(node.kind)) ?? "other"]}] ${asText(node.title)}${asText(node.why) ? ` — ⚠ ${asText(node.why)}` : ""}`)], ["연결", edges.map((edge) => `${titleOf(asText(edge.from))} → ${titleOf(asText(edge.to))} (${RELATION_LABELS[relations.find((value) => value === asText(edge.relation)) ?? "influences"]})`)]],
          payload: { nodes, edges },
        }];
      }}
      saveAllLabel="다이어그램에 넣기"
      onSaveAll={([draft]) => {
        if (!diagram || !draft) return;
        const { nodes, edges } = draft.payload as { nodes: Record<string, unknown>[]; edges: Record<string, unknown>[] };
        updateData((current) => {
          const keyToId: Record<string, string> = {};
          const existing = current.causeNodes.filter((node) => node.diagramId === diagram.id);
          const baseY = existing.length ? Math.max(...existing.map((node) => node.y)) + 200 : 40;
          const tier = (kind: CauseNodeKind) => kind === "effect" ? 0 : kind === "problem" ? 1 : 2;
          const usedTiers = [...new Set(nodes.map((node) => tier(kinds.find((value) => value === asText(node.kind)) ?? "other")))].sort();
          const rowOf = (kind: CauseNodeKind) => usedTiers.indexOf(tier(kind));
          const slots = [0, 0, 0];
          const placed = nodes.map((node) => {
            const kind = kinds.find((value) => value === asText(node.kind)) ?? "other";
            const row = rowOf(kind);
            const col = slots[row]++;
            return { kind, x: 40 + (col % 4) * 280, y: baseY + (row * 2 + Math.floor(col / 4)) * 110 };
          });
          const newNodes = nodes.map((node, index) => {
            const kind = placed[index].kind;
            const created = createEntity<Omit<CauseNode, "id" | "createdAt" | "updatedAt">>({
              diagramId: diagram.id, kind, title: asText(node.title) || "제목 없음", description: asText(node.description),
              rationale: asText(node.why) ? `[AI 제안] ${asText(node.why)}` : "[AI 제안]", confidence: "hypothesis",
              evidenceIds: asIndexes(node.evidenceIndexes, Math.min(40, current.evidence.length)).map((number) => current.evidence[number - 1]?.id).filter((id): id is string => !!id),
              x: placed[index].x, y: placed[index].y,
            });
            keyToId[asText(node.key)] = created.id;
            return created;
          });
          const newEdges = edges.filter((edge) => keyToId[asText(edge.from)] && keyToId[asText(edge.to)]).map((edge) => createEntity<Omit<CauseEdge, "id" | "createdAt" | "updatedAt">>({
            diagramId: diagram.id, sourceNodeId: keyToId[asText(edge.from)], targetNodeId: keyToId[asText(edge.to)],
            relation: relations.find((value) => value === asText(edge.relation)) ?? "influences", rationale: `[AI 제안] ${asText(edge.rationale)}`.trim(), confidence: "hypothesis", evidenceIds: [],
          }));
          return { ...current, causeNodes: [...current.causeNodes, ...newNodes], causeEdges: [...current.causeEdges, ...newEdges] };
        });
      }} />;
  }

  if (m === "insights") {
    return <DraftPanel key={m} title="AI 인사이트 초안" hint="근거와 묶음을 보고 '새롭게 알게 된 점'을 제안해요. 근거에서 바로 나오지 않는 해석은 비판에 표시해요."
      canRun={data.evidence.length >= 2} emptyNote={<>근거가 2개 이상 있어야 해요.</>} runLabel="인사이트 제안받기"
      run={async () => {
        const groups = data.affinityGroups.map((group) => `- ${group.name}: ${group.insight || "메모 없음"}`).join("\n");
        const raw = await aiJson([CRITIC, problemLine(data), `근거:\n${evidenceList(data, 40)}`, groups ? `학생이 묶은 그룹:\n${groups}` : "",
          "인사이트를 최대 3개. 뻔한 말(예: '공간이 필요하다') 금지. 사용자 행동과 맥락에서 의외의 점을 찾아. evidenceIndexes는 받치는 근거 번호. why에는 이 인사이트가 근거보다 앞서 나간 부분을 비판적으로.",
          '아래 JSON 배열만 출력: [{"title":"","observation":"관찰한 사실","users":"누구","context":"어떤 상황","repeatedPattern":"반복되는 모습","interpretation":"해석","spatialImplication":"공간에 주는 의미","validationNeeded":"더 확인할 것","evidenceIndexes":[1],"why":""}]'].filter(Boolean).join("\n"), "array") as Record<string, unknown>[];
        return raw.map((item) => ({
          heading: asText(item.title),
          lines: [["관찰", asText(item.observation)], ["누구", asText(item.users)], ["상황", asText(item.context)], ["반복 패턴", asText(item.repeatedPattern)], ["해석", asText(item.interpretation)], ["공간 의미", asText(item.spatialImplication)], ["더 확인할 것", asText(item.validationNeeded)]] as Line[],
          critique: asText(item.why),
          payload: asIndexes(item.evidenceIndexes, Math.min(40, data.evidence.length)),
        })).filter((draft) => draft.heading);
      }}
      saveLabel="인사이트로 저장"
      onSave={(draft) => updateData((current) => {
        const get = (label: string) => draft.lines.find(([name]) => name === label)?.[1] ?? "";
        const insight = createEntity<Omit<Insight, "id" | "createdAt" | "updatedAt">>({
          title: draft.heading, observation: get("관찰"), users: get("누구"), context: get("상황"), repeatedPattern: get("반복 패턴"), interpretation: get("해석"),
          solutionLimits: draft.critique ? `[AI 비판] ${draft.critique}` : "", spatialImplication: get("공간 의미"), validationNeeded: get("더 확인할 것"),
          affinityGroupIds: [], causeNodeIds: [], quantitativeDatasetIds: [], qualitativeStudyIds: [],
        });
        const links = (draft.payload as number[]).map((number) => current.evidence[number - 1]?.id).filter((id): id is string => !!id)
          .map((evidenceId) => createEntity<Omit<InsightEvidenceLink, "id" | "createdAt" | "updatedAt">>({ insightId: insight.id, evidenceId, relation: "support" }));
        return { ...current, insights: [...current.insights, insight], insightEvidenceLinks: [...current.insightEvidenceLinks, ...links] };
      })} />;
  }

  if (m === "spatial") {
    const insight = data.insights.find((item) => item.id === insightId) ?? data.insights[0];
    return <DraftPanel key={m} title="AI 공간 기회 초안" hint="인사이트를 보고 공간으로 바꿀 수 있는 것과 공간으로는 못 바꾸는 것을 나눠서 제안해요."
      canRun={!!insight} emptyNote={<>먼저 인사이트를 하나 만들어 주세요.</>} runLabel="공간 기회 제안받기"
      controls={<label className="field"><span>인사이트</span><select value={insight?.id ?? ""} onChange={(event) => setInsightId(event.target.value)}>{data.insights.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
      run={async () => {
        if (!insight) return [];
        const raw = await aiJson([CRITIC, problemLine(data),
          `인사이트: ${insight.title}\n관찰: ${insight.observation}\n해석: ${insight.interpretation}\n공간 의미: ${insight.spatialImplication}`,
          "공간 기회를 최대 2개. nonSpatialNeeds(공간으로 해결 안 되는 것: 운영·제도·돈·관계)를 반드시 솔직하게 써. why에는 이 공간 제안이 실패할 수 있는 이유를 비판적으로.",
          '아래 JSON 배열만 출력: [{"title":"","problemSpace":"문제가 생기는 공간","affectedBehavior":"영향받는 행동","unmetNeed":"채워지지 않은 필요","changeableConditions":"디자인으로 바꿀 수 있는 조건","nonSpatialNeeds":"","potentialPrograms":"넣을 수 있는 프로그램","expectedEffects":"기대 효과","validationMethod":"확인 방법","why":""}]'].join("\n"), "array") as Record<string, unknown>[];
        return raw.map((item) => ({
          heading: asText(item.title) || "공간 기회",
          lines: [["문제 공간", asText(item.problemSpace)], ["영향받는 행동", asText(item.affectedBehavior)], ["채워지지 않은 필요", asText(item.unmetNeed)], ["바꿀 수 있는 조건", asText(item.changeableConditions)], ["공간으로 안 되는 것", asText(item.nonSpatialNeeds)], ["프로그램", asText(item.potentialPrograms)], ["기대 효과", asText(item.expectedEffects)], ["확인 방법", asText(item.validationMethod)]] as Line[],
          critique: asText(item.why),
        }));
      }}
      saveLabel="공간 기회로 저장"
      onSave={(draft) => {
        if (!insight) return;
        const get = (label: string) => draft.lines.find(([name]) => name === label)?.[1] ?? "";
        const item = createEntity<Omit<SpatialOpportunity, "id" | "createdAt" | "updatedAt">>({
          insightId: insight.id, problemSpace: get("문제 공간"), affectedBehavior: get("영향받는 행동"), unmetNeed: get("채워지지 않은 필요"), changeableConditions: get("바꿀 수 있는 조건"),
          nonSpatialNeeds: get("공간으로 안 되는 것"), potentialPrograms: get("프로그램"), expectedEffects: get("기대 효과"), validationMethod: get("확인 방법"), limitations: draft.critique ? `[AI 비판] ${draft.critique}` : "",
        });
        updateData((current) => ({ ...current, spatialOpportunities: [...current.spatialOpportunities, item] }));
      }} />;
  }

  if (m === "counterarguments") {
    const claim = data.claims.find((item) => item.id === caseId) ?? data.claims[0];
    const search = insideClaude();
    return <DraftPanel key={m} title={search ? "AI 반론 찾기 (웹 검색)" : "AI 반론 찾기"} hint={search ? "주장에 맞서는 실제 자료를 웹에서 찾아 반론을 만들어요. 출처 주소가 붙고, 원문은 직접 확인해야 해요." : "주장에 맞설 수 있는 반론을 만들어요. 웹 검색이 없어서 출처 없이 '확인할 것'만 적어요."}
      canRun={!!claim} emptyNote={<>먼저 주장 정리에서 주장을 하나 만들어 주세요.</>} runLabel={search ? "웹에서 반론 찾기 (1분쯤)" : "반론 만들기"}
      controls={<label className="field"><span>주장</span><select value={claim?.id ?? ""} onChange={(event) => setCaseId(event.target.value)}>{data.claims.map((item) => <option key={item.id} value={item.id}>{item.text.slice(0, 60)}</option>)}</select></label>}
      run={async () => {
        if (!claim) return [];
        const { value, links } = await aiJsonWithLinks([CRITIC, problemLine(data), `학생의 주장: ${claim.text}`,
          search ? "웹 검색으로 이 주장에 반대되거나 약하게 만드는 실제 자료(통계, 연구, 기사, 실패 사례)를 찾아. 찾은 자료만 근거로 써. 지어내지 마." : "이 주장에 반대되는 관점을 생각해. 실제 자료를 모르면 모른다고 쓰고, 확인할 자료 종류만 적어.",
          "반론을 최대 3개. stakeholder: 다르게 볼 이해관계자의 시각, alternativeCause: 다른 원인일 가능성, nonSpatial: 공간이 아닌 방법(제도·운영·돈)으로 더 잘 풀릴 가능성, conditions: 학생 주장이 맞으려면 필요한 조건, impact: low|moderate|high (주장을 얼마나 흔드는지), sources: 근거가 된 자료의 제목과 https 주소(검색에서 실제로 연 것만).",
          '아래 JSON 배열만 출력: [{"title":"반론 한 줄","stakeholder":"","alternativeCause":"","nonSpatial":"","conditions":"","impact":"moderate","sources":[{"title":"","url":"https://"}]}]'].filter(Boolean).join("\n"), "array", search);
        const real = links.map((link) => link.url);
        return (value as Record<string, unknown>[]).map((item) => {
          const sources = (Array.isArray(item.sources) ? item.sources : []).map((source) => source && typeof source === "object" ? source as Record<string, unknown> : {}).map((source) => ({ title: asText(source.title), url: asText(source.url) })).filter((source) => /^https:\/\//.test(source.url));
          const checked = sources.map((source) => `${source.title} ${source.url}${real.some((url) => url.split("#")[0].replace(/\/$/, "") === source.url.split("#")[0].replace(/\/$/, "")) ? "" : " (⚠ 검색 결과에서 확인 안 됨)"}`);
          const impact = (["low", "moderate", "high"] as CounterargumentImpact[]).find((value) => value === asText(item.impact)) ?? "unknown";
          return { heading: asText(item.title), badge: { low: "영향 작음", moderate: "영향 중간", high: "영향 큼", unknown: "영향 모름" }[impact],
            lines: [["이해관계자 시각", asText(item.stakeholder)], ["다른 원인", asText(item.alternativeCause)], ["공간 아닌 해법", asText(item.nonSpatial)], ["주장이 맞을 조건", asText(item.conditions)]] as Line[],
            bullets: [["근거 자료", checked]] as [string, string[]][], payload: { impact, sources: checked } };
        }).filter((draft) => draft.heading);
      }}
      saveLabel="반론으로 저장"
      onSave={(draft) => {
        if (!claim) return;
        const get = (label: string) => draft.lines.find(([name]) => name === label)?.[1] ?? "";
        const info = draft.payload as { impact: CounterargumentImpact; sources: string[] };
        const item = createEntity<Omit<Counterargument, "id" | "createdAt" | "updatedAt">>({
          claimId: claim.id, targetClaim: claim.text, designProposal: "", opposingEvidenceIds: [], stakeholderPerspective: `${draft.heading}\n${get("이해관계자 시각")}`.trim(),
          alternativeCause: get("다른 원인"), nonSpatialSolution: get("공간 아닌 해법"), caseStudyIds: [], applicableConditions: get("주장이 맞을 조건"), reviewStatus: "unreviewed",
          verificationNeeds: ["[AI 제안] 원문을 열어 확인하세요.", ...info.sources].join("\n"), impact: info.impact,
        });
        updateData((current) => ({ ...current, counterarguments: [...current.counterarguments, item] }));
      }} />;
  }

  if (m === "logic") {
    return <DraftPanel key={m} title="AI 전체 논리 점검" hint="문제 → 근거 → 인사이트 → 공간 제안이 끊기지 않고 이어지는지, 심사위원처럼 약한 고리를 찾아요. 저장되지 않고 보기만 해요."
      canRun={data.claims.length + data.insights.length > 0} emptyNote={<>주장이나 인사이트가 하나 이상 있어야 점검할 수 있어요.</>} runLabel="점검하기"
      run={async () => {
        const raw = await aiJson([CRITIC, "학생의 리서치 전체:", researchSummary(data),
          "문제 정의 → 근거 → 인사이트 → 공간 제안 흐름을 점검해. links: 각 연결 고리(예: '근거 → 인사이트')마다 status(strong|weak|missing)와 이유. gaps: 근거 없이 건너뛴 곳 최대 4개(구체적인 주장 이름을 들어서). fixes: 가장 먼저 고칠 것 3개(할 일 형태로). verdict: 지금 상태 한 줄 평가.",
          '아래 JSON만 출력: {"verdict":"","links":[{"name":"근거 → 인사이트","status":"weak","reason":""}],"gaps":[""],"fixes":[""]}'].join("\n"), "object") as Record<string, unknown>;
        const links = (Array.isArray(raw.links) ? raw.links : []).map((link) => link && typeof link === "object" ? link as Record<string, unknown> : {});
        const mark = (status: string) => status === "strong" ? "✓ 튼튼함" : status === "missing" ? "✕ 없음" : "△ 약함";
        return [{ heading: asText(raw.verdict) || "점검 결과", lines: links.map((link) => [asText(link.name) || "연결", `${mark(asText(link.status))} — ${asText(link.reason)}`]) as Line[],
          bullets: [["건너뛴 곳", asList(raw.gaps)], ["먼저 고칠 것", asList(raw.fixes)]] }];
      }} />;
  }

  if (m === "final-research") {
    return <DraftPanel key={m} title="AI 심사 리허설" hint="졸업작품 중간·최종 심사처럼 날카로운 질문을 던지고, 약점과 3분 발표 흐름을 제안해요. 보기만 하고 저장되지 않아요."
      canRun={data.claims.length + data.insights.length + data.finalProblemDefinitions.length > 0} emptyNote={<>주장·인사이트·최종 문제 정의 중 하나는 있어야 해요.</>} runLabel="리허설 시작"
      run={async () => {
        const raw = await aiJson([CRITIC, "너는 실내디자인 졸업작품 심사위원이야. 칭찬하지 말고 실제 심사처럼 물어.", "학생의 리서치 전체:", researchSummary(data),
          "questions: 심사위원이 던질 질문 6개. 각각 why(왜 이 질문이 나오는지, 학생 자료의 어느 부분 때문인지)와 answerHint(답할 때 써야 할 근거, 지금 자료에 없으면 '자료 없음 — 준비 필요'). weaknesses: 가장 공격받을 약점 3개. talk: 3분 발표 흐름 5단계(각 단계 몇 초, 무엇을 보여줄지).",
          '아래 JSON만 출력: {"questions":[{"q":"","why":"","answerHint":""}],"weaknesses":[""],"talk":[""]}'].join("\n"), "object") as Record<string, unknown>;
        const questions = (Array.isArray(raw.questions) ? raw.questions : []).map((item) => item && typeof item === "object" ? item as Record<string, unknown> : {});
        return [
          ...questions.map((item, index) => ({ heading: asText(item.q), badge: `질문 ${index + 1}`, lines: [["왜 나오나", asText(item.why)], ["답할 근거", asText(item.answerHint)]] as Line[] })).filter((draft) => draft.heading),
          { heading: "약점과 발표 흐름", lines: [], bullets: [["공격받을 약점", asList(raw.weaknesses)], ["3분 발표 흐름", asList(raw.talk)]] as [string, string[]][] },
        ];
      }} />;
  }

  // cases
  const study = data.caseStudies.find((item) => item.id === caseId) ?? data.caseStudies[0];
  return <DraftPanel key={m} title="AI 사례 비판" hint="사례가 내 주제에 정말 참고가 되는지, 효과가 확인된 건지 따져요. 사례를 아직 못 찾았다면 ✨ AI 도우미 → 자료 찾기에서 ArchDaily 검색을 추천받을 수 있어요."
    canRun={!!study} emptyNote={<>먼저 사례를 하나 등록해 주세요.</>} runLabel="비판받기"
    controls={<label className="field"><span>사례</span><select value={study?.id ?? ""} onChange={(event) => setCaseId(event.target.value)}>{data.caseStudies.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
    run={async () => {
      if (!study) return [];
      const info = [`사례: ${study.title} (${[study.location, study.country, study.year].filter(Boolean).join(", ")})`, study.problem && `해결하려던 문제: ${study.problem}`, study.intervention && `개입 방식: ${study.intervention}`, study.users && `이용자: ${study.users}`, study.spatialProgram && `공간 프로그램: ${study.spatialProgram}`, study.operationModel && `운영: ${study.operationModel}`, study.reportedEffects && `보고된 효과: ${study.reportedEffects}`, study.verifiedEffects && `검증된 효과: ${study.verifiedEffects}`].filter(Boolean).join("\n");
      const raw = await aiJson([CRITIC, problemLine(data), info,
        "이 사례를 학생 주제에 참고할 때의 문제를 따져. verdict: 참고 가치 한 줄 평가. effects: 효과가 실제로 확인된 건지(보고만 된 건지). differences: 학생 주제와 다른 조건(규모·제도·문화·돈) 최대 3개. missing: 학생이 더 조사해야 할 정보 최대 3개. takeaway: 그래도 가져갈 수 있는 점 한 가지.",
        '아래 JSON만 출력: {"verdict":"","effects":"","differences":[""],"missing":[""],"takeaway":""}'].join("\n"), "object") as Record<string, unknown>;
      return [{ heading: asText(raw.verdict) || "비판 결과", lines: [["효과 확인", asText(raw.effects)], ["가져갈 점", asText(raw.takeaway)]] as Line[], bullets: [["내 주제와 다른 조건", asList(raw.differences)], ["더 조사할 정보", asList(raw.missing)]] }];
    }}
    saveLabel="비판을 사례 메모에 저장"
    onSave={(draft) => {
      if (!study) return;
      const text = [`[AI 비판] ${draft.heading}`, ...draft.lines.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`), ...(draft.bullets ?? []).flatMap(([label, items]) => items.map((item) => `${label}: ${item}`))].join("\n");
      updateData((current) => ({ ...current, caseStudies: current.caseStudies.map((item) => item.id === study.id ? { ...item, nonSpatialAnalysis: item.nonSpatialAnalysis ? `${item.nonSpatialAnalysis}\n${text}` : text, updatedAt: NOW() } : item) }));
    }} />;
}
