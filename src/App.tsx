import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  createEntity,
  defaultWorkspace,
  evaluateCandidate,
  removeCandidate,
  removeEvidence,
  removeQuestion,
  removeSource,
  validateAndReadBackup,
} from "./domain";
import { exampleWorkspace } from "./sampleData";
import AnalysisPage from "./AnalysisPage";
import CaseStudyPage from "./CaseStudyPage";
import ArgumentMapPage from "./ArgumentMapPage";
import LogicReviewPage from "./LogicReviewPage";
import CounterargumentPage from "./CounterargumentPage";
import FinalResearchPage from "./FinalResearchPage";
import QuantitativePage from "./QuantitativePage";
import QualitativePage from "./QualitativePage";
import AiAssistant from "./AiAssistant";
import AiQuestions from "./AiQuestions";
import AiSourceFill from "./AiSourceFill";
import AiEvidence from "./AiEvidence";
import AiStagePanel from "./AiStagePanel";
import SpacePage from "./SpacePage";
import { reviewClaim, reviewSource, scoreCandidate, sourceReviewText, type ClaimReview, aiAvailable } from "./ai";
import { loadWorkspace, saveWorkspace, storageMode } from "./storage";
import HomePage, { GlobalSearch, GlossaryList, StepNav, TaskGuide } from "./HomePage";
import { MODULE_INFO, STAGES, moduleCount, stageOf, stageProgress, type Module, type WorkModule } from "./navigation";
import type {
  Claim,
  ClaimEvidenceLink,
  ClaimType,
  Evidence,
  EvidenceRelation,
  EvaluationCriterion,
  ProblemCandidate,
  ResearchQuestion,
  ResearchStatus,
  Source,
  SourceType,
  VerificationStatus,
  WorkspaceData,
} from "./types";
import { confirmAction, notify } from "./dialog";
import { saveFile } from "./claudeHost";

type Dataset = "project" | "example";


const SOURCE_TYPES: SourceType[] = ["논문", "기사", "통계", "보고서", "인터뷰", "설문", "현장 조사", "공간 사례"];
const STATUS_LABELS: Record<ResearchStatus, string> = {
  unverified: "미검증",
  "more-research": "추가 조사",
  "in-progress": "조사 중",
  organized: "정리 완료",
};
const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  unchecked: "미확인",
  checked: "확인 완료",
  limitations: "한계 기록",
};
const CLAIM_LABELS: Record<ClaimType, string> = {
  fact: "확인된 사실",
  interpretation: "해석",
  hypothesis: "가설",
  design: "설계 제안",
};
const RELATION_LABELS: Record<EvidenceRelation, string> = {
  support: "지지",
  refute: "반박",
  reference: "참고",
  condition: "조건",
  limitation: "한계",
};

function upsert<T extends { id: string; updatedAt: string }>(items: T[], item: T): T[] {
  const index = items.findIndex((entry) => entry.id === item.id);
  if (index < 0) return [...items, item];
  return items.map((entry, current) => (current === index ? item : entry));
}

function safeExternalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  required = false,
  min,
  max,
  step,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="field">
      <span>{label}{required && <em className="required-mark">필수</em>}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
        min={min}
        max={max}
        step={step}
      />
    </label>
  );
}

function Area({
  label,
  value,
  onChange,
  placeholder,
  rows = 3,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  required?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}{required && <em className="required-mark">필수</em>}</span>
      <textarea value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} rows={rows} required={required} />
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option value={option.value} key={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function CheckList({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  selected: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <fieldset className="field checkbox-field">
      <legend>{label}</legend>
      {options.length ? (
        <div className="checkbox-list">
          {options.map((option) => (
            <label key={option.id}>
              <input
                type="checkbox"
                checked={selected.includes(option.id)}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selected, option.id]
                      : selected.filter((id) => id !== option.id),
                  )
                }
              />
              {option.label}
            </label>
          ))}
        </div>
      ) : (
        <small className="muted">먼저 연결할 항목을 등록해 주세요.</small>
      )}
    </fieldset>
  );
}

function MoreFields({ count, children }: { count: number; children: ReactNode }) {
  return (
    <details className="more-fields">
      <summary>더 보기 <small>선택 항목 {count}개</small></summary>
      <div className="form-grid">{children}</div>
    </details>
  );
}

function Status({ children, tone = "" }: { children: ReactNode; tone?: string }) {
  return <span className={`status ${tone}`}>{children}</span>;
}

