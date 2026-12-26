import { useEffect, useMemo, useRef, useState } from "react";
import { evaluateCandidate } from "./domain";
import {
  GLOSSARY,
  MODULE_INFO,
  STAGES,
  isWorkspaceEmpty,
  moduleCount,
  neighbors,
  nextTask,
  recentRecords,
  searchRecords,
  stageOf,
  stageProgress,
  type Module,
  type SearchHit,
  type WorkModule,
} from "./navigation";
import type { WorkspaceData } from "./types";

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
}

/** 확인이 필요한 항목: 프로그램이 데이터 연결 상태만으로 판단할 수 있는 것만 모은다. */
export function checklist(data: WorkspaceData): { id: string; module: WorkModule; message: string }[] {
  const items: { id: string; module: WorkModule; message: string }[] = [];
  const incomplete = data.candidates.filter((candidate) => {
    const result = evaluateCandidate(candidate, data.criteria);
    return result.total > 0 && result.completed < result.total;
  }).length;
  if (incomplete) items.push({ id: "candidates", module: "issues", message: `점수를 다 입력하지 않은 문제 후보 ${incomplete}개` });
  const questionsWithoutEvidence = data.questions.filter((question) => !data.evidence.some((evidence) => evidence.questionIds.includes(question.id))).length;
  if (questionsWithoutEvidence) items.push({ id: "questions", module: "questions", message: `근거가 아직 없는 조사 질문 ${questionsWithoutEvidence}개` });
  const uncheckedSources = data.sources.filter((source) => source.verification === "unchecked").length;
  if (uncheckedSources) items.push({ id: "sources", module: "sources", message: `아직 확인하지 않은 자료 ${uncheckedSources}개` });
  const claimsWithoutEvidence = data.claims.filter((claim) => !data.claimEvidenceLinks.some((link) => link.claimId === claim.id)).length;
  if (claimsWithoutEvidence) items.push({ id: "claims", module: "evidence", message: `근거가 연결되지 않은 주장 ${claimsWithoutEvidence}개` });
  const insightsWithoutEvidence = data.insights.filter((insight) => !data.insightEvidenceLinks.some((link) => link.insightId === insight.id)).length;
  if (insightsWithoutEvidence) items.push({ id: "insights", module: "insights", message: `근거가 연결되지 않은 인사이트 ${insightsWithoutEvidence}개` });
  return items;
}

