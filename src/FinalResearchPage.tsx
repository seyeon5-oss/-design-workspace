import { useMemo, useState, type ChangeEvent } from "react";
import { createEntity } from "./domain";
import {
  createProblemDefinitionRevision,
  createReportVersion,
  evaluateDesignStrategy,
  evaluateProblemAlternative,
  evaluateSynthesisCoverage,
  findUnresolvedCounterarguments,
  hasReportChanges,
  listSynthesisNodes,
  nextRequirementCode,
  selectProblemAlternative,
} from "./research";
import {
  createReportExportBundle,
  reportToCsv,
  reportToJson,
  reportToMarkdown,
  reportToSvg,
  svgToPngBlob,
} from "./reportExport";
import type {
  BriefRequirement,
  DesignStrategy,
  FinalProblemDefinition,
  ProblemAlternative,
  ProblemComparisonCriterion,
  ResearchReport,
  ResearchReportAttachment,
  ResearchReportSection,
  ResearchSynthesis,
  StrategyCriterion,
  StrategyScore,
  SynthesisLink,
  SynthesisNodeKind,
  SynthesisRelation,
  WorkspaceData,
} from "./types";

type WorkspaceTab = "problem" | "strategy" | "brief" | "synthesis-report";

const TABS: { id: WorkspaceTab; label: string }[] = [
  { id: "problem", label: "문제 정의" },
  { id: "strategy", label: "설계 전략" },
  { id: "brief", label: "디자인 브리프" },
  { id: "synthesis-report", label: "연구 종합 · 보고서" },
];

const PROBLEM_STATUS: Record<FinalProblemDefinition["status"], string> = {
  draft: "초안",
  "under-review": "검토 중",
  selected: "선정",
  revisit: "재검토",
};
const ALTERNATIVE_STATUS: Record<ProblemAlternative["status"], string> = {
  proposed: "대안",
  selected: "선택",
  rejected: "제외",
};
const STRATEGY_STATUS: Record<DesignStrategy["status"], string> = {
  proposed: "대안",
  selected: "선택",
  rejected: "제외",
};
const NODE_KINDS: { value: SynthesisNodeKind; label: string }[] = [
  { value: "claim", label: "Claim" },
  { value: "evidence", label: "Evidence" },
  { value: "insight", label: "Insight" },
  { value: "spatial-opportunity", label: "공간 개입" },
  { value: "problem-alternative", label: "문제 정의 대안" },
  { value: "design-strategy", label: "설계 전략" },
  { value: "counterargument", label: "반론" },
];
const SYNTHESIS_RELATIONS: { value: SynthesisRelation; label: string }[] = [
  { value: "supports", label: "지지" },
  { value: "contradicts", label: "상충" },
  { value: "qualifies", label: "조건·범위" },
  { value: "derives-from", label: "도출" },
  { value: "addresses", label: "대응" },
];
const PRIORITIES: { value: BriefRequirement["priority"]; label: string }[] = [
  { value: "must", label: "필수" },
  { value: "should", label: "권장" },
  { value: "could", label: "선택" },
];
const REQUIREMENT_STATUSES: { value: BriefRequirement["status"]; label: string }[] = [
  { value: "draft", label: "초안" },
  { value: "accepted", label: "확정" },
  { value: "deferred", label: "보류" },
];
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

function setValue<T extends { id: string; updatedAt: string }>(items: T[], updated: T): T[] {
  return items.map((item) => item.id === updated.id ? updated : item);
}

