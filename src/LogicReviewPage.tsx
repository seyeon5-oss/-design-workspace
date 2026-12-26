import { useMemo, useState } from "react";
import { createLogicReview, runStructuralLogicChecks } from "./phaseThree";
import type { LogicReview, LogicReviewStage, WorkspaceData } from "./types";

const STAGE_LABELS: Record<LogicReviewStage, string> = {
  "case-study": "사례 검토",
  "argument-map": "논증 맵 검토",
  counterargument: "반론 검토",
};
const STATUS_LABELS: Record<LogicReview["status"], string> = {
  "not-reviewed": "미검토",
  "in-review": "검토 중",
  reviewed: "사용자 검토 완료",
  "needs-revision": "수정 필요",
};
const CHECKS: { key: keyof LogicReview["userChecks"]; label: string }[] = [
  { key: "evidenceReviewed", label: "연결 근거를 직접 확인함" },
  { key: "sourceReviewed", label: "출처와 원문을 직접 확인함" },
  { key: "causalityReviewed", label: "인과 주장을 별도로 검토함" },
  { key: "referencesResolved", label: "참조가 의도한 원본을 가리키는지 확인함" },
  { key: "spatialRelevanceReviewed", label: "공간 개입의 관련성과 비공간 대안을 검토함" },
  { key: "counterargumentsReviewed", label: "상충 근거와 반론을 검토함" },
];
const FINDING_LABELS = {
  "missing-evidence": "근거 연결 누락",
  "missing-source": "출처 연결 누락",
  "unsupported-causality": "인과 주장 근거 연결 확인 필요",
  "unresolved-reference": "참조 확인 필요",
  "spatial-link-gap": "공간·비공간 연결 확인 필요",
};

function targetOptions(data: WorkspaceData, stage: LogicReviewStage) {
  if (stage === "case-study") return data.caseStudies.map((item) => ({ id: item.id, label: item.title || "이름 없는 사례" }));
  if (stage === "argument-map") return data.argumentMaps.map((item) => ({ id: item.id, label: item.title }));
  return data.counterarguments.map((item) => ({ id: item.id, label: item.targetClaim || item.designProposal || item.id.slice(0, 8) }));
}