export default function HomePage({
  data,
  isExample,
  onOpenModule,
  onOpenRecord,
  onStart,
  onLoadExamples,
}: {
  data: WorkspaceData;
  isExample: boolean;
  onOpenModule: (module: Module) => void;
  onOpenRecord: (module: WorkModule, id: string) => void;
  onStart: (module: WorkModule) => void;
  onLoadExamples: () => void;
}) {
  const empty = isWorkspaceEmpty(data);
  const next = nextTask(data);
  const recent = useMemo(() => recentRecords(data), [data]);
  const checks = useMemo(() => checklist(data), [data]);
  const totalModules = STAGES.reduce((sum, stage) => sum + stage.modules.length, 0);
  const doneModules = STAGES.reduce((sum, stage) => sum + stageProgress(stage, data).done, 0);
  const percent = Math.round((doneModules / totalModules) * 100);

  return (
    <div className="home">
      <section className="home-hero">
        <span className="badge">{isExample ? "예시 데이터로 둘러보는 중" : "내 리서치"}</span>
        <h1>{empty ? "졸업작품 리서치를 시작해 볼까요?" : "오늘은 어디부터 이어서 할까요?"}</h1>
        <p>{empty ? "사회문제를 고르고 자료를 모아, 공간 디자인이 필요한 이유까지 차근차근 정리해요." : `지금까지 ${totalModules}개 단계 중 ${doneModules}개를 시작했어요.`}</p>
        {!empty && (
          <div className="progress" aria-label={`전체 진행률 ${percent}%`}>
            <div className="progress-bar"><span style={{ width: `${percent}%` }} /></div>
            <strong>{percent}%</strong>
          </div>
        )}
        <div className="hero-actions">
          {empty ? (
            <>
              <button className="button primary large" onClick={() => onStart("issues")}>첫 사회문제 적기</button>
              <button className="button secondary large" onClick={onLoadExamples}>예시 데이터로 둘러보기</button>
            </>
          ) : (
            <button className="button primary large" onClick={() => onOpenModule(next)}>
              다음 작업 열기 · {MODULE_INFO[next].label}
            </button>
          )}
        </div>
      </section>

      {empty && (
        <section className="home-section">
          <h2>이렇게 4단계로 진행해요</h2>
          <ol className="flow-steps">
            {STAGES.map((stage, index) => (
              <li key={stage.id}>
                <span className="flow-number">{index + 1}</span>
                <strong>{stage.label}</strong>
                <p>{stage.summary}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="home-section">
        <h2>단계별 진행 상황</h2>
        <div className="stage-cards">
          {STAGES.map((stage, index) => {
            const progress = stageProgress(stage, data);
            return (
              <div className="stage-card" key={stage.id}>
                <div className="stage-card-head">
                  <span className="flow-number">{index + 1}</span>
                  <strong>{stage.label}</strong>
                  <small>{progress.done}/{progress.total}</small>
                </div>
                <ul>
                  {stage.modules.map((module) => {
                    const count = moduleCount(module, data);
                    return (
                      <li key={module}>
                        <button className="stage-link" onClick={() => onOpenModule(module)}>
                          <span className={count ? "nav-check done" : "nav-check"} aria-hidden="true">{count ? "✓" : ""}</span>
                          <span>{MODULE_INFO[module].label}</span>
                          <small>{count ? `${count}개` : "시작 전"}</small>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {!empty && (
        <div className="home-columns">
          <section className="home-section">
            <h2>확인이 필요한 항목</h2>
            {checks.length ? (
              <ul className="check-list">
                {checks.map((item) => (
                  <li key={item.id}>
                    <span className="check-icon" aria-hidden="true">!</span>
                    <span>{item.message}</span>
                    <button className="text-button" onClick={() => onOpenModule(item.module)}>보러 가기</button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">지금은 따로 확인할 항목이 없어요. 자료의 사실 여부나 논리의 타당성은 직접 검토해 주세요.</p>
            )}
          </section>
          <section className="home-section">
            <h2>최근 수정한 항목</h2>
            {recent.length ? (
              <ul className="recent-list">
                {recent.map((hit) => (
                  <li key={`${hit.module}-${hit.id}`}>
                    <button onClick={() => onOpenRecord(hit.module, hit.id)}>
                      <span className="badge">{hit.kind}</span>
                      <span className="recent-title">{hit.title}</span>
                      <small>{formatDate(hit.updatedAt)}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">아직 수정한 항목이 없어요.</p>
            )}
          </section>
        </div>
      )}

      <section className="home-section">
        <h2>자주 나오는 말</h2>
        <GlossaryList />
      </section>
    </div>
  );
}

export function GlossaryList() {
  return (
    <dl className="glossary">
      {GLOSSARY.map((item) => (
        <div key={item.term}>
          <dt>{item.term}</dt>
          <dd>{item.meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TaskGuide({ module, data, isExample, onStart }: { module: WorkModule; data: WorkspaceData; isExample: boolean; onStart: () => void }) {
  const info = MODULE_INFO[module];
  const empty = moduleCount(module, data) === 0;
  const canStartFromHere = module === "issues" || module === "questions" || module === "sources";
  return (
    <div className={empty ? "task-guide empty" : "task-guide"} role="note">
      <span className="task-guide-label">{stageOf(module).label}</span>
      <p><strong>이 화면에서 할 일</strong>{info.todo}</p>
      {empty && !isExample && (
        <div className="task-guide-start">
          <span>{info.firstStep}</span>
          {canStartFromHere && <button className="button primary" onClick={onStart}>시작하기</button>}
        </div>
      )}
    </div>
  );
}

export function StepNav({ module, onGo }: { module: WorkModule; onGo: (module: Module) => void }) {
  const { prev, next } = neighbors(module);
  return (
    <nav className="step-nav" aria-label="이전·다음 단계">
      {prev ? <button className="button secondary" onClick={() => onGo(prev)}>‹ 이전 · {MODULE_INFO[prev].label}</button> : <span />}
      {next ? <button className="button primary" onClick={() => onGo(next)}>다음 · {MODULE_INFO[next].label} ›</button> : <button className="button secondary" onClick={() => onGo("home")}>홈으로</button>}
    </nav>
  );
}

export function GlobalSearch({ data, onOpen }: { data: WorkspaceData; onOpen: (module: WorkModule, id: string) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const hits: SearchHit[] = useMemo(() => searchRecords(data, query), [data, query]);

  useEffect(() => {
    function close(event: MouseEvent) {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function choose(hit: SearchHit) {
    onOpen(hit.module, hit.id);
    setQuery("");
    setOpen(false);
  }

  return (
    <div className="global-search" ref={box}>
      <input
        type="search"
        value={query}
        placeholder="전체 기록 검색"
        aria-label="전체 기록 검색"
        onFocus={() => setOpen(true)}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && hits[0]) choose(hits[0]);
          if (event.key === "Escape") setOpen(false);
        }}
      />
      {open && query.trim() && (
        <div className="search-results" role="listbox">
          {hits.length ? hits.map((hit) => (
            <button role="option" aria-selected="false" key={`${hit.module}-${hit.id}`} onClick={() => choose(hit)}>
              <span className="badge">{hit.kind}</span>
              <span className="search-title">{hit.title}</span>
              <small>{MODULE_INFO[hit.module].label}</small>
            </button>
          )) : <p className="muted">'{query}'에 맞는 기록이 없어요.</p>}
        </div>
      )}
    </div>
  );
}