function toggleId(ids: string[], id: string, checked: boolean): string[] {
  return checked ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((item) => item !== id);
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadText(value: string, fileName: string, mediaType: string) {
  downloadBlob(new Blob([value], { type: mediaType }), fileName);
}

function statusLabel(status: string) {
  return status.split("-").join(" ");
}

export default function FinalResearchPage({
  data,
  updateData,
  isExample,
}: {
  data: WorkspaceData;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
}) {
  const [tab, setTab] = useState<WorkspaceTab>("problem");
  const [definitionId, setDefinitionId] = useState("");
  const [alternativeId, setAlternativeId] = useState("");
  const [strategyId, setStrategyId] = useState("");
  const [synthesisId, setSynthesisId] = useState("");
  const [reportId, setReportId] = useState("");
  const [revisionReason, setRevisionReason] = useState("");
  const [newRequirementTitle, setNewRequirementTitle] = useState("");
  const [newSynthesisNode, setNewSynthesisNode] = useState("");
  const [newSynthesisRelation, setNewSynthesisRelation] = useState<SynthesisRelation>("supports");
  const [newSynthesisQuestions, setNewSynthesisQuestions] = useState<string[]>([]);
  const [newSynthesisRequirements, setNewSynthesisRequirements] = useState<string[]>([]);
  const [exportError, setExportError] = useState("");

  const definition = data.finalProblemDefinitions.find((item) => item.id === definitionId) ?? data.finalProblemDefinitions[0];
  const alternatives = data.problemAlternatives.filter((item) => item.definitionId === definition?.id);
  const activeAlternative = alternatives.find((item) => item.id === alternativeId) ?? alternatives[0];
  const strategy = data.designStrategies.find((item) => item.id === strategyId) ?? data.designStrategies[0];
  const synthesis = data.researchSyntheses.find((item) => item.id === synthesisId) ?? data.researchSyntheses[0];
  const report = data.researchReports.find((item) => item.id === reportId) ?? data.researchReports[0];
  const sections = useMemo(
    () => data.reportSections.filter((item) => item.reportId === report?.id).sort((left, right) => left.order - right.order),
    [data.reportSections, report?.id],
  );
  const nodes = useMemo(() => listSynthesisNodes(data), [data]);
  const latestReportVersion = report
    ? data.reportVersions.filter((item) => item.reportId === report.id).reduce<(typeof data.reportVersions)[number] | null>(
      (latest, item) => !latest || item.version > latest.version ? item : latest,
      null,
    )
    : null;

  function commit(updater: (current: WorkspaceData) => WorkspaceData) {
    if (!isExample) updateData(updater);
  }

  function updateDefinition(patch: Partial<FinalProblemDefinition>) {
    if (!definition) return;
    commit((current) => ({
      ...current,
      finalProblemDefinitions: setValue(current.finalProblemDefinitions, {
        ...definition,
        ...patch,
        updatedAt: new Date().toISOString(),
      }),
    }));
  }

  function updateAlternative(item: ProblemAlternative, patch: Partial<ProblemAlternative>) {
    commit((current) => ({
      ...current,
      problemAlternatives: setValue(current.problemAlternatives, {
        ...item,
        ...patch,
        updatedAt: new Date().toISOString(),
      }),
    }));
  }

  function createDefinition() {
    const created = createEntity< Omit<FinalProblemDefinition, "id" | "createdAt" | "updatedAt"> >({
      title: "최종 문제 정의",
      statement: "",
      scope: "",
      status: "draft",
      selectedAlternativeId: null,
    });
    commit((current) => ({ ...current, finalProblemDefinitions: [...current.finalProblemDefinitions, created] }));
    setDefinitionId(created.id);
    setAlternativeId("");
  }

  function createAlternative() {
    if (!definition) return;
    const created = createEntity< Omit<ProblemAlternative, "id" | "createdAt" | "updatedAt"> >({
      definitionId: definition.id,
      title: `대안 ${alternatives.length + 1}`,
      statement: "",
      rationale: "",
      status: "proposed",
      candidateIds: [],
      evidenceIds: [],
      counterargumentIds: [],
      comparisonScores: {},
    });
    commit((current) => ({ ...current, problemAlternatives: [...current.problemAlternatives, created] }));
    setAlternativeId(created.id);
  }

  function addProblemCriterion() {
    const created = createEntity< Omit<ProblemComparisonCriterion, "id" | "createdAt" | "updatedAt"> >({
      name: `비교 기준 ${data.problemComparisonCriteria.length + 1}`,
      weight: 1,
    });
    commit((current) => ({ ...current, problemComparisonCriteria: [...current.problemComparisonCriteria, created] }));
  }

  function updateProblemCriterion(item: ProblemComparisonCriterion, patch: Partial<ProblemComparisonCriterion>) {
    commit((current) => ({
      ...current,
      problemComparisonCriteria: setValue(current.problemComparisonCriteria, {
        ...item,
        ...patch,
        updatedAt: new Date().toISOString(),
      }),
    }));
  }

  function selectAlternative(item: ProblemAlternative) {
    if (!definition) return;
    const selection = selectProblemAlternative(definition, data.problemAlternatives, item.id);
    commit((current) => ({
      ...current,
      problemAlternatives: current.problemAlternatives.map((currentItem) =>
        currentItem.definitionId === definition.id
          ? selection.alternatives.find((candidate) => candidate.id === currentItem.id) ?? currentItem
          : currentItem,
      ),
      finalProblemDefinitions: current.finalProblemDefinitions.map((currentItem) =>
        currentItem.id === selection.definition.id ? selection.definition : currentItem,
      ),
    }));
  }

  function saveProblemRevision() {
    if (!definition) return;
    const revision = createProblemDefinitionRevision(data, definition.id, revisionReason);
    commit((current) => ({ ...current, problemDefinitionRevisions: [...current.problemDefinitionRevisions, revision] }));
    setRevisionReason("");
  }

  function addStrategy() {
    const created = createEntity< Omit<DesignStrategy, "id" | "createdAt" | "updatedAt"> >({
      title: `설계 전략 ${data.designStrategies.length + 1}`,
      statement: "",
      status: "proposed",
      problemAlternativeId: null,
      evidenceIds: [],
      counterargumentIds: [],
    });
    commit((current) => ({ ...current, designStrategies: [...current.designStrategies, created] }));
    setStrategyId(created.id);
  }

  function updateStrategy(patch: Partial<DesignStrategy>) {
    if (!strategy) return;
    commit((current) => ({
      ...current,
      designStrategies: setValue(current.designStrategies, { ...strategy, ...patch, updatedAt: new Date().toISOString() }),
    }));
  }

  function addStrategyCriterion() {
    const created = createEntity< Omit<StrategyCriterion, "id" | "createdAt" | "updatedAt"> >({
      name: `평가 기준 ${data.strategyCriteria.length + 1}`,
      weight: 1,
      requiredEvidence: true,
    });
    commit((current) => ({ ...current, strategyCriteria: [...current.strategyCriteria, created] }));
  }

  function updateStrategyCriterion(item: StrategyCriterion, patch: Partial<StrategyCriterion>) {
    commit((current) => ({
      ...current,
      strategyCriteria: setValue(current.strategyCriteria, { ...item, ...patch, updatedAt: new Date().toISOString() }),
    }));
  }

  function updateStrategyScore(criterion: StrategyCriterion, patch: Partial<StrategyScore>) {
    if (!strategy) return;
    commit((current) => {
      const existing = current.strategyScores.find((item) =>
        item.strategyId === strategy.id && item.criterionId === criterion.id,
      );
      const score: StrategyScore = existing
        ? { ...existing, ...patch, updatedAt: new Date().toISOString() }
        : createEntity({
          strategyId: strategy.id,
          criterionId: criterion.id,
          score: null,
          rationale: "",
          evidenceIds: [],
          ...patch,
        });
      return {
        ...current,
        strategyScores: existing
          ? setValue(current.strategyScores, score)
          : [...current.strategyScores, score],
      };
    });
  }

  function addRequirement() {
    if (!newRequirementTitle.trim()) return;
    const created = createEntity< Omit<BriefRequirement, "id" | "createdAt" | "updatedAt"> >({
      code: nextRequirementCode(data.briefRequirements),
      title: newRequirementTitle.trim(),
      description: "",
      priority: "must",
      status: "draft",
      strategyIds: [],
      insightIds: [],
      evidenceIds: [],
      questionIds: [],
      counterargumentIds: [],
    });
    commit((current) => ({ ...current, briefRequirements: [...current.briefRequirements, created] }));
    setNewRequirementTitle("");
  }

  function updateRequirement(item: BriefRequirement, patch: Partial<BriefRequirement>) {
    commit((current) => ({
      ...current,
      briefRequirements: setValue(current.briefRequirements, { ...item, ...patch, updatedAt: new Date().toISOString() }),
    }));
  }

  function addSynthesis() {
    const created = createEntity< Omit<ResearchSynthesis, "id" | "createdAt" | "updatedAt"> >({
      title: `연구 종합 ${data.researchSyntheses.length + 1}`,
    });
    commit((current) => ({ ...current, researchSyntheses: [...current.researchSyntheses, created] }));
    setSynthesisId(created.id);
  }

  function addSynthesisLink() {
    if (!synthesis || !newSynthesisNode) return;
    const selectedNode = nodes.find((item) => `${item.kind}::${item.id}` === newSynthesisNode);
    if (!selectedNode) return;
    const created = createEntity< Omit<SynthesisLink, "id" | "createdAt" | "updatedAt"> >({
      synthesisId: synthesis.id,
      sourceKind: selectedNode.kind,
      sourceId: selectedNode.id,
      relation: newSynthesisRelation,
      questionIds: newSynthesisQuestions,
      requirementIds: newSynthesisRequirements,
      rationale: "",
    });
    commit((current) => ({ ...current, synthesisLinks: [...current.synthesisLinks, created] }));
    setNewSynthesisNode("");
    setNewSynthesisQuestions([]);
    setNewSynthesisRequirements([]);
  }

  function addReport() {
    const created = createEntity< Omit<ResearchReport, "id" | "createdAt" | "updatedAt"> >({
      title: `연구 보고서 ${data.researchReports.length + 1}`,
      synthesisId: synthesis?.id ?? null,
      sourceIds: [],
    });
    commit((current) => ({ ...current, researchReports: [...current.researchReports, created] }));
    setReportId(created.id);
  }

  function updateReport(patch: Partial<ResearchReport>) {
    if (!report) return;
    commit((current) => ({
      ...current,
      researchReports: setValue(current.researchReports, { ...report, ...patch, updatedAt: new Date().toISOString() }),
    }));
  }

  function addSection() {
    if (!report) return;
    const created = createEntity< Omit<ResearchReportSection, "id" | "createdAt" | "updatedAt"> >({
      reportId: report.id,
      title: `새 섹션 ${sections.length + 1}`,
      body: "",
      order: sections.length,
      sourceIds: [],
      requirementIds: [],
      synthesisLinkIds: [],
      attachmentIds: [],
    });
    commit((current) => ({ ...current, reportSections: [...current.reportSections, created] }));
  }

  function updateSection(section: ResearchReportSection, patch: Partial<ResearchReportSection>) {
    commit((current) => ({
      ...current,
      reportSections: setValue(current.reportSections, {
        ...section,
        ...patch,
        updatedAt: new Date().toISOString(),
      }),
    }));
  }

  function moveSection(section: ResearchReportSection, direction: -1 | 1) {
    const index = sections.findIndex((item) => item.id === section.id);
    const other = sections[index + direction];
    if (index < 0 || !other) return;
    const now = new Date().toISOString();
    commit((current) => ({
      ...current,
      reportSections: current.reportSections.map((item) =>
        item.id === section.id ? { ...item, order: other.order, updatedAt: now }
          : item.id === other.id ? { ...item, order: section.order, updatedAt: now }
            : item,
      ),
    }));
  }

  function removeSection(section: ResearchReportSection) {
    commit((current) => {
      const remaining = current.reportSections.filter((item) => item.id !== section.id);
      const usedAttachmentIds = new Set(remaining.flatMap((item) => item.attachmentIds));
      return {
        ...current,
        reportSections: remaining.map((item, index) => ({ ...item, order: index })),
        reportAttachments: current.reportAttachments.filter((item) =>
          item.reportId !== section.reportId || usedAttachmentIds.has(item.id),
        ),
      };
    });
  }

  async function importAttachment(event: ChangeEvent<HTMLInputElement>, section: ResearchReportSection) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !report) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setExportError("첨부 파일은 파일당 5 MiB 이하만 추가할 수 있습니다.");
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string"
          ? resolve(reader.result)
          : reject(new Error("첨부 파일을 읽지 못했습니다."));
        reader.onerror = () => reject(reader.error ?? new Error("첨부 파일을 읽지 못했습니다."));
        reader.readAsDataURL(file);
      });
      const attachment = createEntity< Omit<ResearchReportAttachment, "id" | "createdAt" | "updatedAt"> >({
        reportId: report.id,
        fileName: file.name,
        mediaType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        dataUrl,
      });
      commit((current) => ({
        ...current,
        reportAttachments: [...current.reportAttachments, attachment],
        reportSections: current.reportSections.map((item) => item.id === section.id
          ? { ...item, attachmentIds: [...item.attachmentIds, attachment.id], updatedAt: new Date().toISOString() }
          : item),
      }));
      setExportError("");
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "첨부 파일을 가져오지 못했습니다.");
    }
  }

  function saveReportSnapshot() {
    if (!report) return;
    const version = createReportVersion(data, report.id);
    commit((current) => ({ ...current, reportVersions: [...current.reportVersions, version] }));
  }

  function exportReport(format: "md" | "csv" | "json" | "svg" | "png" | "pdf") {
    if (!report) return;
    setExportError("");
    try {
      const bundle = createReportExportBundle(data, report.id);
      const fileName = report.title.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-") || "research-report";
      if (format === "md") downloadText(reportToMarkdown(bundle), `${fileName}.md`, "text/markdown;charset=utf-8");
      else if (format === "csv") downloadText(reportToCsv(bundle), `${fileName}.csv`, "text/csv;charset=utf-8");
      else if (format === "json") downloadText(reportToJson(bundle), `${fileName}.json`, "application/json;charset=utf-8");
      else if (format === "svg") downloadText(reportToSvg(bundle), `${fileName}.svg`, "image/svg+xml;charset=utf-8");
      else if (format === "png") {
        void svgToPngBlob(reportToSvg(bundle)).then((blob) => downloadBlob(blob, `${fileName}.png`)).catch((error: unknown) => {
          setExportError(error instanceof Error ? error.message : "PNG 파일을 만들지 못했습니다.");
        });
      } else window.print();
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "보고서를 내보내지 못했습니다.");
    }
  }

  const status = report ? hasReportChanges(data, report.id) : false;
  const coverage = synthesis ? evaluateSynthesisCoverage(data, synthesis.id) : null;

  return <>
    <div className="page-heading">
      <div className="heading-index">15</div>
      <div className="heading-main">
        <div className="eyebrow">FINAL RESEARCH / PHASE 3-2</div>
        <h1>문제 정의에서 연구 보고서까지 연결합니다</h1>
        <p>근거와 요구사항은 원본 ID로 재사용합니다. 점수와 구조 점검은 사용자의 판단을 대신하지 않습니다.</p>
      </div>
      <div className="heading-count"><strong>{String(data.finalProblemDefinitions.length + data.designStrategies.length + data.briefRequirements.length).padStart(2, "0")}</strong><span>RECORDS</span></div>
    </div>
    <div className="final-research-tabs" role="tablist" aria-label="최종 연구 단계">
      {TABS.map((item) => <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={tab === item.id}
        className={tab === item.id ? "active" : ""}
        onClick={() => setTab(item.id)}
      >{item.label}</button>)}
    </div>
    {isExample && <p className="readonly-note">예시 데이터는 읽기 전용입니다. 프로젝트 데이터와 섞이지 않습니다.</p>}
    <fieldset className="final-research-form" disabled={isExample}>
      {tab === "problem" && <div className="final-research-workspace">
        <section className="analysis-panel">
          <div className="section-head"><div><span className="eyebrow">FINAL PROBLEM DEFINITION</span><h2>최종 문제 정의</h2></div>
            {!isExample && <button type="button" className="button small-button" onClick={createDefinition}>＋ 정의 추가</button>}
          </div>
          {data.finalProblemDefinitions.length > 0 && <label className="field"><span>정의 기록</span><select value={definition?.id ?? ""} onChange={(event) => { setDefinitionId(event.target.value); setAlternativeId(""); }}>
            {data.finalProblemDefinitions.map((item) => <option key={item.id} value={item.id}>{item.title || "이름 없는 정의"} · {PROBLEM_STATUS[item.status]}</option>)}
          </select></label>}
          {!definition ? <p className="small-empty">최종 문제 정의를 추가해 대안과 근거를 비교하세요.</p> : <>
            <div className="analysis-form-grid">
              <label className="field"><span>정의 이름</span><input value={definition.title} onChange={(event) => updateDefinition({ title: event.target.value })} /></label>
              <label className="field"><span>상태</span><select value={definition.status} onChange={(event) => updateDefinition({ status: event.target.value as FinalProblemDefinition["status"] })}>{Object.entries(PROBLEM_STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
              <label className="field full-width"><span>최종 문제 정의</span><textarea rows={3} value={definition.statement} onChange={(event) => updateDefinition({ statement: event.target.value })} placeholder="누가, 어떤 맥락에서, 어떤 문제를 겪는지 기술합니다." /></label>
              <label className="field full-width"><span>범위·적용 조건</span><textarea rows={2} value={definition.scope} onChange={(event) => updateDefinition({ scope: event.target.value })} /></label>
            </div>
            <div className="section-head final-subhead"><div><span className="eyebrow">ALTERNATIVES & COMPARISON</span><h2>문제 정의 대안</h2></div>
              {!isExample && <button type="button" className="button small-button" onClick={createAlternative}>＋ 대안 추가</button>}
            </div>
            {alternatives.map((item) => {
              const score = evaluateProblemAlternative(item, data.problemComparisonCriteria);
              const unresolved = findUnresolvedCounterarguments(data, item);
              return <article key={item.id} className={`final-record-card ${activeAlternative?.id === item.id ? "selected" : ""}`}>
                <div className="section-head"><div><strong>{item.title || "이름 없는 대안"}</strong><span className="status">{ALTERNATIVE_STATUS[item.status]}</span></div>
                  {definition.selectedAlternativeId === item.id && <span className="status reviewed">최종 선택</span>}
                </div>
                <div className="analysis-form-grid">
                  <label className="field"><span>대안 이름</span><input value={item.title} onChange={(event) => updateAlternative(item, { title: event.target.value })} /></label>
                  <label className="field"><span>대안 상태</span><select value={item.status} onChange={(event) => updateAlternative(item, { status: event.target.value as ProblemAlternative["status"] })}>{Object.entries(ALTERNATIVE_STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
                  <label className="field full-width"><span>문제 문장</span><textarea rows={2} value={item.statement} onChange={(event) => updateAlternative(item, { statement: event.target.value })} /></label>
                  <label className="field full-width"><span>선정 근거·한계</span><textarea rows={2} value={item.rationale} onChange={(event) => updateAlternative(item, { rationale: event.target.value })} /></label>
                </div>
                <div className="research-reference-grid">
                  <fieldset className="field checkbox-field"><legend>연결된 문제 후보</legend><div className="checkbox-list">{data.candidates.map((candidate) => <label key={candidate.id}><input type="checkbox" checked={item.candidateIds.includes(candidate.id)} onChange={(event) => updateAlternative(item, { candidateIds: toggleId(item.candidateIds, candidate.id, event.target.checked) })} />{candidate.title || "이름 없는 후보"}</label>)}</div></fieldset>
                  <fieldset className="field checkbox-field"><legend>Evidence</legend><div className="checkbox-list">{data.evidence.map((evidence) => <label key={evidence.id}><input type="checkbox" checked={item.evidenceIds.includes(evidence.id)} onChange={(event) => updateAlternative(item, { evidenceIds: toggleId(item.evidenceIds, evidence.id, event.target.checked) })} />{evidence.excerpt.slice(0, 90) || "근거 발췌 미입력"}</label>)}</div></fieldset>
                  <fieldset className="field checkbox-field"><legend>관련 반론</legend><div className="checkbox-list">{data.counterarguments.map((counterargument) => <label key={counterargument.id}><input type="checkbox" checked={item.counterargumentIds.includes(counterargument.id)} onChange={(event) => updateAlternative(item, { counterargumentIds: toggleId(item.counterargumentIds, counterargument.id, event.target.checked) })} />{counterargument.targetClaim || counterargument.designProposal || "반론"}</label>)}</div></fieldset>
                </div>
                {unresolved.length > 0 && <p className="warning-copy">미해결 반론 {unresolved.length}건: 검토 완료가 아니거나 반대 근거가 연결되지 않았습니다.</p>}
                {unresolved.length > 0 && <ul className="final-gap-list">{unresolved.map((id) => {
                  const counterargument = data.counterarguments.find((record) => record.id === id);
                  return <li key={id}>{counterargument?.targetClaim || counterargument?.designProposal || "반론"} · {counterargument ? statusLabel(counterargument.reviewStatus) : "참조 미해결"}</li>;
                })}</ul>}
                <p className="final-score">비교 점수: {score.score === null ? "미완료" : score.score.toFixed(2)} · 입력 {score.completed}/{score.total} 기준</p>
                {definition.selectedAlternativeId !== item.id && <button type="button" className="button small-button" onClick={() => selectAlternative(item)}>최종 대안으로 선택</button>}
              </article>;
            })}
            <section className="final-subsection">
              <div className="section-head"><div><span className="eyebrow">EDITABLE COMPARISON CRITERIA</span><h2>대안 비교 기준</h2></div>
                {!isExample && <button type="button" className="button small-button" onClick={addProblemCriterion}>＋ 기준 추가</button>}
              </div>
              {data.problemComparisonCriteria.map((criterion) => <div className="final-criterion-row" key={criterion.id}>
                <input aria-label="문제 정의 비교 기준" value={criterion.name} onChange={(event) => updateProblemCriterion(criterion, { name: event.target.value })} />
                <label>가중치<input aria-label={`${criterion.name} 가중치`} type="number" min="0" step="0.1" value={criterion.weight} onChange={(event) => updateProblemCriterion(criterion, { weight: Math.max(0, Number(event.target.value) || 0) })} /></label>
              </div>)}
              {alternatives.length > 0 && <div className="final-comparison-grid">{alternatives.map((item) => <div key={item.id}><strong>{item.title || "대안"}</strong>{data.problemComparisonCriteria.map((criterion) => <label className="field" key={criterion.id}><span>{criterion.name}</span><select value={item.comparisonScores[criterion.id] ?? ""} onChange={(event) => updateAlternative(item, { comparisonScores: { ...item.comparisonScores, [criterion.id]: event.target.value ? Number(event.target.value) : null } })}><option value="">미입력</option>{[1, 2, 3, 4, 5].map((score) => <option value={score} key={score}>{score}</option>)}</select></label>)}</div>)}</div>}
            </section>
            {!isExample && <section className="final-subsection">
              <div className="section-head"><div><span className="eyebrow">APPEND-ONLY HISTORY</span><h2>문제 정의 변경 이력</h2></div></div>
              <div className="final-inline-form"><label className="field"><span>기록 사유</span><input value={revisionReason} onChange={(event) => setRevisionReason(event.target.value)} placeholder="예: 현장 조사 후 범위 조정" /></label><button type="button" className="button" onClick={saveProblemRevision}>현재 정의 기록</button></div>
              <ol className="final-version-list">{data.problemDefinitionRevisions.filter((item) => item.definitionId === definition.id).sort((left, right) => right.version - left.version).map((item) => <li key={item.id}><strong>v{item.version}</strong><span>{item.reason || "사유 미기록"}</span><time>{new Date(item.createdAt).toLocaleString()}</time></li>)}</ol>
            </section>}
          </>}
        </section>
      </div>}

      {tab === "strategy" && <div className="final-research-workspace">
        <section className="analysis-panel">
          <div className="section-head"><div><span className="eyebrow">DESIGN STRATEGY</span><h2>설계 전략 대안</h2></div>
            {!isExample && <button type="button" className="button small-button" onClick={addStrategy}>＋ 전략 추가</button>}
          </div>
          {data.designStrategies.length > 0 && <label className="field"><span>전략 대안</span><select value={strategy?.id ?? ""} onChange={(event) => setStrategyId(event.target.value)}>{data.designStrategies.map((item) => <option key={item.id} value={item.id}>{item.title} · {STRATEGY_STATUS[item.status]}</option>)}</select></label>}
          {data.designStrategies.length > 1 && data.strategyCriteria.length > 0 && <div className="table-wrap matrix-wrap">
            <table className="data-table case-comparison-table strategy-comparison-table">
              <thead><tr><th className="sticky-first">전략 대안</th>{data.strategyCriteria.map((criterion) => <th key={criterion.id}>{criterion.name}<small>가중치 {criterion.weight}{criterion.requiredEvidence ? " · 필수 근거" : ""}</small></th>)}<th>가중 평가</th></tr></thead>
              <tbody>{data.designStrategies.map((item) => {
                const evaluation = evaluateDesignStrategy(item, data.strategyCriteria, data.strategyScores);
                return <tr key={item.id} className={item.id === strategy?.id ? "selected-row" : ""} onClick={() => setStrategyId(item.id)}>
                  <td className="sticky-first"><strong>{item.title}</strong><small>{STRATEGY_STATUS[item.status]}</small></td>
                  {data.strategyCriteria.map((criterion) => {
                    const score = data.strategyScores.find((entry) => entry.strategyId === item.id && entry.criterionId === criterion.id);
                    const missingEvidence = criterion.requiredEvidence && !score?.evidenceIds.length;
                    return <td key={criterion.id}>{missingEvidence ? <span className="warning-copy">근거 필요</span> : score?.score ?? "미입력"}</td>;
                  })}
                  <td>{evaluation.score === null ? "미완료" : evaluation.score.toFixed(2)}<small>{evaluation.completed}/{evaluation.total} 기준</small></td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
          {!strategy ? <p className="small-empty">비교할 설계 전략 대안을 추가하세요.</p> : <>
            <div className="analysis-form-grid">
              <label className="field"><span>전략 이름</span><input value={strategy.title} onChange={(event) => updateStrategy({ title: event.target.value })} /></label>
              <label className="field"><span>상태</span><select value={strategy.status} onChange={(event) => updateStrategy({ status: event.target.value as DesignStrategy["status"] })}>{Object.entries(STRATEGY_STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
              <label className="field full-width"><span>전략 설명</span><textarea rows={3} value={strategy.statement} onChange={(event) => updateStrategy({ statement: event.target.value })} /></label>
              <label className="field"><span>문제 정의 대안 연결</span><select value={strategy.problemAlternativeId ?? ""} onChange={(event) => updateStrategy({ problemAlternativeId: event.target.value || null })}><option value="">미연결</option>{data.problemAlternatives.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
            </div>
            <div className="research-reference-grid">
              <fieldset className="field checkbox-field"><legend>Evidence</legend><div className="checkbox-list">{data.evidence.map((evidence) => <label key={evidence.id}><input type="checkbox" checked={strategy.evidenceIds.includes(evidence.id)} onChange={(event) => updateStrategy({ evidenceIds: toggleId(strategy.evidenceIds, evidence.id, event.target.checked) })} />{evidence.excerpt.slice(0, 90) || "근거 발췌 미입력"}</label>)}</div></fieldset>
              <fieldset className="field checkbox-field"><legend>반론</legend><div className="checkbox-list">{data.counterarguments.map((item) => <label key={item.id}><input type="checkbox" checked={strategy.counterargumentIds.includes(item.id)} onChange={(event) => updateStrategy({ counterargumentIds: toggleId(strategy.counterargumentIds, item.id, event.target.checked) })} />{item.targetClaim || "반론"}</label>)}</div></fieldset>
            </div>
          </>}
          <div className="final-subsection">
            <div className="section-head"><div><span className="eyebrow">WEIGHTED CRITERIA</span><h2>편집 가능한 평가 기준</h2><p className="table-caption">필수 근거가 누락되면 비교 점수는 미완료로 유지됩니다.</p></div>
              {!isExample && <button type="button" className="button small-button" onClick={addStrategyCriterion}>＋ 기준 추가</button>}
            </div>
            {data.strategyCriteria.map((criterion) => <div className="final-criterion-row" key={criterion.id}>
              <input aria-label="전략 평가 기준" value={criterion.name} onChange={(event) => updateStrategyCriterion(criterion, { name: event.target.value })} />
              <label>가중치<input aria-label={`${criterion.name} 가중치`} type="number" min="0" step="0.1" value={criterion.weight} onChange={(event) => updateStrategyCriterion(criterion, { weight: Math.max(0, Number(event.target.value) || 0) })} /></label>
              <label><input type="checkbox" checked={criterion.requiredEvidence} onChange={(event) => updateStrategyCriterion(criterion, { requiredEvidence: event.target.checked })} />필수 근거</label>
            </div>)}
            {strategy && data.strategyCriteria.length > 0 && <>
              <p className="final-score">가중 평가: {evaluateDesignStrategy(strategy, data.strategyCriteria, data.strategyScores).score === null ? "미완료" : evaluateDesignStrategy(strategy, data.strategyCriteria, data.strategyScores).score?.toFixed(2)} · 입력 {evaluateDesignStrategy(strategy, data.strategyCriteria, data.strategyScores).completed}/{evaluateDesignStrategy(strategy, data.strategyCriteria, data.strategyScores).total} 기준</p>
              {data.strategyCriteria.map((criterion) => {
                const score = data.strategyScores.find((item) => item.strategyId === strategy.id && item.criterionId === criterion.id);
                const missingEvidence = criterion.requiredEvidence && !score?.evidenceIds.length;
                return <div className="strategy-score-row" key={criterion.id}>
                  <div><strong>{criterion.name}</strong><small>가중치 {criterion.weight}{criterion.requiredEvidence ? " · 필수 근거" : ""}</small></div>
                  <label className="field"><span>점수</span><select value={score?.score ?? ""} onChange={(event) => updateStrategyScore(criterion, { score: event.target.value ? Number(event.target.value) : null })}><option value="">미입력</option>{[1, 2, 3, 4, 5].map((value) => <option value={value} key={value}>{value}</option>)}</select></label>
                  <label className="field"><span>판단 이유</span><textarea rows={2} value={score?.rationale ?? ""} onChange={(event) => updateStrategyScore(criterion, { rationale: event.target.value })} /></label>
                  <fieldset className="field checkbox-field"><legend>기준 근거{missingEvidence && <span className="warning-copy"> · 근거 필요</span>}</legend><div className="checkbox-list">{data.evidence.map((evidence) => <label key={evidence.id}><input type="checkbox" checked={score?.evidenceIds.includes(evidence.id) ?? false} onChange={(event) => updateStrategyScore(criterion, { evidenceIds: toggleId(score?.evidenceIds ?? [], evidence.id, event.target.checked) })} />{evidence.excerpt.slice(0, 75) || "근거"}</label>)}</div></fieldset>
                  {missingEvidence && <p className="warning-copy">필수 근거 누락: 점수 입력과 관계없이 이 전략은 완성으로 계산되지 않습니다.</p>}
                </div>;
              })}
            </>}
          </div>
        </section>
      </div>}

      {tab === "brief" && <div className="final-research-workspace">
        <section className="analysis-panel">
          <div className="section-head"><div><span className="eyebrow">DESIGN BRIEF</span><h2>추적 가능한 디자인 요구사항</h2><p className="table-caption">자동 생성된 REQ ID는 편집할 수 없으며, 원본 관계를 바꾸어도 유지됩니다.</p></div></div>
          {!isExample && <form className="final-inline-form" onSubmit={(event) => { event.preventDefault(); addRequirement(); }}>
            <label className="field"><span>새 요구사항</span><input value={newRequirementTitle} onChange={(event) => setNewRequirementTitle(event.target.value)} placeholder="예: 대기 중 시야와 프라이버시 조절" required /></label>
            <button type="submit" className="button primary">＋ 요구사항 추가</button>
          </form>}
          {data.briefRequirements.length === 0 ? <p className="small-empty">요구사항을 추가하고 전략·인사이트·근거·질문·반론에 연결하세요.</p> : <div className="final-requirement-list">{data.briefRequirements.map((item) => <article key={item.id} className="final-record-card">
            <div className="final-requirement-heading"><strong>{item.code}</strong><input aria-label={`${item.code} 요구사항 이름`} value={item.title} onChange={(event) => updateRequirement(item, { title: event.target.value })} />
              <select aria-label={`${item.code} 우선순위`} value={item.priority} onChange={(event) => updateRequirement(item, { priority: event.target.value as BriefRequirement["priority"] })}>{PRIORITIES.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select>
              <select aria-label={`${item.code} 상태`} value={item.status} onChange={(event) => updateRequirement(item, { status: event.target.value as BriefRequirement["status"] })}>{REQUIREMENT_STATUSES.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select>
            </div>
            <label className="field"><span>요구 내용·수용 조건</span><textarea rows={2} value={item.description} onChange={(event) => updateRequirement(item, { description: event.target.value })} /></label>
            <div className="research-reference-grid">
              <fieldset className="field checkbox-field"><legend>설계 전략</legend><div className="checkbox-list">{data.designStrategies.map((source) => <label key={source.id}><input type="checkbox" checked={item.strategyIds.includes(source.id)} onChange={(event) => updateRequirement(item, { strategyIds: toggleId(item.strategyIds, source.id, event.target.checked) })} />{source.title}</label>)}</div></fieldset>
              <fieldset className="field checkbox-field"><legend>인사이트</legend><div className="checkbox-list">{data.insights.map((source) => <label key={source.id}><input type="checkbox" checked={item.insightIds.includes(source.id)} onChange={(event) => updateRequirement(item, { insightIds: toggleId(item.insightIds, source.id, event.target.checked) })} />{source.title}</label>)}</div></fieldset>
              <fieldset className="field checkbox-field"><legend>Evidence</legend><div className="checkbox-list">{data.evidence.map((source) => <label key={source.id}><input type="checkbox" checked={item.evidenceIds.includes(source.id)} onChange={(event) => updateRequirement(item, { evidenceIds: toggleId(item.evidenceIds, source.id, event.target.checked) })} />{source.excerpt.slice(0, 90) || "근거"}</label>)}</div></fieldset>
              <fieldset className="field checkbox-field"><legend>조사 질문</legend><div className="checkbox-list">{data.questions.map((source) => <label key={source.id}><input type="checkbox" checked={item.questionIds.includes(source.id)} onChange={(event) => updateRequirement(item, { questionIds: toggleId(item.questionIds, source.id, event.target.checked) })} />{source.title}</label>)}</div></fieldset>
              <fieldset className="field checkbox-field"><legend>반론</legend><div className="checkbox-list">{data.counterarguments.map((source) => <label key={source.id}><input type="checkbox" checked={item.counterargumentIds.includes(source.id)} onChange={(event) => updateRequirement(item, { counterargumentIds: toggleId(item.counterargumentIds, source.id, event.target.checked) })} />{source.targetClaim || "반론"}</label>)}</div></fieldset>
            </div>
          </article>)}</div>}
        </section>
      </div>}

      {tab === "synthesis-report" && <div className="final-research-workspace">
        <section className="analysis-panel">
          <div className="section-head"><div><span className="eyebrow">RESEARCH SYNTHESIS · M:N TRACEABILITY</span><h2>연구 종합</h2></div>
            {!isExample && <button type="button" className="button small-button" onClick={addSynthesis}>＋ 종합 추가</button>}
          </div>
          {data.researchSyntheses.length > 0 && <label className="field"><span>연구 종합</span><select value={synthesis?.id ?? ""} onChange={(event) => setSynthesisId(event.target.value)}>{data.researchSyntheses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
          {!synthesis ? <p className="small-empty">종합 기록을 추가해 기존 그래프 노드를 질문·요구사항과 연결하세요.</p> : <>
            <label className="field"><span>종합 제목</span><input value={synthesis.title} onChange={(event) => commit((current) => ({ ...current, researchSyntheses: setValue(current.researchSyntheses, { ...synthesis, title: event.target.value, updatedAt: new Date().toISOString() }) }))} /></label>
            <div className="synthesis-link-form">
              <label className="field"><span>기존 연구 노드</span><select value={newSynthesisNode} onChange={(event) => {
                setNewSynthesisNode(event.target.value);
              }}><option value="">노드 선택</option>{NODE_KINDS.map((kind) => <optgroup key={kind.value} label={kind.label}>{nodes.filter((node) => node.kind === kind.value).map((node) => <option key={node.id} value={`${node.kind}::${node.id}`}>{node.label}</option>)}</optgroup>)}</select></label>
              <label className="field"><span>관계</span><select value={newSynthesisRelation} onChange={(event) => setNewSynthesisRelation(event.target.value as SynthesisRelation)}>{SYNTHESIS_RELATIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <fieldset className="field checkbox-field"><legend>연결 조사 질문</legend><div className="checkbox-list">{data.questions.map((item) => <label key={item.id}><input type="checkbox" checked={newSynthesisQuestions.includes(item.id)} onChange={(event) => setNewSynthesisQuestions(toggleId(newSynthesisQuestions, item.id, event.target.checked))} />{item.title}</label>)}</div></fieldset>
              <fieldset className="field checkbox-field"><legend>연결 요구사항</legend><div className="checkbox-list">{data.briefRequirements.map((item) => <label key={item.id}><input type="checkbox" checked={newSynthesisRequirements.includes(item.id)} onChange={(event) => setNewSynthesisRequirements(toggleId(newSynthesisRequirements, item.id, event.target.checked))} />{item.code} · {item.title}</label>)}</div></fieldset>
              <button type="button" className="button primary" disabled={!newSynthesisNode} onClick={addSynthesisLink}>노드 연결</button>
            </div>
            <div className="evidence-summary final-coverage">
              <div>연결된 조사 질문<strong>{coverage?.coveredQuestionCount ?? 0}/{coverage?.questionCount ?? 0}</strong></div>
              <div>미연결 필수 요구사항<strong>{coverage?.uncoveredRequirementIds.length ?? 0}</strong></div>
              <div>미해결 반론<strong>{coverage?.unresolvedCounterargumentIds.length ?? 0}</strong></div>
              <div className="summary-note">근거 노드가 연결되지 않은 질문과 미검토 반론을 확인하세요.</div>
            </div>
            {coverage && <ul className="final-gap-list">
              {coverage.uncoveredQuestionIds.map((id) => <li key={id}>Evidence 연결 누락 · {data.questions.find((item) => item.id === id)?.title}</li>)}
              {coverage.uncoveredRequirementIds.map((id) => { const item = data.briefRequirements.find((entry) => entry.id === id); return <li key={id}>요구사항 커버리지 누락 · {item?.code} {item?.title}</li>; })}
              {coverage.unresolvedCounterargumentIds.map((id) => <li key={id}>미해결 반론 · {data.counterarguments.find((item) => item.id === id)?.targetClaim || "반론"}</li>)}
            </ul>}
            <div className="final-synthesis-links">{data.synthesisLinks.filter((item) => item.synthesisId === synthesis.id).map((link) => {
              const node = nodes.find((item) => item.kind === link.sourceKind && item.id === link.sourceId);
              return <article key={link.id}><span className="type-tag">{NODE_KINDS.find((item) => item.value === link.sourceKind)?.label}</span><strong>{node?.label ?? "참조 미해결"}</strong><span>{SYNTHESIS_RELATIONS.find((item) => item.value === link.relation)?.label}</span><small>질문 {link.questionIds.length} · 요구사항 {link.requirementIds.length}</small></article>;
            })}</div>
          </>}
        </section>

        <section className="analysis-panel report-panel">
          <div className="section-head"><div><span className="eyebrow">RESEARCH REPORT · VERSIONED</span><h2>연구 보고서</h2></div>
            {!isExample && <button type="button" className="button small-button" onClick={addReport}>＋ 보고서 추가</button>}
          </div>
          {data.researchReports.length > 0 && <label className="field"><span>보고서</span><select value={report?.id ?? ""} onChange={(event) => setReportId(event.target.value)}>{data.researchReports.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
          {!report ? <p className="small-empty">섹션 편집·출처 관리·버전 저장을 시작하려면 보고서를 추가하세요.</p> : <>
            <div className="report-toolbar">
              <label className="field"><span>보고서 제목</span><input value={report.title} onChange={(event) => updateReport({ title: event.target.value })} /></label>
              <label className="field"><span>연결된 연구 종합</span><select value={report.synthesisId ?? ""} onChange={(event) => updateReport({ synthesisId: event.target.value || null })}><option value="">선택 안 함</option>{data.researchSyntheses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
              <span className={`status ${status ? "needs-revision" : "reviewed"}`}>{status ? "마지막 버전 이후 변경됨" : `v${latestReportVersion?.version ?? 0} 저장됨`}</span>
            </div>
            <fieldset className="field checkbox-field"><legend>보고서 출처</legend><div className="checkbox-list">{data.sources.map((item) => <label key={item.id}><input type="checkbox" checked={report.sourceIds.includes(item.id)} onChange={(event) => updateReport({ sourceIds: toggleId(report.sourceIds, item.id, event.target.checked) })} />{item.title || "이름 없는 출처"}</label>)}</div></fieldset>
            <div className="report-actions">
              {!isExample && <button type="button" className="button primary" disabled={!status} onClick={saveReportSnapshot}>새 버전 스냅샷</button>}
              <button type="button" className="button" onClick={() => exportReport("md")}>Markdown</button>
              <button type="button" className="button" onClick={() => exportReport("csv")}>CSV</button>
              <button type="button" className="button" onClick={() => exportReport("json")}>JSON</button>
              <button type="button" className="button" onClick={() => exportReport("svg")}>SVG</button>
              <button type="button" className="button" onClick={() => exportReport("png")}>PNG</button>
              <button type="button" className="button" onClick={() => exportReport("pdf")}>PDF 인쇄</button>
            </div>
            <p className="table-caption">CSV/SVG/PNG/PDF는 텍스트와 연결 정보 중심입니다. JSON은 해당 보고서의 로컬 첨부 파일 데이터를 포함합니다. 전체 JSON 백업은 모든 프로젝트 첨부를 포함합니다.</p>
            {exportError && <p className="storage-alert" role="alert">{exportError}</p>}
            <div className="report-section-list">
              {sections.map((section, index) => <article key={section.id} className="report-section-card">
                <div className="section-head"><span className="report-section-number">{String(index + 1).padStart(2, "0")}</span>
                  <div className="section-actions"><button type="button" className="text-button" aria-label="섹션 위로 이동" disabled={index === 0} onClick={() => moveSection(section, -1)}>위로</button><button type="button" className="text-button" aria-label="섹션 아래로 이동" disabled={index === sections.length - 1} onClick={() => moveSection(section, 1)}>아래로</button><button type="button" className="text-button danger-text" onClick={() => removeSection(section)}>섹션 삭제</button></div>
                </div>
                <label className="field"><span>섹션 제목</span><input value={section.title} onChange={(event) => updateSection(section, { title: event.target.value })} /></label>
                <label className="field"><span>내용</span><textarea rows={6} value={section.body} onChange={(event) => updateSection(section, { body: event.target.value })} /></label>
                <div className="research-reference-grid">
                  <fieldset className="field checkbox-field"><legend>섹션 출처</legend><div className="checkbox-list">{data.sources.map((item) => <label key={item.id}><input type="checkbox" checked={section.sourceIds.includes(item.id)} onChange={(event) => updateSection(section, { sourceIds: toggleId(section.sourceIds, item.id, event.target.checked) })} />{item.title}</label>)}</div></fieldset>
                  <fieldset className="field checkbox-field"><legend>요구사항</legend><div className="checkbox-list">{data.briefRequirements.map((item) => <label key={item.id}><input type="checkbox" checked={section.requirementIds.includes(item.id)} onChange={(event) => updateSection(section, { requirementIds: toggleId(section.requirementIds, item.id, event.target.checked) })} />{item.code} · {item.title}</label>)}</div></fieldset>
                  {report.synthesisId && <fieldset className="field checkbox-field"><legend>종합 연결</legend><div className="checkbox-list">{data.synthesisLinks.filter((item) => item.synthesisId === report.synthesisId).map((item) => <label key={item.id}><input type="checkbox" checked={section.synthesisLinkIds.includes(item.id)} onChange={(event) => updateSection(section, { synthesisLinkIds: toggleId(section.synthesisLinkIds, item.id, event.target.checked) })} />{nodes.find((node) => node.kind === item.sourceKind && node.id === item.sourceId)?.label ?? item.sourceKind}</label>)}</div></fieldset>}
                </div>
                <div className="report-attachments">
                  <div className="section-head"><strong>첨부 자료</strong><label className="button small-button">파일 첨부<input className="visually-hidden" type="file" onChange={(event) => void importAttachment(event, section)} /></label></div>
                  {section.attachmentIds.map((id) => data.reportAttachments.find((item) => item.id === id)).filter((item): item is ResearchReportAttachment => Boolean(item)).map((item) => <div className="report-attachment-item" key={item.id}>
                    <a href={item.dataUrl} download={item.fileName}>{item.fileName}</a><small>{(item.sizeBytes / 1024).toFixed(1)} KiB · 백업 포함</small>
                    <button type="button" className="text-button danger-text" onClick={() => {
                      const remainingIds = section.attachmentIds.filter((value) => value !== item.id);
                      commit((current) => ({
                        ...current,
                        reportSections: current.reportSections.map((entry) => entry.id === section.id ? { ...entry, attachmentIds: remainingIds, updatedAt: new Date().toISOString() } : entry),
                        reportAttachments: current.reportAttachments.filter((entry) => entry.id !== item.id),
                      }));
                    }}>첨부 제거</button>
                  </div>)}
                </div>
              </article>)}
            </div>
            {!isExample && <button type="button" className="button" onClick={addSection}>＋ 보고서 섹션</button>}
            <section className="final-subsection">
              <div className="section-head"><div><span className="eyebrow">IMMUTABLE VERSIONS</span><h2>버전 이력</h2></div><span className="count-chip">{data.reportVersions.filter((item) => item.reportId === report.id).length}</span></div>
              {latestReportVersion && <p className="table-caption">최신 스냅샷 v{latestReportVersion.version} · {new Date(latestReportVersion.createdAt).toLocaleString()} · 스냅샷 이후 내용 변경은 위 상태에 표시됩니다.</p>}
              {data.reportVersions.filter((item) => item.reportId === report.id).sort((left, right) => right.version - left.version).map((item) => <details className="report-version" key={item.id}><summary>v{item.version} · {new Date(item.createdAt).toLocaleString()}</summary><pre>{item.snapshot}</pre></details>)}
            </section>
          </>}
        </section>
      </div>}
    </fieldset>
  </>;
}