function App() {
  const [workspace, setWorkspace] = useState<WorkspaceData>(() => defaultWorkspace());
  const [examples, setExamples] = useState<WorkspaceData | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [lastInStage, setLastInStage] = useState<Record<string, WorkModule>>({});
  const [dataset, setDataset] = useState<Dataset>("project");
  const [module, setModule] = useState<Module>("home");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [storageState, setStorageState] = useState<"saving" | "saved" | "error">("saved");
  const [storageError, setStorageError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const fileInput = useRef<HTMLInputElement>(null);
  const active = dataset === "project" ? workspace : examples;
  const isExample = dataset === "example";

  useEffect(() => {
    let alive = true;
    loadWorkspace()
      .then((saved) => {
        if (alive) setWorkspace(saved);
      })
      .catch((error: unknown) => {
        if (alive) setLoadError(error instanceof Error ? error.message : "저장 데이터를 불러오지 못했습니다.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (loading || loadError) return;
    setStorageState("saving");
    const snapshot = workspace;
    const timer = window.setTimeout(() => {
      saveQueue.current = saveQueue.current
        .catch(() => undefined)
        .then(() => saveWorkspace(snapshot))
        .then(() => {
          setStorageState("saved");
          setStorageError("");
        })
        .catch((error: unknown) => {
          setStorageState("error");
          setStorageError(error instanceof Error ? error.message : "저장에 실패했습니다.");
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [workspace, loading, loadError]);

  const data = active ?? workspace;
  const selected = useMemo(() => {
    if (module === "issues") return data.candidates.find((item) => item.id === selectedId);
    if (module === "questions") return data.questions.find((item) => item.id === selectedId);
    if (module === "sources") return data.sources.find((item) => item.id === selectedId);
    if (module === "evidence") return (
      data.evidence.find((item) => item.id === selectedId) ??
      data.claims.find((item) => item.id === selectedId)
    );
    return undefined;
  }, [data, module, selectedId]);

  function updateData(updater: (current: WorkspaceData) => WorkspaceData) {
    if (dataset === "project") setWorkspace(updater);
    else if (examples) setExamples((current) => current ? updater(current) : current);
  }

  function openEditor(id?: string) {
    setEditingId(id ?? null);
    setEditorOpen(true);
  }

  function finishEditor(id?: string) {
    setEditorOpen(false);
    setEditingId(null);
    if (id) setSelectedId(id);
  }

  function loadExamples() {
    if (!examples) setExamples(exampleWorkspace());
    setDataset("example");
    setModule("issues");
    setSelectedId("");
    setEditorOpen(false);
  }

  function downloadBackup() {
    const backup = {
      format: "research-workspace",
      schemaVersion: workspace.schemaVersion,
      exportedAt: new Date().toISOString(),
      data: workspace,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    saveFile(`research-workspace-${new Date().toISOString().slice(0, 10)}.json`, blob).catch((error) => notify(error instanceof Error ? error.message : "저장하지 못했어요."));
  }

  async function restoreBackup(file?: File) {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const backup = validateAndReadBackup(parsed);
      if (confirmAction("복원하면 현재 프로젝트 데이터가 백업 파일의 데이터로 대체됩니다. 계속할까요?")) {
        setWorkspace(backup.data);
        setDataset("project");
        setSelectedId("");
        setEditorOpen(false);
      }
    } catch (error) {
      notify(error instanceof Error ? `백업을 복원하지 못했습니다.\n${error.message}` : "백업 파일을 읽지 못했습니다.");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function chooseModule(next: Module) {
    if (next !== "home") setLastInStage((current) => ({ ...current, [stageOf(next).id]: next }));
    setModule(next);
    setSelectedId("");
    setEditorOpen(false);
    window.scrollTo({ top: 0 });
  }

  function openRecord(next: WorkModule, id: string) {
    setModule(next);
    setSelectedId(["issues", "questions", "sources", "evidence", "qualitative"].includes(next) ? id : "");
    setEditorOpen(false);
    window.scrollTo({ top: 0 });
  }

  function startFirstEntry(next: WorkModule) {
    setDataset("project");
    setModule(next);
    setSelectedId("");
    if (next === "issues" || next === "questions" || next === "sources") openEditor();
    else setEditorOpen(false);
  }

  function navigateToSource(sourceId: string) {
    setModule("sources");
    setSelectedId(sourceId);
    setEditorOpen(false);
  }

  function navigateToQualResponse(responseId: string) {
    setModule("qualitative");
    setSelectedId(responseId);
    setEditorOpen(false);
  }

  if (loading) return <div className="loading-screen">리서치 워크스페이스를 불러오는 중입니다…</div>;
  if (loadError) {
    return (
      <main className="load-error">
        <p className="eyebrow">자동 저장</p>
        <h1>저장 데이터를 열지 못했습니다.</h1>
        <p>{loadError}</p>
        <p>저장 데이터가 손상되었을 수 있습니다. 데이터 초기화 대신 브라우저 저장소를 보존했습니다.</p>
        <button className="button primary" onClick={() => window.location.reload()}>
          다시 시도
        </button>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">R</div>
          <div>
            <strong>리서치 워크스페이스</strong>
            <small>실내디자인 졸업작품 2027</small>
          </div>
        </div>
        <button className={module === "home" ? "nav-home active" : "nav-home"} onClick={() => chooseModule("home")} aria-current={module === "home" ? "page" : undefined}>
          <span className="nav-home-icon" aria-hidden="true">⌂</span>
          <span>홈</span>
        </button>
        <nav className="stage-nav simple" aria-label="리서치 단계">
          {STAGES.map((stage, stageIndex) => {
            const progress = stageProgress(stage, data);
            const current = module !== "home" && stageOf(module).id === stage.id;
            return (
              <button key={stage.id} className={current ? "stage-link active" : "stage-link"} aria-current={current ? "page" : undefined} onClick={() => chooseModule(lastInStage[stage.id] ?? stage.modules[0])}>
                <span className={progress.done === progress.total ? "stage-step done" : "stage-step"}>{progress.done === progress.total ? "✓" : stageIndex + 1}</span>
                <span className="stage-link-text"><strong>{stage.label}</strong><small>{stage.summary}</small></span>
                <span className="stage-link-count">{progress.done}/{progress.total}</span>
              </button>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <span className="sidebar-status-dot" />
          <span>이 브라우저에 자동 저장돼요</span>
        </div>
      </aside>

      <main className="main-column">
        <header className="topbar">
          <div className="breadcrumb">
            {module === "home" ? <strong>홈</strong> : <><span>{stageOf(module).label}</span><b aria-hidden="true">›</b><strong>{MODULE_INFO[module].label}</strong></>}
          </div>
          <GlobalSearch data={data} onOpen={openRecord} />
          <div className="top-actions">
            <button className="button ai-open" onClick={() => setAiOpen(true)}>✨ AI 도우미</button>
            <div className="save-indicator" role="status">
              <span className={`save-dot ${storageState}`} />
              {storageState === "saving" ? "저장 중…" : storageState === "error" ? "⚠ 저장 실패" : storageMode === "offline" ? "⚠ 이 기기에만 저장됨" : storageMode === "cloud" ? "✓ Claude에 저장됨" : "✓ 저장됨"}
            </div>
            <button className="button quiet" onClick={downloadBackup}>JSON 내보내기</button>
            <button className="button quiet" onClick={() => fileInput.current?.click()}>백업 복원</button>
            <input ref={fileInput} className="visually-hidden" type="file" accept="application/json,.json" onChange={(event) => void restoreBackup(event.target.files?.[0])} />
            <div className="top-divider" />
            <button className={!isExample ? "dataset-button selected" : "dataset-button"} onClick={() => { setDataset("project"); setSelectedId(""); }}>
              <span />프로젝트 데이터
            </button>
            {examples ? (
              <button className={isExample ? "dataset-button selected sample" : "dataset-button sample"} onClick={() => { setDataset("example"); setSelectedId(""); }}>
                예시 데이터
              </button>
            ) : (
              <button className="button sample-load" onClick={loadExamples}>예시 불러오기</button>
            )}
            {examples && <button className="icon-button remove-samples" title="예시 데이터 제거" aria-label="예시 데이터 제거" onClick={() => {
              if (confirmAction("휘발성 예시 데이터를 제거할까요? 프로젝트 데이터에는 영향이 없습니다.")) {
                setExamples(null);
                setDataset("project");
                setSelectedId("");
              }
            }}>×</button>}
          </div>
        </header>
        {aiOpen && <AiAssistant data={data} isExample={isExample} onClose={() => setAiOpen(false)} onAddSources={(sources) => updateData((current) => ({ ...current, sources: [...current.sources, ...sources] }))} />}
        {isExample && <div className="example-banner"><strong>예시 데이터</strong><span>실제 조사·출처·검증 결과가 아닙니다. 프로젝트 데이터와 분리되어 저장되지 않습니다.</span></div>}
        {storageState === "error" && <div className="storage-alert" role="alert">자동 저장 실패: {storageError} — JSON 백업으로 데이터를 보존해 주세요.</div>}
        <div className={(["issues", "questions", "sources", "evidence"] as Module[]).includes(module) ? "content-grid" : "content-grid full-grid"}>
          <section className="workspace-content">
            {module === "home" && (
              <HomePage
                data={data}
                isExample={isExample}
                onOpenModule={chooseModule}
                onOpenRecord={openRecord}
                onStart={startFirstEntry}
                onLoadExamples={loadExamples}
              />
            )}
            {module !== "home" && <div className="stage-tabs" role="tablist" aria-label={`${stageOf(module).label} 세부 단계`}>
              {stageOf(module).modules.map((id) => {
                const count = moduleCount(id, data);
                return <button key={id} role="tab" aria-selected={module === id} className={module === id ? "stage-tab active" : "stage-tab"} onClick={() => chooseModule(id)}>
                  {count > 0 && <span className="stage-tab-check" aria-hidden="true">✓</span>}{MODULE_INFO[id].label}{count > 0 && <span className="stage-tab-count">{count}</span>}
                </button>;
              })}
            </div>}
            {module !== "home" && !(["program", "concept", "style"].includes(module) && !isExample) && <TaskGuide module={module} data={data} isExample={isExample} onStart={() => startFirstEntry(module)} />}
            {module !== "home" && <AiStagePanel key={module} module={module} data={data} updateData={updateData} isExample={isExample} />}
            {module === "issues" && (
              <IssuePage
                data={data}
                selectedId={selectedId}
                editingId={editingId}
                editorOpen={editorOpen}
                criteriaOpen={criteriaOpen}
                setCriteriaOpen={setCriteriaOpen}
                setSelectedId={setSelectedId}
                openEditor={openEditor}
                finishEditor={finishEditor}
                updateData={updateData}
                isExample={isExample}
              />
            )}
            {module === "questions" && (
              <QuestionPage
                data={data}
                selectedId={selectedId}
                editingId={editingId}
                editorOpen={editorOpen}
                setSelectedId={setSelectedId}
                openEditor={openEditor}
                finishEditor={finishEditor}
                updateData={updateData}
                isExample={isExample}
              />
            )}
            {module === "sources" && (
              <SourcePage
                data={data}
                selectedId={selectedId}
                editingId={editingId}
                editorOpen={editorOpen}
                setSelectedId={setSelectedId}
                openEditor={openEditor}
                finishEditor={finishEditor}
                updateData={updateData}
                isExample={isExample}
              />
            )}
            {module === "evidence" && (
              <EvidencePage
                data={data}
                selectedId={selectedId}
                setSelectedId={setSelectedId}
                updateData={updateData}
                isExample={isExample}
                navigateToSource={navigateToSource}
                navigateToQualResponse={navigateToQualResponse}
              />
            )}
            {module === "quantitative" && <QuantitativePage data={data} updateData={updateData} isExample={isExample} />}
            {module === "qualitative" && (
              <QualitativePage
                data={data}
                updateData={updateData}
                isExample={isExample}
                focusResponseId={selectedId}
                navigateToSource={navigateToSource}
              />
            )}
            {(["affinity", "causes", "insights", "spatial"] as const).includes(module as "affinity" | "causes" | "insights" | "spatial") && (
              <AnalysisPage
                data={data}
                updateData={updateData}
                section={module as "affinity" | "causes" | "insights" | "spatial"}
                isExample={isExample}
                navigateToSource={navigateToSource}
                navigateToQualResponse={navigateToQualResponse}
              />
            )}
            {module === "cases" && <CaseStudyPage data={data} updateData={updateData} isExample={isExample} navigateToSource={navigateToSource} />}
            {module === "arguments" && <ArgumentMapPage data={data} updateData={updateData} isExample={isExample} navigateToSource={navigateToSource} navigateToQualResponse={navigateToQualResponse} />}
            {module === "logic" && <LogicReviewPage data={data} updateData={updateData} isExample={isExample} />}
            {module === "counterarguments" && <CounterargumentPage data={data} updateData={updateData} isExample={isExample} />}
            {module === "final-research" && <FinalResearchPage data={data} updateData={updateData} isExample={isExample} />}
            {(module === "program" || module === "concept" || module === "style") && <SpacePage module={module} data={data} updateData={updateData} isExample={isExample} onGo={chooseModule} />}
            {module !== "home" && <StepNav module={module} onGo={chooseModule} />}
          </section>
          {(["issues", "questions", "sources", "evidence"] as Module[]).includes(module) && (
            <aside className="detail-panel">
              <DetailPanel data={data} module={module} selected={selected} navigateToSource={navigateToSource} navigateToQualResponse={navigateToQualResponse} />
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}

function PageHeading({ number, kicker, title, description, count }: { number: string; kicker: string; title: string; description: string; count: number }) {
  return (
    <div className="page-heading">
      <div className="heading-index">{number}</div>
      <div className="heading-main">
        <div className="eyebrow">{kicker}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-count"><strong>{String(count).padStart(2, "0")}</strong><span>개 기록</span></div>
    </div>
  );
}

function IssuePage({
  data,
  selectedId,
  editingId,
  editorOpen,
  criteriaOpen,
  setCriteriaOpen,
  setSelectedId,
  openEditor,
  finishEditor,
  updateData,
  isExample,
}: {
  data: WorkspaceData;
  selectedId: string;
  editingId: string | null;
  editorOpen: boolean;
  criteriaOpen: boolean;
  setCriteriaOpen: (value: boolean) => void;
  setSelectedId: (id: string) => void;
  openEditor: (id?: string) => void;
  finishEditor: (id?: string) => void;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
}) {
  const editing = data.candidates.find((candidate) => candidate.id === editingId);
  const [scoringId, setScoringId] = useState("");
  const [scoreError, setScoreError] = useState("");
  function save(candidate: ProblemCandidate) {
    updateData((current) => ({ ...current, candidates: upsert(current.candidates, candidate) }));
    finishEditor(candidate.id);
  }
  async function aiScore(candidate: ProblemCandidate) {
    setScoreError("");
    if (!aiAvailable()) {
      setScoreError("AI 점수를 쓰려면 먼저 위쪽 ✨ AI 도우미 → 설정에서 키를 넣어 주세요.");
      return;
    }
    setScoringId(candidate.id);
    try {
      const result = await scoreCandidate(candidate, data.criteria);
      updateData((current) => ({
        ...current,
        candidates: current.candidates.map((item) => {
          if (item.id !== candidate.id) return item;
          const scores = { ...item.scores };
          const rationales = { ...item.rationales };
          for (const [criterionId, value] of Object.entries(result)) {
            scores[criterionId] = value.score;
            if (value.reason) rationales[criterionId] = `[AI] ${value.reason}`;
          }
          return { ...item, scores, rationales, updatedAt: new Date().toISOString() };
        }),
      }));
      setSelectedId(candidate.id);
    } catch (error) {
      setScoreError(error instanceof Error ? error.message : "AI 점수 매기기에 실패했어요.");
    } finally {
      setScoringId("");
    }
  }
  return (
    <>
      <PageHeading number="01" kicker="사회문제 탐색" title="어떤 문제를 다룰 것인가" description="사회적 배경부터 공간 개입의 가능성까지, 후보를 근거와 함께 비교합니다." count={data.candidates.length} />
      <div className="toolbar">
        <div className="toolbar-note"><span className="tiny-square" />평가 기준은 프로젝트에 맞게 조정할 수 있습니다.</div>
        <div className="toolbar-actions">
          <button className="button quiet" onClick={() => setCriteriaOpen(!criteriaOpen)}>{criteriaOpen ? "기준 닫기" : "평가 기준 설정"}</button>
          {!isExample && <button className="button primary" onClick={() => openEditor()}>＋ 문제 후보 등록</button>}
          {isExample && <span className="readonly-note">예시 데이터는 읽기 전용</span>}
        </div>
      </div>
      {criteriaOpen && <CriteriaEditor data={data} updateData={updateData} isExample={isExample} />}
      {editorOpen && <CandidateEditor initial={editing} onSave={save} onCancel={() => finishEditor()} />}
      <div className="table-wrap matrix-wrap">
        <table className="data-table matrix-table">
          <thead>
            <tr>
              <th className="sticky-first issue-name-col">문제 후보</th>
              {data.criteria.map((criterion) => (
                <th key={criterion.id} className="score-header">
                  <span>{criterion.name}</span><small>가중치 {Math.round(criterion.weight * 100)}%</small>
                </th>
              ))}
              <th className="score-header">가중 점수<small>평가 완료율</small></th>
              {!isExample && <th className="actions-col">관리</th>}
            </tr>
          </thead>
          <tbody>
            {data.candidates.map((candidate) => {
              const result = evaluateCandidate(candidate, data.criteria);
              return (
                <tr key={candidate.id} className={selectedId === candidate.id ? "selected-row" : ""} onClick={() => setSelectedId(candidate.id)}>
                  <td className="sticky-first issue-name-col">
                    <button className="row-title" onClick={(event) => { event.stopPropagation(); setSelectedId(candidate.id); }}>{candidate.title}</button>
                    <small>{candidate.affectedUsers || "영향받는 사용자 미기록"}</small>
                  </td>
                  {data.criteria.map((criterion) => {
                    const score = candidate.scores[criterion.id];
                    return (
                      <td key={criterion.id} className="score-cell" title={candidate.rationales[criterion.id] || "평가 근거 미입력"}>
                        <span className={typeof score === "number" ? "score-value" : "missing-score"}>{typeof score === "number" ? `${score}/5` : "미입력"}</span>
                        {!isExample && <select aria-label={`${candidate.title} - ${criterion.name}`} value={score ?? ""} onClick={(event) => event.stopPropagation()} onChange={(event) => {
                          const value = event.target.value === "" ? null : Number(event.target.value);
                          updateData((current) => ({ ...current, candidates: current.candidates.map((item) => item.id === candidate.id ? { ...item, updatedAt: new Date().toISOString(), scores: { ...item.scores, [criterion.id]: value } } : item) }));
                        }}>
                          <option value="">—</option>
                          {[1, 2, 3, 4, 5].map((scoreValue) => <option key={scoreValue} value={scoreValue}>{scoreValue}</option>)}
                        </select>}
                      </td>
                    );
                  })}
                  <td className="weighted-cell">
                    <strong>{result.score === null ? "미입력" : result.score.toFixed(2)}</strong>
                    <small>{result.total ? `${result.completed}/${result.total} · ${result.completion}%` : "가중 기준 없음"}</small>
                  </td>
                  {!isExample && <td className="row-actions">
                    <button className="text-button ai-score-button" disabled={!!scoringId || !data.criteria.length} onClick={(event) => { event.stopPropagation(); void aiScore(candidate); }}>{scoringId === candidate.id ? "매기는 중…" : "✨ AI 점수"}</button>
                    <button className="text-button" onClick={(event) => { event.stopPropagation(); openEditor(candidate.id); }}>수정</button>
                    <button className="text-button danger-text" onClick={(event) => {
                      event.stopPropagation();
                      const topicQuestions = data.questions.filter((question) => question.topicIds.includes(candidate.id)).length;
                      if (confirmAction(`문제 후보를 삭제할까요? 연결된 질문 ${topicQuestions}개의 주제 연결이 해제됩니다.`)) {
                        updateData((current) => removeCandidate(current, candidate.id));
                        if (selectedId === candidate.id) setSelectedId("");
                      }
                    }}>삭제</button>
                  </td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        {scoreError && <p className="ai-error inline-ai-error" role="alert">{scoreError}</p>}
        {!data.candidates.length && <EmptyState title="아직 등록된 문제 후보가 없습니다." description="사회문제를 등록하고 평가 기준별 근거를 기록해 보세요." />}
      </div>
      {data.candidates.length > 0 && <p className="table-caption">점수 범위 1–5 · 양의 가중치를 가진 기준이 모두 입력되어야 가중 점수를 계산합니다. 각 점수에 마우스를 올리면 평가 근거를 확인할 수 있습니다.</p>}
      {selectedId && data.candidates.some((candidate) => candidate.id === selectedId) && !editorOpen && (
        <div className="inline-rationales">
          <div className="section-head"><div><h2>평가 근거</h2></div><span className="muted">후보 선택 후 기준별 근거를 기록</span></div>
          <div className="rationale-grid">
            {data.criteria.map((criterion) => {
              const candidate = data.candidates.find((item) => item.id === selectedId)!;
              return <label className="rationale-item" key={criterion.id}><span>{criterion.name}</span>{isExample ? <p>{candidate.rationales[criterion.id] || "미입력"}</p> : <textarea value={candidate.rationales[criterion.id] ?? ""} placeholder="점수 판단 이유를 입력" onChange={(event) => updateData((current) => ({ ...current, candidates: current.candidates.map((item) => item.id === selectedId ? { ...item, updatedAt: new Date().toISOString(), rationales: { ...item.rationales, [criterion.id]: event.target.value } } : item) }))} />}</label>;
            })}
          </div>
        </div>
      )}
    </>
  );
}

function CriteriaEditor({ data, updateData, isExample }: { data: WorkspaceData; updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void; isExample: boolean }) {
  function changeCriterion(id: string, patch: Partial<EvaluationCriterion>) {
    updateData((current) => ({ ...current, criteria: current.criteria.map((criterion) => criterion.id === id ? { ...criterion, ...patch, updatedAt: new Date().toISOString() } : criterion) }));
  }
  return (
    <section className="criteria-editor">
      <div className="section-head"><div><h2>평가 기준과 가중치</h2></div>{!isExample && <button className="text-button" onClick={() => updateData((current) => ({ ...current, criteria: [...current.criteria, createEntity({ name: "새 평가 기준", weight: 0 })] }))}>＋ 기준 추가</button>}</div>
      {data.criteria.map((criterion) => (
        <div className="criterion-row" key={criterion.id}>
          <input aria-label="평가 기준명" value={criterion.name} disabled={isExample} onChange={(event) => changeCriterion(criterion.id, { name: event.target.value })} />
          <label><span>가중치</span><input aria-label={`${criterion.name} 가중치`} type="number" min="0" max="100" step="1" value={Math.round(criterion.weight * 100)} disabled={isExample} onChange={(event) => changeCriterion(criterion.id, { weight: Math.min(100, Math.max(0, Number(event.target.value) || 0)) / 100 })} /><small>%</small></label>
          {!isExample && <button className="icon-button" aria-label={`${criterion.name} 기준 삭제`} onClick={() => {
            if (data.criteria.length === 1) return notify("평가 기준을 최소 하나 이상 유지해 주세요.");
            updateData((current) => ({
              ...current,
              criteria: current.criteria.filter((item) => item.id !== criterion.id),
              candidates: current.candidates.map((candidate) => {
                const updatedAt = new Date().toISOString();
                const { [criterion.id]: _score, ...scores } = candidate.scores;
                const { [criterion.id]: _rationale, ...rationales } = candidate.rationales;
                return { ...candidate, scores, rationales, updatedAt };
              }),
            }));
          }}>×</button>}
        </div>
      ))}
      <p className="muted">가중치 합계 {Math.round(data.criteria.reduce((sum, criterion) => sum + criterion.weight, 0) * 100)}% · 합계는 자동 정규화됩니다. 0% 기준은 완료율과 점수 계산에서 제외됩니다.</p>
    </section>
  );
}

function CandidateEditor({ initial, onSave, onCancel }: { initial?: ProblemCandidate; onSave: (candidate: ProblemCandidate) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(() => initial ?? createEntity({
    title: "", background: "", causes: "", affectedUsers: "", existingSolutions: "", limitations: "", spatialPotential: "", feasibility: "", scores: {}, rationales: {},
  }));
  function set<K extends keyof ProblemCandidate>(key: K, value: ProblemCandidate[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  return (
    <form className="editor-panel" onSubmit={(event: FormEvent) => { event.preventDefault(); onSave({ ...draft, updatedAt: new Date().toISOString() }); }}>
      <div className="section-head"><div><span className="eyebrow">사회문제 후보</span><h2>{initial ? "문제 후보 수정" : "어떤 문제를 다룰지 적어 볼까요?"}</h2></div><button type="button" className="icon-button" onClick={onCancel}>×</button></div>
      <div className="form-grid">
        <Field label="문제 후보명" value={draft.title} onChange={(value) => set("title", value)} required placeholder="예: 지역 내 청년 고립과 일상 공간" />
        <Field label="영향받는 사용자" value={draft.affectedUsers} onChange={(value) => set("affectedUsers", value)} placeholder="구체적인 사용자 집단" />
        <Area label="사회적 배경" value={draft.background} onChange={(value) => set("background", value)} />
        <MoreFields count={5}>
          <Area label="발생 원인" value={draft.causes} onChange={(value) => set("causes", value)} />
          <Area label="기존 해결 방식" value={draft.existingSolutions} onChange={(value) => set("existingSolutions", value)} />
          <Area label="기존 방식의 한계" value={draft.limitations} onChange={(value) => set("limitations", value)} />
          <Area label="공간적 개입 가능성" value={draft.spatialPotential} onChange={(value) => set("spatialPotential", value)} />
          <Area label="설계 실현 가능성" value={draft.feasibility} onChange={(value) => set("feasibility", value)} />
        </MoreFields>
      </div>
      <div className="form-actions"><button type="button" className="button quiet" onClick={onCancel}>취소</button><button className="button primary" type="submit">저장</button></div>
    </form>
  );
}

function QuestionPage({
  data,
  selectedId,
  editingId,
  editorOpen,
  setSelectedId,
  openEditor,
  finishEditor,
  updateData,
  isExample,
}: {
  data: WorkspaceData;
  selectedId: string;
  editingId: string | null;
  editorOpen: boolean;
  setSelectedId: (id: string) => void;
  openEditor: (id?: string) => void;
  finishEditor: (id?: string) => void;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
}) {
  const [filter, setFilter] = useState<"all" | ResearchStatus>("all");
  const [aiOpen, setAiOpen] = useState(false);
  const editing = data.questions.find((question) => question.id === editingId);
  function save(question: ResearchQuestion) {
    updateData((current) => ({ ...current, questions: upsert(current.questions, question) }));
    finishEditor(question.id);
  }
  const questions = data.questions.filter((question) => filter === "all" || question.status === filter);
  return (
    <>
      <PageHeading number="02" kicker="조사 질문 설계" title="무엇을 확인해야 하는가" description="검증 가능한 질문과 가설, 필요한 자료와 반증 가능성을 구체화합니다." count={data.questions.length} />
      <div className="toolbar">
        <div className="filter-tabs" role="group" aria-label="질문 상태 필터">
          {[["all", "전체"], ["unverified", "미검증"], ["more-research", "추가 조사"], ["in-progress", "조사 중"], ["organized", "정리 완료"]].map(([value, label]) => (
            <button className={filter === value ? "filter-tab active" : "filter-tab"} key={value} onClick={() => setFilter(value as "all" | ResearchStatus)}>{label}</button>
          ))}
        </div>
        {!isExample && <div className="toolbar-actions">
          <button className="button ai-open" onClick={() => setAiOpen(!aiOpen)}>✨ AI로 질문 뽑기</button>
          <button className="button primary" onClick={() => openEditor()}>＋ 조사 질문 등록</button>
        </div>}
      </div>
      {aiOpen && !isExample && <AiQuestions data={data} onClose={() => setAiOpen(false)} onAdd={(questions) => updateData((current) => ({ ...current, questions: [...current.questions, ...questions] }))} />}
      {editorOpen && <QuestionEditor initial={editing} candidates={data.candidates} onSave={save} onCancel={() => finishEditor()} />}
      <div className="table-wrap">
        <table className="data-table question-table">
          <thead><tr><th>핵심 질문</th><th>연결 주제</th><th>연결 근거</th><th>조사 상태</th><th>추가 조사</th>{!isExample && <th>관리</th>}</tr></thead>
          <tbody>
            {questions.map((question) => {
              const evidenceCount = data.evidence.filter((evidence) => evidence.questionIds.includes(question.id)).length;
              const topicTitles = data.candidates.filter((candidate) => question.topicIds.includes(candidate.id)).map((candidate) => candidate.title);
              return (
                <tr key={question.id} className={selectedId === question.id ? "selected-row" : ""} onClick={() => setSelectedId(question.id)}>
                  <td className="question-title-cell"><button className="row-title" onClick={(event) => { event.stopPropagation(); setSelectedId(question.id); }}>{question.title}</button><small>가설: {question.hypothesis || "미입력"}</small></td>
                  <td>{topicTitles.length ? topicTitles.map((title) => <span className="tag" key={title}>{title}</span>) : <span className="muted">미연결</span>}</td>
                  <td><span className="evidence-count">{evidenceCount}</span><small>개 근거</small></td>
                  <td><Status tone={question.status}>{STATUS_LABELS[question.status]}</Status></td>
                  <td>{question.additionalResearch ? <span className="warning-copy">필요 항목 있음</span> : <span className="muted">—</span>}</td>
                  {!isExample && <td className="row-actions"><button className="text-button" onClick={(event) => { event.stopPropagation(); openEditor(question.id); }}>수정</button><button className="text-button danger-text" onClick={(event) => {
                    event.stopPropagation();
                    if (confirmAction("질문을 삭제할까요? 자료와 근거에 연결된 질문 관계도 해제됩니다.")) {
                      updateData((current) => removeQuestion(current, question.id));
                      if (selectedId === question.id) setSelectedId("");
                    }
                  }}>삭제</button></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!questions.length && <EmptyState title={filter === "all" ? "등록된 조사 질문이 없습니다." : "이 상태의 질문이 없습니다."} description="핵심 질문과 가설을 만들고 필요한 자료 및 조사 방법을 기록하세요." />}
      </div>
      <div className="research-note"><span className="note-mark">i</span><p><strong>검증 상태는 사용자가 관리합니다.</strong> 근거 수만으로 질문의 사실 여부를 판단하거나 연구 결과를 자동 생성하지 않습니다.</p></div>
    </>
  );
}

function QuestionEditor({ initial, candidates, onSave, onCancel }: { initial?: ResearchQuestion; candidates: ProblemCandidate[]; onSave: (question: ResearchQuestion) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(() => initial ?? createEntity({
    title: "", topicIds: [], hypothesis: "", verify: "", requiredMaterials: "", methods: "", falsificationMaterials: "", status: "unverified" as const, additionalResearch: "",
  }));
  function set<K extends keyof ResearchQuestion>(key: K, value: ResearchQuestion[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  return (
    <form className="editor-panel" onSubmit={(event: FormEvent) => { event.preventDefault(); onSave({ ...draft, updatedAt: new Date().toISOString() }); }}>
      <div className="section-head"><div><span className="eyebrow">조사 질문</span><h2>{initial ? "조사 질문 수정" : "꼭 확인하고 싶은 질문을 적어 볼까요?"}</h2></div><button type="button" className="icon-button" onClick={onCancel}>×</button></div>
      <div className="form-grid">
        <Field label="핵심 질문" value={draft.title} onChange={(value) => set("title", value)} required placeholder="한 문장으로 조사할 질문을 작성" />
        <SelectField label="조사 진행 상태" value={draft.status} onChange={(value) => set("status", value as ResearchStatus)} options={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
        <CheckList label="연결할 문제 후보" options={candidates.map((candidate) => ({ id: candidate.id, label: candidate.title }))} selected={draft.topicIds} onChange={(value) => set("topicIds", value)} />
        <Area label="조사 가설" value={draft.hypothesis} onChange={(value) => set("hypothesis", value)} />
        <MoreFields count={5}>
          <Area label="검증하고자 하는 내용" value={draft.verify} onChange={(value) => set("verify", value)} />
          <Area label="필요한 자료" value={draft.requiredMaterials} onChange={(value) => set("requiredMaterials", value)} />
          <Area label="조사 방법" value={draft.methods} onChange={(value) => set("methods", value)} />
          <Area label="가설을 반박할 가능성이 있는 자료" value={draft.falsificationMaterials} onChange={(value) => set("falsificationMaterials", value)} />
          <Area label="추가 조사 필요 사항" value={draft.additionalResearch} onChange={(value) => set("additionalResearch", value)} />
        </MoreFields>
      </div>
      <div className="form-actions"><button type="button" className="button quiet" onClick={onCancel}>취소</button><button className="button primary" type="submit">저장</button></div>
    </form>
  );
}

function SourcePage({
  data,
  selectedId,
  editingId,
  editorOpen,
  setSelectedId,
  openEditor,
  finishEditor,
  updateData,
  isExample,
}: {
  data: WorkspaceData;
  selectedId: string;
  editingId: string | null;
  editorOpen: boolean;
  setSelectedId: (id: string) => void;
  openEditor: (id?: string) => void;
  finishEditor: (id?: string) => void;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
}) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [verificationFilter, setVerificationFilter] = useState("all");
  const editing = data.sources.find((source) => source.id === editingId);
  const [fillOpen, setFillOpen] = useState(false);
  const [reviewingId, setReviewingId] = useState("");
  const [reviewError, setReviewError] = useState("");
  async function aiReview(source: Source) {
    setReviewError("");
    if (!aiAvailable()) {
      setReviewError("AI 검토를 쓰려면 먼저 위쪽 ✨ AI 도우미 → 설정에서 키를 넣어 주세요.");
      return;
    }
    setReviewingId(source.id);
    try {
      const questions = data.questions.map((question) => question.title);
      const text = sourceReviewText(await reviewSource(source, questions));
      updateData((current) => ({
        ...current,
        sources: current.sources.map((item) => {
          if (item.id !== source.id) return item;
          const own = item.limitations.split(/\n?\[AI 검토\][\s\S]*$/)[0].trim();
          return { ...item, limitations: own ? `${own}\n${text}` : text, updatedAt: new Date().toISOString() };
        }),
      }));
      setSelectedId(source.id);
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "AI 검토에 실패했어요.");
    } finally {
      setReviewingId("");
    }
  }
  function save(source: Source) {
    updateData((current) => ({ ...current, sources: upsert(current.sources, source) }));
    finishEditor(source.id);
  }
  const filtered = data.sources.filter((source) => {
    const haystack = `${source.title} ${source.author} ${source.publisher} ${source.summary} ${source.subject} ${source.region}`.toLocaleLowerCase();
    return (
      (!search || haystack.includes(search.toLocaleLowerCase())) &&
      (typeFilter === "all" || source.type === typeFilter) &&
      (verificationFilter === "all" || source.verification === verificationFilter)
    );
  });
  return (
    <>
      <PageHeading number="03" kicker="자료 수집 및 출처" title="무엇을 근거로 삼는가" description="자료의 출처와 조사 방법, 검증 상태와 한계를 함께 기록합니다." count={data.sources.length} />
      <div className="source-tools">
        <label className="search-box"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="제목, 저자, 발행기관, 요약 검색" /></label>
        <select aria-label="자료 유형 필터" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="all">모든 유형</option>{SOURCE_TYPES.map((type) => <option key={type}>{type}</option>)}</select>
        <select aria-label="검증 상태 필터" value={verificationFilter} onChange={(event) => setVerificationFilter(event.target.value)}><option value="all">모든 검증 상태</option>{Object.entries(VERIFICATION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        {!isExample && <button className="button ai-open" onClick={() => setFillOpen(!fillOpen)}>✨ AI로 자료 등록</button>}
        {!isExample && <button className="button primary" onClick={() => openEditor()}>＋ 자료 등록</button>}
      </div>
      {fillOpen && !isExample && <AiSourceFill data={data} onClose={() => setFillOpen(false)} onSave={(source) => { updateData((current) => ({ ...current, sources: [...current.sources, source] })); setSelectedId(source.id); }} />}
      {editorOpen && <SourceEditor initial={editing} questions={data.questions} onSave={save} onCancel={() => finishEditor()} />}
      <div className="table-wrap">
        <table className="data-table source-table">
          <thead><tr><th>자료 제목</th><th>유형</th><th>저자 / 기관</th><th>발행일</th><th>연결 질문</th><th>근거</th><th>검토</th>{!isExample && <th>관리</th>}</tr></thead>
          <tbody>
            {filtered.map((source) => {
              const evidenceCount = data.evidence.filter((evidence) => evidence.sourceId === source.id).length;
              return <tr key={source.id} className={selectedId === source.id ? "selected-row" : ""} onClick={() => setSelectedId(source.id)}>
                <td className="source-title-cell"><button className="row-title" onClick={(event) => { event.stopPropagation(); setSelectedId(source.id); }}>{source.title}</button><small>{source.region || "지역 미기록"} · {source.subject || "조사 대상 미기록"}</small></td>
                <td><span className="type-tag">{source.type}</span></td>
                <td>{source.author || source.publisher || <span className="muted">미기록</span>}<small>{source.author && source.publisher ? source.publisher : ""}</small></td>
                <td>{source.publishedAt || <span className="muted">미기록</span>}</td>
                <td>{source.questionIds.length}</td>
                <td>{evidenceCount}</td>
                <td><Status tone={source.verification}>{VERIFICATION_LABELS[source.verification]}</Status></td>
                {!isExample && <td className="row-actions"><button className="text-button ai-score-button" disabled={!!reviewingId} onClick={(event) => { event.stopPropagation(); void aiReview(source); }}>{reviewingId === source.id ? "검토 중…" : "✨ AI 검토"}</button><button className="text-button" onClick={(event) => { event.stopPropagation(); openEditor(source.id); }}>수정</button><button className="text-button danger-text" onClick={(event) => {
                  event.stopPropagation();
                  if (confirmAction(`자료를 삭제할까요?\n하위 근거 ${evidenceCount}개와 연결된 주장·분석 보드의 근거 참조가 함께 삭제됩니다.`)) {
                    updateData((current) => removeSource(current, source.id));
                    if (selectedId === source.id) setSelectedId("");
                  }
                }}>삭제</button></td>}
              </tr>;
            })}
          </tbody>
        </table>
        {reviewError && <p className="ai-error inline-ai-error" role="alert">{reviewError}</p>}
        {!filtered.length && <EmptyState title={data.sources.length ? "검색 조건에 맞는 자료가 없습니다." : "등록된 자료가 없습니다."} description="논문, 기사, 통계, 보고서, 인터뷰, 설문, 현장 조사, 공간 사례를 등록할 수 있습니다." />}
      </div>
      <p className="table-caption">자료 검증 상태는 사용자가 원문을 확인한 뒤 직접 표시합니다. 시스템은 출처의 진위를 자동 확인하지 않습니다.</p>
    </>
  );
}

function SourceEditor({ initial, questions, onSave, onCancel }: { initial?: Source; questions: ResearchQuestion[]; onSave: (source: Source) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(() => initial ?? createEntity({
    title: "", type: "논문" as const, author: "", publisher: "", publishedAt: "", url: "", doi: "", subject: "", region: "", studyPeriod: "", sampleSize: "", method: "", summary: "", verification: "unchecked" as const, limitations: "", questionIds: [],
  }));
  function set<K extends keyof Source>(key: K, value: Source[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  return (
    <form className="editor-panel" onSubmit={(event: FormEvent) => { event.preventDefault(); onSave({ ...draft, updatedAt: new Date().toISOString() }); }}>
      <div className="section-head"><div><span className="eyebrow">자료</span><h2>{initial ? "자료 정보 수정" : "어떤 자료를 읽었나요?"}</h2></div><button type="button" className="icon-button" onClick={onCancel}>×</button></div>
      <div className="form-grid">
        <Field label="자료 제목" value={draft.title} onChange={(value) => set("title", value)} required />
        <SelectField label="자료 유형" value={draft.type} onChange={(value) => set("type", value as SourceType)} options={SOURCE_TYPES.map((type) => ({ value: type, label: type }))} />
        <Field label="저자" value={draft.author} onChange={(value) => set("author", value)} />
        <Field label="발행기관" value={draft.publisher} onChange={(value) => set("publisher", value)} />
        <Field label="발행일" value={draft.publishedAt} onChange={(value) => set("publishedAt", value)} placeholder="YYYY-MM-DD 또는 연도" />
        <Field label="원문 URL" value={draft.url} onChange={(value) => set("url", value)} placeholder="https://" type="url" />
        <SelectField label="검증 상태" value={draft.verification} onChange={(value) => set("verification", value as VerificationStatus)} options={Object.entries(VERIFICATION_LABELS).map(([value, label]) => ({ value, label }))} />
        <Area label="핵심 내용" value={draft.summary} onChange={(value) => set("summary", value)} />
        <CheckList label="관련 연구 질문" options={questions.map((question) => ({ id: question.id, label: question.title }))} selected={draft.questionIds} onChange={(value) => set("questionIds", value)} />
        <MoreFields count={7}>
          <Field label="DOI" value={draft.doi} onChange={(value) => set("doi", value)} />
          <Field label="조사 대상" value={draft.subject} onChange={(value) => set("subject", value)} />
          <Field label="조사 지역" value={draft.region} onChange={(value) => set("region", value)} />
          <Field label="조사 기간" value={draft.studyPeriod} onChange={(value) => set("studyPeriod", value)} />
          <Field label="표본 규모" value={draft.sampleSize} onChange={(value) => set("sampleSize", value)} />
          <Field label="연구 방법" value={draft.method} onChange={(value) => set("method", value)} />
          <Area label="자료의 한계" value={draft.limitations} onChange={(value) => set("limitations", value)} />
        </MoreFields>
      </div>
      <div className="form-actions"><button type="button" className="button quiet" onClick={onCancel}>취소</button><button className="button primary" type="submit">저장</button></div>
    </form>
  );
}

function EvidencePage({
  data,
  selectedId,
  setSelectedId,
  updateData,
  isExample,
  navigateToSource,
  navigateToQualResponse,
}: {
  data: WorkspaceData;
  selectedId: string;
  setSelectedId: (id: string) => void;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
  navigateToSource: (sourceId: string) => void;
  navigateToQualResponse: (responseId: string) => void;
}) {
  const [evidenceEditor, setEvidenceEditor] = useState(false);
  const [aiEvidenceOpen, setAiEvidenceOpen] = useState(false);
  const [claimEditor, setClaimEditor] = useState(false);
  const [linkEditor, setLinkEditor] = useState(false);
  const [editingEvidenceId, setEditingEvidenceId] = useState<string | null>(null);
  const [editingClaimId, setEditingClaimId] = useState<string | null>(null);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const evidenceDraft = data.evidence.find((item) => item.id === editingEvidenceId);
  const claimDraft = data.claims.find((item) => item.id === editingClaimId);
  const linkDraft = data.claimEvidenceLinks.find((item) => item.id === editingLinkId);

  function saveEvidence(evidence: Evidence) {
    updateData((current) => ({ ...current, evidence: upsert(current.evidence, evidence) }));
    setEvidenceEditor(false);
    setEditingEvidenceId(null);
    setSelectedId(evidence.id);
  }
  const [claimReviews, setClaimReviews] = useState<Record<string, ClaimReview>>({});
  const [claimBusy, setClaimBusy] = useState("");
  const [claimError, setClaimError] = useState("");
  async function aiClaim(claim: Claim) {
    setClaimError("");
    if (!aiAvailable()) {
      setClaimError("AI 비판을 쓰려면 먼저 위쪽 ✨ AI 도우미 → 설정에서 키를 넣어 주세요.");
      return;
    }
    setClaimBusy(claim.id);
    try {
      const links = data.claimEvidenceLinks.filter((link) => link.claimId === claim.id).map((link) => {
        const evidence = data.evidence.find((item) => item.id === link.evidenceId);
        const source = evidence ? data.sources.find((item) => item.id === evidence.sourceId) : undefined;
        return { relation: RELATION_LABELS[link.relation], excerpt: evidence?.excerpt ?? "", source: source?.title ?? "출처 없음", rationale: link.rationale };
      });
      const review = await reviewClaim({ text: claim.text, type: CLAIM_LABELS[claim.type] }, links);
      setClaimReviews((current) => ({ ...current, [claim.id]: review }));
    } catch (error) {
      setClaimError(error instanceof Error ? error.message : "AI 비판에 실패했어요.");
    } finally {
      setClaimBusy("");
    }
  }
  function saveClaim(claim: Claim) {
    updateData((current) => ({ ...current, claims: upsert(current.claims, claim) }));
    setClaimEditor(false);
    setEditingClaimId(null);
    setSelectedId(claim.id);
  }
  function saveLink(link: ClaimEvidenceLink) {
    updateData((current) => ({ ...current, claimEvidenceLinks: upsert(current.claimEvidenceLinks, link) }));
    setLinkEditor(false);
    setEditingLinkId(null);
  }
  function openEvidenceEditor(id?: string) {
    setEditingEvidenceId(id ?? null);
    setEvidenceEditor(true);
  }
  function openClaimEditor(id?: string) {
    setEditingClaimId(id ?? null);
    setClaimEditor(true);
  }
  function openLinkEditor(id?: string) {
    setEditingLinkId(id ?? null);
    setLinkEditor(true);
  }

  return (
    <>
      <PageHeading number="04" kicker="근거 및 주장 분석" title="자료에서 주장까지 추적하기" description="원문 근거를 추출하고 질문·주장과의 관계 및 판단 이유를 연결합니다." count={data.evidence.length} />
      <div className="evidence-summary">
        <div><span>추출 근거</span><strong>{data.evidence.length}</strong></div>
        <div><span>주장</span><strong>{data.claims.length}</strong></div>
        <div><span>근거가 연결되지 않은 주장</span><strong>{data.claims.filter((claim) => !data.claimEvidenceLinks.some((link) => link.claimId === claim.id)).length}</strong></div>
        <div className="summary-note">검토되지 않은 내용은 사실로 표시하지 않습니다.</div>
      </div>
      {!isExample && <div className="ai-entry-row"><button className="button ai-open" onClick={() => setAiEvidenceOpen(!aiEvidenceOpen)}>✨ AI로 근거 뽑기</button></div>}
      {aiEvidenceOpen && !isExample && <AiEvidence data={data} onClose={() => setAiEvidenceOpen(false)} onAdd={(items) => updateData((current) => ({ ...current, evidence: [...current.evidence, ...items] }))} />}
      {evidenceEditor && <EvidenceEditor key={editingEvidenceId ?? "new-evidence"} initial={evidenceDraft} sources={data.sources} questions={data.questions} onSave={saveEvidence} onCancel={() => { setEvidenceEditor(false); setEditingEvidenceId(null); }} />}
      {claimEditor && <ClaimEditor key={editingClaimId ?? "new-claim"} initial={claimDraft} onSave={saveClaim} onCancel={() => { setClaimEditor(false); setEditingClaimId(null); }} />}
      {linkEditor && <LinkEditor key={editingLinkId ?? "new-link"} initial={linkDraft} evidence={data.evidence} claims={data.claims} onSave={(link) => {
        const duplicate = data.claimEvidenceLinks.find((item) => item.evidenceId === link.evidenceId && item.claimId === link.claimId && item.id !== link.id);
        if (duplicate) {
          notify("이 근거와 주장 관계가 이미 있습니다. 기존 관계를 수정해 주세요.");
          return;
        }
        saveLink(link);
      }} onCancel={() => { setLinkEditor(false); setEditingLinkId(null); }} />}
      <div className="records-layout">
        <section className="record-section">
          <div className="section-head"><div><span className="eyebrow">자료에서 뽑은 근거</span><h2>추출 근거 <span className="count-chip">{data.evidence.length}</span></h2></div>{!isExample && <button disabled={!data.sources.length} className="button small-button" onClick={() => openEvidenceEditor()}>＋ 근거 추출</button>}</div>
          {!data.sources.length && <p className="inline-hint">근거를 추출하려면 먼저 자료 라이브러리에 원본 자료를 등록해 주세요.</p>}
          <div className="record-list">
            {data.evidence.map((evidence) => {
              const source = data.sources.find((item) => item.id === evidence.sourceId);
              const links = data.claimEvidenceLinks.filter((link) => link.evidenceId === evidence.id);
              return <article key={evidence.id} className={`record-item ${selectedId === evidence.id ? "selected" : ""}`} onClick={() => setSelectedId(evidence.id)}>
                <div className="record-topline"><span className="type-tag">근거</span><span className="record-meta">{evidence.page ? `p. ${evidence.page}` : "페이지 미기록"}{evidence.value ? ` · ${evidence.value} ${evidence.unit}` : ""}</span></div>
                <p className="excerpt">{evidence.excerpt || "원문 발췌 미입력"}</p>
                <div className="record-source">
                  <span>{source?.title ?? "원본 자료 없음"}</span>
                  {source && <button className="text-button" onClick={(event) => { event.stopPropagation(); navigateToSource(source.id); }}>자료 상세 ↗</button>}
                  {evidence.qualitativeResponseId && <button className="text-button" onClick={(event) => { event.stopPropagation(); navigateToQualResponse(evidence.qualitativeResponseId!); }}>원본 응답 ↗</button>}
                </div>
                <div className="record-tags">{evidence.questionIds.map((id) => {
                  const question = data.questions.find((item) => item.id === id);
                  return question ? <span className="tag" key={id}>{question.title}</span> : null;
                })}{links.map((link) => <span className="relation-chip" key={link.id}>{RELATION_LABELS[link.relation]}</span>)}</div>
                {!isExample && <div className="record-actions"><button className="text-button" onClick={(event) => { event.stopPropagation(); openEvidenceEditor(evidence.id); }}>수정</button><button className="text-button danger-text" onClick={(event) => {
                  event.stopPropagation();
                  if (confirmAction("이 근거와 연결된 주장 관계를 함께 삭제할까요?")) {
                    updateData((current) => removeEvidence(current, evidence.id));
                    if (selectedId === evidence.id) setSelectedId("");
                  }
                }}>삭제</button></div>}
              </article>;
            })}
            {!data.evidence.length && <div className="small-empty">원본 자료에서 근거를 추출해 보세요.</div>}
          </div>
        </section>
        <section className="record-section">
          <div className="section-head"><div><span className="eyebrow">근거로 주장 받치기</span><h2>주장과 관계 <span className="count-chip">{data.claims.length}</span></h2></div><div className="section-actions">{!isExample && <><button className="button small-button" onClick={() => openClaimEditor()}>＋ 주장</button><button disabled={!data.evidence.length || !data.claims.length} className="button small-button" onClick={() => openLinkEditor()}>↔ 연결</button></>}</div></div>
          <div className="record-list">
            {data.claims.map((claim) => {
              const links = data.claimEvidenceLinks.filter((link) => link.claimId === claim.id);
              return <article key={claim.id} className={`record-item claim-item ${selectedId === claim.id ? "selected" : ""}`} onClick={() => setSelectedId(claim.id)}>
                <div className="record-topline"><span className={`claim-kind ${claim.type}`}>{CLAIM_LABELS[claim.type]}</span>{links.length ? <span className="record-meta">{links.length}개 연결</span> : <Status tone="unverified">근거 미연결</Status>}</div>
                <p className="claim-text">{claim.text}</p>
                {links.map((link) => {
                  const evidence = data.evidence.find((item) => item.id === link.evidenceId);
                  const source = evidence ? data.sources.find((item) => item.id === evidence.sourceId) : undefined;
                  return <div className="link-card" key={link.id}>
                    <div><span className={`relation-chip ${link.relation}`}>{RELATION_LABELS[link.relation]}</span><span className="link-excerpt">{evidence?.excerpt || "삭제된 근거"}</span></div>
                    <small>{source?.title ?? "원본 자료 없음"}{link.rationale ? ` · ${link.rationale}` : ""}</small>
                    {!isExample && <button className="text-button" onClick={(event) => { event.stopPropagation(); openLinkEditor(link.id); }}>관계 수정</button>}
                  </div>;
                })}
                {claimReviews[claim.id] && <div className="ai-claim-review">
                  <strong>✨ AI 비판 · {claimReviews[claim.id].verdict}</strong>
                  {claimReviews[claim.id].problems.length > 0 && <ul>{claimReviews[claim.id].problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>}
                  {claimReviews[claim.id].missing && <p><b>더 필요한 근거</b> {claimReviews[claim.id].missing}</p>}
                  {claimReviews[claim.id].better && <p><b>고친 주장 예시</b> {claimReviews[claim.id].better}</p>}
                </div>}
                {!isExample && <div className="record-actions"><button className="text-button ai-score-button" disabled={!!claimBusy} onClick={(event) => { event.stopPropagation(); void aiClaim(claim); }}>{claimBusy === claim.id ? "따지는 중…" : "✨ AI 비판"}</button><button className="text-button" onClick={(event) => { event.stopPropagation(); openClaimEditor(claim.id); }}>주장 수정</button><button className="text-button danger-text" onClick={(event) => {
                  event.stopPropagation();
                  if (confirmAction("주장과 연결 관계를 삭제할까요?")) {
                    updateData((current) => ({ ...current, claims: current.claims.filter((item) => item.id !== claim.id), claimEvidenceLinks: current.claimEvidenceLinks.filter((link) => link.claimId !== claim.id) }));
                    if (selectedId === claim.id) setSelectedId("");
                  }
                }}>삭제</button></div>}
              </article>;
            })}
            {claimError && <p className="ai-error" role="alert">{claimError}</p>}
            {!data.claims.length && <div className="small-empty">조사에서 도출한 주장이나 설계 제안을 기록해 보세요.</div>}
          </div>
        </section>
      </div>
      <div className="research-note"><span className="note-mark">i</span><p><strong>근거 연결은 연구자의 판단 기록입니다.</strong> 지지·반박 관계를 선택하고 판단 이유를 남겨 주세요. 시스템은 인용 내용이나 분석 결과를 만들어내지 않습니다.</p></div>
    </>
  );
}

function EvidenceEditor({ initial, sources, questions, onSave, onCancel }: { initial?: Evidence; sources: Source[]; questions: ResearchQuestion[]; onSave: (evidence: Evidence) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(() => initial ?? createEntity({ sourceId: sources[0]?.id ?? "", excerpt: "", page: "", value: "", unit: "", questionIds: [], qualitativeResponseId: null }));
  function set<K extends keyof Evidence>(key: K, value: Evidence[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  return (
    <form className="editor-panel compact-editor" onSubmit={(event: FormEvent) => { event.preventDefault(); onSave({ ...draft, updatedAt: new Date().toISOString() }); }}>
      <div className="section-head"><div><span className="eyebrow">자료 → 근거</span><h2>{initial ? "근거 수정" : "원본 자료에서 근거 추출"}</h2></div><button type="button" className="icon-button" onClick={onCancel}>×</button></div>
      <div className="form-grid">
        <SelectField label="원본 자료" value={draft.sourceId} onChange={(value) => set("sourceId", value)} options={sources.map((source) => ({ value: source.id, label: source.title }))} />
        <Field label="페이지 / 위치" value={draft.page} onChange={(value) => set("page", value)} placeholder="예: p. 24, 표 3" />
        <Field label="수치" value={draft.value} onChange={(value) => set("value", value)} placeholder="원문에 기재된 값" />
        <Field label="단위" value={draft.unit} onChange={(value) => set("unit", value)} placeholder="예: 명, %, ㎡" />
        <Area label="원문 발췌" value={draft.excerpt} onChange={(value) => set("excerpt", value)} required rows={4} />
        <CheckList label="연결할 조사 질문" options={questions.map((question) => ({ id: question.id, label: question.title }))} selected={draft.questionIds} onChange={(value) => set("questionIds", value)} />
      </div>
      <div className="form-actions"><button type="button" className="button quiet" onClick={onCancel}>취소</button><button className="button primary" type="submit">저장</button></div>
    </form>
  );
}

function ClaimEditor({ initial, onSave, onCancel }: { initial?: Claim; onSave: (claim: Claim) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(() => initial ?? createEntity({ text: "", type: "fact" as const }));
  return (
    <form className="editor-panel compact-editor" onSubmit={(event: FormEvent) => { event.preventDefault(); onSave({ ...draft, updatedAt: new Date().toISOString() }); }}>
      <div className="section-head"><div><h2>{initial ? "주장 수정" : "주장 기록"}</h2></div><button type="button" className="icon-button" onClick={onCancel}>×</button></div>
      <div className="form-grid">
        <SelectField label="주장 구분" value={draft.type} onChange={(value) => setDraft((current) => ({ ...current, type: value as ClaimType }))} options={Object.entries(CLAIM_LABELS).map(([value, label]) => ({ value, label }))} />
        <Area label="주장 내용" value={draft.text} onChange={(value) => setDraft((current) => ({ ...current, text: value }))} required rows={3} />
      </div>
      <div className="form-actions"><button type="button" className="button quiet" onClick={onCancel}>취소</button><button className="button primary" type="submit">저장</button></div>
    </form>
  );
}

function LinkEditor({ initial, evidence, claims, onSave, onCancel }: { initial?: ClaimEvidenceLink; evidence: Evidence[]; claims: Claim[]; onSave: (link: ClaimEvidenceLink) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(() => initial ?? createEntity({ evidenceId: evidence[0]?.id ?? "", claimId: claims[0]?.id ?? "", relation: "support" as const, rationale: "" }));
  return (
    <form className="editor-panel compact-editor" onSubmit={(event: FormEvent) => { event.preventDefault(); onSave({ ...draft, updatedAt: new Date().toISOString() }); }}>
      <div className="section-head"><div><span className="eyebrow">근거 연결</span><h2>{initial ? "근거–주장 관계 수정" : "근거와 주장 연결"}</h2></div><button type="button" className="icon-button" onClick={onCancel}>×</button></div>
      <div className="form-grid">
        <SelectField label="근거" value={draft.evidenceId} onChange={(value) => setDraft((current) => ({ ...current, evidenceId: value }))} options={evidence.map((item) => ({ value: item.id, label: item.excerpt.slice(0, 80) || "발췌 미입력" }))} />
        <SelectField label="주장" value={draft.claimId} onChange={(value) => setDraft((current) => ({ ...current, claimId: value }))} options={claims.map((item) => ({ value: item.id, label: item.text.slice(0, 80) || "내용 미입력" }))} />
        <SelectField label="관계" value={draft.relation} onChange={(value) => setDraft((current) => ({ ...current, relation: value as EvidenceRelation }))} options={Object.entries(RELATION_LABELS).map(([value, label]) => ({ value, label }))} />
        <Area label="관계 판단 이유" value={draft.rationale} onChange={(value) => setDraft((current) => ({ ...current, rationale: value }))} placeholder="왜 이 근거가 이 주장과 해당 관계인지 기록" required />
      </div>
      <div className="form-actions"><button type="button" className="button quiet" onClick={onCancel}>취소</button><button className="button primary" type="submit">연결 저장</button></div>
    </form>
  );
}

function DetailPanel({
  data,
  module,
  selected,
  navigateToSource,
  navigateToQualResponse,
}: {
  data: WorkspaceData;
  module: Module;
  selected: ProblemCandidate | ResearchQuestion | Source | Evidence | Claim | undefined;
  navigateToSource: (id: string) => void;
  navigateToQualResponse: (id: string) => void;
}) {
  if (!selected) {
    return <div className="detail-empty"><span className="eyebrow">자세히 보기</span><h2>목록에서 하나를 눌러 보세요</h2><p>선택한 항목의 내용과 연결된 자료를 여기에서 한눈에 볼 수 있어요.</p><div className="detail-rule" /><GlossaryList /></div>;
  }
  const date = new Date(selected.updatedAt).toLocaleDateString("ko-KR");
  const blocks: { label: string; value: string }[] = [];
  let title = "";
  let kind = "";
  let sourceId = "";
  if (module === "issues" && "background" in selected) {
    title = selected.title; kind = "사회문제";
    blocks.push(
      { label: "영향받는 사용자", value: selected.affectedUsers },
      { label: "사회적 배경", value: selected.background },
      { label: "발생 원인", value: selected.causes },
      { label: "기존 해결 방식과 한계", value: [selected.existingSolutions, selected.limitations].filter(Boolean).join("\n\n") },
      { label: "공간 개입 가능성", value: selected.spatialPotential },
      { label: "실현 가능성", value: selected.feasibility },
    );
  } else if (module === "questions" && "hypothesis" in selected) {
    title = selected.title; kind = "조사 질문";
    blocks.push(
      { label: "상태", value: STATUS_LABELS[selected.status] },
      { label: "연결 주제", value: data.candidates.filter((candidate) => selected.topicIds.includes(candidate.id)).map((candidate) => candidate.title).join("\n") },
      { label: "조사 가설", value: selected.hypothesis },
      { label: "검증하고자 하는 내용", value: selected.verify },
      { label: "필요 자료 / 방법", value: [selected.requiredMaterials, selected.methods].filter(Boolean).join("\n\n") },
      { label: "반증 가능 자료", value: selected.falsificationMaterials },
      { label: "추가 조사", value: selected.additionalResearch },
      { label: "연결 근거 수", value: String(data.evidence.filter((evidence) => evidence.questionIds.includes(selected.id)).length) },
    );
  } else if (module === "sources" && "verification" in selected) {
    title = selected.title; kind = `자료 · ${selected.type}`;
    blocks.push(
      { label: "저자 / 발행기관", value: [selected.author, selected.publisher].filter(Boolean).join(" · ") },
      { label: "발행일", value: selected.publishedAt },
      { label: "조사 대상 / 지역", value: [selected.subject, selected.region].filter(Boolean).join(" · ") },
      { label: "조사 기간 / 표본 규모", value: [selected.studyPeriod, selected.sampleSize].filter(Boolean).join(" · ") },
      { label: "연구 방법", value: selected.method },
      { label: "핵심 내용", value: selected.summary },
      { label: "검증 상태", value: VERIFICATION_LABELS[selected.verification] },
      { label: "자료의 한계", value: selected.limitations },
      { label: "DOI", value: selected.doi },
      { label: "연결 근거 수", value: String(data.evidence.filter((evidence) => evidence.sourceId === selected.id).length) },
    );
  } else if (module === "evidence" && "sourceId" in selected) {
    const evidence = selected as Evidence;
    const source = data.sources.find((item) => item.id === evidence.sourceId);
    title = evidence.excerpt || "원문 발췌"; kind = "근거"; sourceId = evidence.sourceId;
    blocks.push(
      { label: "원문 발췌", value: evidence.excerpt },
      { label: "페이지 / 위치", value: evidence.page },
      { label: "수치", value: [evidence.value, evidence.unit].filter(Boolean).join(" ") },
      { label: "원본 자료", value: source?.title ?? "원본 자료 없음" },
      { label: "연결 질문", value: data.questions.filter((question) => evidence.questionIds.includes(question.id)).map((question) => question.title).join("\n") },
      { label: "연결 주장 수", value: String(data.claimEvidenceLinks.filter((link) => link.evidenceId === evidence.id).length) },
    );
  } else if (module === "evidence" && "type" in selected) {
    const claim = selected as Claim;
    title = claim.text; kind = CLAIM_LABELS[claim.type];
    const links = data.claimEvidenceLinks.filter((link) => link.claimId === claim.id);
    blocks.push({ label: "연결 근거", value: links.map((link) => `${RELATION_LABELS[link.relation]} · ${data.evidence.find((item) => item.id === link.evidenceId)?.excerpt ?? "근거 없음"}${link.rationale ? `\n판단 이유: ${link.rationale}` : ""}`).join("\n\n") || "연결된 근거 없음" });
  }
  const sourceUrl = module === "sources" && "url" in selected ? safeExternalUrl(selected.url) : null;
  return (
    <div className="detail-content">
      <span className="eyebrow">{kind}</span>
      <h2>{title}</h2>
      <div className="detail-dates"><span>수정 {date}</span><span>생성 {new Date(selected.createdAt).toLocaleDateString("ko-KR")}</span></div>
      {blocks.map((block) => <div className="detail-block" key={block.label}><span>{block.label}</span><p>{block.value || <em>기록 없음</em>}</p></div>)}
      {sourceUrl && <a className="source-link" href={sourceUrl} target="_blank" rel="noreferrer">원문 자료 열기 ↗</a>}
      {module === "sources" && "doi" in selected && selected.doi && <a className="source-link secondary-link" href={`https://doi.org/${encodeURIComponent(selected.doi.replace(/^https?:\/\/doi\.org\//, ""))}`} target="_blank" rel="noreferrer">DOI 확인 ↗</a>}
      {sourceId && <button className="source-link source-button" onClick={() => navigateToSource(sourceId)}>원본 자료 상세로 이동 ↗</button>}
      {module === "evidence" && "qualitativeResponseId" in selected && selected.qualitativeResponseId && <button className="source-link source-button" onClick={() => navigateToQualResponse(selected.qualitativeResponseId!)}>원본 인터뷰 응답으로 이동 ↗</button>}
      <div className="detail-rule" />
      <p className="detail-footnote">자동 검증되지 않은 정보입니다. 원문과 연구 맥락을 직접 확인하세요.</p>
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="empty-state"><div className="empty-line" /><strong>{title}</strong><p>{description}</p></div>;
}

export default App;
