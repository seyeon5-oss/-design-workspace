import { useState, type FormEvent } from "react";
import { appendClaimRevision } from "./phaseThree";
import { createEntity } from "./domain";
import type { ClaimRevision, Counterargument, WorkspaceData } from "./types";

const REVIEW_LABELS: Record<Counterargument["reviewStatus"], string> = {
  unreviewed: "미검토",
  "in-review": "검토 중",
  reviewed: "검토 완료",
  "needs-verification": "검증 필요",
};
const DISPOSITION_LABELS: Record<ClaimRevision["disposition"], string> = {
  maintained: "유지",
  modified: "수정",
  suspended: "보류",
  withdrawn: "철회",
};
const IMPACT_LABELS: Record<Counterargument["impact"], string> = {
  unknown: "미평가",
  low: "낮음",
  moderate: "보통",
  high: "높음",
};

function blankCounterargument(): Omit<Counterargument, "id" | "createdAt" | "updatedAt"> {
  return {
    claimId: null,
    targetClaim: "",
    designProposal: "",
    opposingEvidenceIds: [],
    stakeholderPerspective: "",
    alternativeCause: "",
    nonSpatialSolution: "",
    caseStudyIds: [],
    applicableConditions: "",
    reviewStatus: "unreviewed",
    verificationNeeds: "",
    impact: "unknown",
  };
}