export default function LogicReviewPage({
  data,
  updateData,
  isExample,
}: {
  data: WorkspaceData;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
}) {
  const [stage, setStage] = useState<LogicReviewStage>("case-study");
  const [targetId, setTargetId] = useState("");
  const options = targetOptions(data, stage);
  const effectiveTargetId = options.some((item) => item.id === targetId) ? targetId : options[0]?.id ?? "";
  const review = data.logicReviews.find((item) => item.stage === stage && item.targetId === effectiveTargetId);
  const findings = useMemo(() => review ? runStructuralLogicChecks(data, review) : [], [data, review]);

  function createReview() {
    if (!effectiveTargetId || review) return;
    const created = createLogicReview(stage, effectiveTargetId);
    updateData((current) => ({ ...current, logicReviews: [...current.logicReviews, created] }));
    setTargetId(effectiveTargetId);
  }

  function updateReview(patch: Partial<LogicReview>) {
    if (!review) return;
    updateData((current) => ({
      ...current,
      logicReviews: current.logicReviews.map((item) => item.id === review.id
        ? { ...item, ...patch, updatedAt: new Date().toISOString() }
        : item),
    }));
  }

  return <>
    <div className="page-heading"><div className="heading-index">13</div><div className="heading-main"><div className="eyebrow">LOGIC REVIEW / 논리 검토</div><h1>구조 누락을 확인하고 직접 판단을 기록합니다</h1><p>자동 점검은 연결·입력 상태만 검사합니다. 사실의 진위나 인과·논리적 타당성을 판정하지 않습니다.</p></div><div className="heading-count"><strong>{String(data.logicReviews.length).padStart(2, "0")}</strong><span>REVIEWS</span></div></div>
    <div className="analysis-create-row">
      <label className="field"><span>검토 단계</span><select value={stage} onChange={(event) => { setStage(event.target.value as LogicReviewStage); setTargetId(""); }}><option value="case-study">사례 검토</option><option value="argument-map">논증 맵 검토</option><option value="counterargument">반론 검토</option></select></label>
      <label className="field"><span>검토 대상</span><select value={effectiveTargetId} onChange={(event) => setTargetId(event.target.value)}><option value="">대상 선택</option>{options.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      {!isExample && <button type="button" className="button primary" disabled={!effectiveTargetId || Boolean(review)} onClick={createReview}>{review ? "검토 기록 있음" : "검토 기록 만들기"}</button>}
    </div>
    {!effectiveTargetId ? <div className="empty-state"><strong>검토할 기록이 없습니다</strong><p>먼저 사례 연구, 논증 맵 또는 반론을 등록하세요. 단계별 대상마다 별도의 검토 기록을 유지합니다.</p></div> : !review ? <div className="empty-state"><strong>아직 이 대상의 검토 기록이 없습니다</strong><p>검토 기록을 만든 뒤 자동 구조 점검과 사용자 확인 항목을 별도로 기록할 수 있습니다.</p></div> : <>
      <section className="analysis-panel">
        <div className="section-head"><div><span className="eyebrow">STRUCTURAL CHECKS · {STAGE_LABELS[stage]}</span><h2>자동 구조 점검</h2></div><span className={`status ${review.status}`}>{STATUS_LABELS[review.status]}</span></div>
        <p className="analysis-hint">이 결과는 자료 연결과 입력 유무만 알려 줍니다. 논증의 참·거짓, 출처의 신뢰성, 인과의 성립 여부는 자동 판단하지 않습니다.</p>
        {findings.length ? <ul className="logic-findings">{findings.map((finding) => <li key={finding.code}><strong>{FINDING_LABELS[finding.code]}</strong><span>{finding.message}</span></li>)}</ul> : <p className="small-empty">이 구조 점검에서 누락을 찾지 못했습니다. 이는 자료의 진실성 또는 논리적 타당성 확인을 의미하지 않습니다.</p>}
      </section>
      {!isExample && <section className="analysis-panel">
        <div className="section-head"><div><span className="eyebrow">USER REVIEW CHECKLIST</span><h2>사용자 직접 검토</h2></div></div>
        <label className="field"><span>검토 상태</span><select value={review.status} onChange={(event) => updateReview({ status: event.target.value as LogicReview["status"] })}>{Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div className="logic-checklist">{CHECKS.map((check) => <label key={check.key}><input type="checkbox" checked={review.userChecks[check.key]} onChange={(event) => updateReview({ userChecks: { ...review.userChecks, [check.key]: event.target.checked } })} />{check.label}</label>)}</div>
        <label className="field"><span>검토 메모 · 사용자 입력</span><textarea rows={4} value={review.reviewNotes} onChange={(event) => updateReview({ reviewNotes: event.target.value })} /></label>
      </section>}
    </>}
    <section className="analysis-panel"><div className="section-head"><div><span className="eyebrow">REVIEW RECORDS</span><h2>단계별 검토 이력</h2></div></div>
      {data.logicReviews.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>단계</th><th>대상</th><th>상태</th><th>사용자 확인</th></tr></thead><tbody>{data.logicReviews.map((item) => {
        const label = item.stage === "case-study" ? data.caseStudies.find((value) => value.id === item.targetId)?.title
          : item.stage === "argument-map" ? data.argumentMaps.find((value) => value.id === item.targetId)?.title
            : data.counterarguments.find((value) => value.id === item.targetId)?.targetClaim;
        const checked = Object.values(item.userChecks).filter(Boolean).length;
        return <tr key={item.id} className={review?.id === item.id ? "selected-row" : ""} onClick={() => { setStage(item.stage); setTargetId(item.targetId ?? ""); }}><td>{STAGE_LABELS[item.stage]}</td><td>{label || "삭제된 대상 · 참조 미해결"}</td><td>{STATUS_LABELS[item.status]}</td><td>{checked}/6</td></tr>;
      })}</tbody></table></div> : <p className="small-empty">검토 기록이 없습니다.</p>}
    </section>
  </>;
}