export default function CounterargumentPage({
  data,
  updateData,
  isExample,
}: {
  data: WorkspaceData;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
}) {
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<Counterargument | null>(null);
  const [revisionText, setRevisionText] = useState("");
  const [revisionDisposition, setRevisionDisposition] = useState<ClaimRevision["disposition"]>("maintained");
  const [revisionRationale, setRevisionRationale] = useState("");
  const selected = data.counterarguments.find((item) => item.id === selectedId) ?? data.counterarguments[0];
  const editing = draft ?? selected;
  const history = selected ? data.claimRevisions.filter((item) => item.counterargumentId === selected.id)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt)) : [];

  function create() {
    const counterargument = createEntity(blankCounterargument());
    updateData((current) => ({ ...current, counterarguments: [...current.counterarguments, counterargument] }));
    setSelectedId(counterargument.id);
    setDraft(counterargument);
  }

  function updateDraft<K extends keyof Counterargument>(key: K, value: Counterargument[K]) {
    if (editing) setDraft({ ...editing, [key]: value, updatedAt: new Date().toISOString() });
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const saved = { ...editing, targetClaim: editing.targetClaim.trim(), updatedAt: new Date().toISOString() };
    updateData((current) => ({
      ...current,
      counterarguments: current.counterarguments.some((item) => item.id === saved.id)
        ? current.counterarguments.map((item) => item.id === saved.id ? saved : item)
        : [...current.counterarguments, saved],
    }));
    setSelectedId(saved.id);
    setDraft(null);
  }

  function addRevision(event: FormEvent) {
    event.preventDefault();
    if (!selected || !revisionText.trim()) return;
    const revision = appendClaimRevision(data, selected.id, {
      claimText: revisionText.trim(),
      disposition: revisionDisposition,
      rationale: revisionRationale.trim(),
    });
    updateData((current) => ({
      ...current,
      claimRevisions: [...current.claimRevisions, revision],
      counterarguments: current.counterarguments.map((item) => item.id === selected.id
        ? { ...item, updatedAt: new Date().toISOString() }
        : item),
    }));
    setRevisionText("");
    setRevisionRationale("");
  }

  return <>
    <div className="page-heading"><div className="heading-index">14</div><div className="heading-main"><div className="eyebrow">COUNTERARGUMENT / 반론 검토</div><h1>대안 설명을 검토하고 주장의 변화를 보존합니다</h1><p>기록은 숨기거나 덮어쓰지 않습니다. 새 개정 항목을 추가해 유지·수정·보류·철회 결정을 이력으로 남깁니다.</p></div><div className="heading-count"><strong>{String(data.counterarguments.length).padStart(2, "0")}</strong><span>REVIEWS</span></div></div>
    {!isExample && <div className="toolbar"><div className="toolbar-note"><span className="tiny-square" />반론과 과거 주장은 이력에 보존됩니다.</div><button type="button" className="button primary" onClick={create}>＋ 반론 기록</button></div>}
    <div className="counterargument-layout">
      <section className="analysis-panel">
        <div className="section-head"><div><span className="eyebrow">COUNTERARGUMENT RECORDS</span><h2>검토 목록</h2></div><span className="count-chip">{data.counterarguments.length}</span></div>
        {data.counterarguments.length ? <div className="counterargument-list">{data.counterarguments.map((item) => <button type="button" key={item.id} className={`counterargument-item ${selected?.id === item.id ? "selected" : ""}`} onClick={() => { setSelectedId(item.id); setDraft(null); }}>
          <strong>{item.targetClaim || item.designProposal || "대상 주장 미입력"}</strong><span>{REVIEW_LABELS[item.reviewStatus]} · 영향 {IMPACT_LABELS[item.impact]}</span><small>{data.claimRevisions.filter((revision) => revision.counterargumentId === item.id).length}개 주장 개정 기록</small>
        </button>)}</div> : <p className="small-empty">아직 반론 기록이 없습니다.</p>}
      </section>
      {editing && <section className="analysis-panel">
        <form onSubmit={save}>
          <div className="section-head"><div><span className="eyebrow">COUNTERARGUMENT DETAIL</span><h2>반론·대안 설명</h2></div></div>
          <div className="analysis-form-grid">
            <label className="field"><span>연결된 기존 주장 (선택)</span><select value={editing.claimId ?? ""} onChange={(event) => {
              const claimId = event.target.value || null;
              const claim = data.claims.find((item) => item.id === claimId);
              setDraft({ ...editing, claimId, targetClaim: claim?.text ?? editing.targetClaim, updatedAt: new Date().toISOString() });
            }}><option value="">별도 주장 입력</option>{data.claims.map((claim) => <option key={claim.id} value={claim.id}>{claim.text}</option>)}</select></label>
            <label className="field"><span>대상 주장</span><textarea rows={2} required value={editing.targetClaim} onChange={(event) => updateDraft("targetClaim", event.target.value)} /></label>
            <label className="field"><span>대상 설계 제안</span><textarea rows={2} value={editing.designProposal} onChange={(event) => updateDraft("designProposal", event.target.value)} /></label>
            <fieldset className="field checkbox-field"><legend>반대 Evidence</legend>{data.evidence.map((evidence) => <label key={evidence.id}><input type="checkbox" checked={editing.opposingEvidenceIds.includes(evidence.id)} onChange={(event) => updateDraft("opposingEvidenceIds", event.target.checked ? [...editing.opposingEvidenceIds, evidence.id] : editing.opposingEvidenceIds.filter((id) => id !== evidence.id))} />{evidence.excerpt.slice(0, 100) || "발췌 미입력"}</label>)}</fieldset>
            <label className="field"><span>이해관계자 관점</span><textarea rows={2} value={editing.stakeholderPerspective} onChange={(event) => updateDraft("stakeholderPerspective", event.target.value)} /></label>
            <label className="field"><span>대안 원인</span><textarea rows={2} value={editing.alternativeCause} onChange={(event) => updateDraft("alternativeCause", event.target.value)} /></label>
            <label className="field"><span>비공간 해결 대안</span><textarea rows={2} value={editing.nonSpatialSolution} onChange={(event) => updateDraft("nonSpatialSolution", event.target.value)} /></label>
            <fieldset className="field checkbox-field"><legend>관련 기존 사례</legend>{data.caseStudies.map((item) => <label key={item.id}><input type="checkbox" checked={editing.caseStudyIds.includes(item.id)} onChange={(event) => updateDraft("caseStudyIds", event.target.checked ? [...editing.caseStudyIds, item.id] : editing.caseStudyIds.filter((id) => id !== item.id))} />{item.title}</label>)}</fieldset>
            <label className="field"><span>적용 조건·범위</span><textarea rows={2} value={editing.applicableConditions} onChange={(event) => updateDraft("applicableConditions", event.target.value)} /></label>
            <label className="field"><span>검토 상태</span><select value={editing.reviewStatus} onChange={(event) => updateDraft("reviewStatus", event.target.value as Counterargument["reviewStatus"])}>{Object.entries(REVIEW_LABELS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
            <label className="field"><span>영향 수준 (사용자 판단)</span><select value={editing.impact} onChange={(event) => updateDraft("impact", event.target.value as Counterargument["impact"])}>{Object.entries(IMPACT_LABELS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
            <label className="field"><span>추가 검증 필요</span><textarea rows={2} value={editing.verificationNeeds} onChange={(event) => updateDraft("verificationNeeds", event.target.value)} /></label>
          </div>
          {!isExample && <div className="form-actions"><button type="submit" className="button primary">반론 기록 저장</button></div>}
        </form>
        {selected && <div className="claim-history">
          <div className="section-head"><div><span className="eyebrow">APPEND-ONLY CLAIM HISTORY</span><h2>주장 개정 이력</h2></div><span className="count-chip">{history.length}</span></div>
          {!isExample && <form className="claim-revision-form" onSubmit={addRevision}>
            <label className="field"><span>개정 주장 내용</span><textarea rows={2} required value={revisionText} onChange={(event) => setRevisionText(event.target.value)} /></label>
            <label className="field"><span>결정</span><select value={revisionDisposition} onChange={(event) => setRevisionDisposition(event.target.value as ClaimRevision["disposition"])}>{Object.entries(DISPOSITION_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label className="field"><span>결정 이유</span><textarea rows={2} value={revisionRationale} onChange={(event) => setRevisionRationale(event.target.value)} /></label>
            <button type="submit" className="button">개정 이력 추가</button>
          </form>}
          {history.length ? <ol className="claim-revision-list">{history.map((revision) => <li key={revision.id}><div><span className="status">{DISPOSITION_LABELS[revision.disposition]}</span><time>{new Date(revision.createdAt).toLocaleString()}</time></div><p>{revision.claimText}</p><small>{revision.rationale || "결정 이유 미기록"}</small></li>)}</ol> : <p className="small-empty">아직 개정 이력이 없습니다. 저장된 주장을 바꾸지 않고 새 이력으로 남길 수 있습니다.</p>}
        </div>}
      </section>}
    </div>
  </>;
}
