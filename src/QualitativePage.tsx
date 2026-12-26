import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createEntity, removeQualitativeStudy } from "./domain";
import { qualitativeCodeCounts } from "./qualitative";
import type {
  Evidence,
  QualitativeCodeCategory,
  QualitativeResponseType,
  QualitativeStudy,
  WorkspaceData,
} from "./types";

const CATEGORY_LABELS: Record<QualitativeCodeCategory, string> = {
  behavior: "행동",
  emotion: "감정",
  need: "요구",
  discomfort: "불편",
  environment: "환경 조건",
  custom: "사용자 정의",
};
const RESPONSE_TYPE_LABELS: Record<QualitativeResponseType, string> = {
  standard: "일반 응답",
  representative: "대표 응답",
  contradiction: "상충 의견",
  exception: "예외 사례",
};

function updateStudy(
  data: WorkspaceData,
  studyId: string,
  updater: (study: QualitativeStudy) => QualitativeStudy,
): WorkspaceData {
  return {
    ...data,
    qualitativeStudies: data.qualitativeStudies.map((study) =>
      study.id === studyId
        ? updater({ ...study, updatedAt: new Date().toISOString() })
        : study,
    ),
  };
}

function AnnotationEditor({
  initialExcerpt = "",
  codes,
  onSave,
  onCancel,
}: {
  initialExcerpt?: string;
  codes: QualitativeStudy["codes"];
  onSave: (excerpt: string, codeIds: string[]) => void;
  onCancel: () => void;
}) {
  const [excerpt, setExcerpt] = useState(initialExcerpt);
  const [codeIds, setCodeIds] = useState<string[]>([]);
  return (
    <form className="annotation-editor" onSubmit={(event) => { event.preventDefault(); onSave(excerpt.trim(), codeIds); }}>
      <label className="field"><span>원문에서 코딩할 문장 / 의미 단위</span><textarea rows={3} value={excerpt} onChange={(event) => setExcerpt(event.target.value)} required /></label>
      <fieldset className="annotation-codes">
        <legend>연결 코드 (복수 선택)</legend>
        {codes.length ? codes.map((code) => <label key={code.id}><input type="checkbox" checked={codeIds.includes(code.id)} onChange={(event) => setCodeIds((current) => event.target.checked ? [...current, code.id] : current.filter((id) => id !== code.id))} />{code.name}</label>) : <span className="muted">먼저 코드를 등록해 주세요.</span>}
      </fieldset>
      <div className="form-actions"><button type="button" className="button quiet" onClick={onCancel}>취소</button><button type="submit" className="button primary" disabled={!excerpt.trim() || !codeIds.length}>코딩 저장</button></div>
    </form>
  );
}

function EvidenceCapture({
  initialExcerpt,
  questions,
  onSave,
  onCancel,
}: {
  initialExcerpt: string;
  questions: WorkspaceData["questions"];
  onSave: (excerpt: string, questionIds: string[]) => void;
  onCancel: () => void;
}) {
  const [excerpt, setExcerpt] = useState(initialExcerpt);
  const [questionIds, setQuestionIds] = useState<string[]>([]);
  return (
    <form className="evidence-capture" onSubmit={(event) => { event.preventDefault(); onSave(excerpt.trim(), questionIds); }}>
      <label className="field"><span>Phase 1 근거로 등록할 문장</span><textarea rows={3} value={excerpt} onChange={(event) => setExcerpt(event.target.value)} required /></label>
      {questions.length > 0 && <fieldset className="annotation-codes"><legend>연결할 조사 질문 (선택)</legend>{questions.map((question) => <label key={question.id}><input type="checkbox" checked={questionIds.includes(question.id)} onChange={(event) => setQuestionIds((current) => event.target.checked ? [...current, question.id] : current.filter((id) => id !== question.id))} />{question.title}</label>)}</fieldset>}
      <div className="form-actions"><button type="button" className="button quiet" onClick={onCancel}>취소</button><button type="submit" className="button primary" disabled={!excerpt.trim()}>근거 등록</button></div>
    </form>
  );
}

export default function QualitativePage({
  data,
  updateData: commitData,
  isExample,
  focusResponseId,
  navigateToSource,
}: {
  data: WorkspaceData;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
  focusResponseId: string;
  navigateToSource: (sourceId: string) => void;
}) {
  const [newTitle, setNewTitle] = useState("");
  const [newSourceId, setNewSourceId] = useState("");
  const [activeStudyId, setActiveStudyId] = useState("");
  const [participantId, setParticipantId] = useState("");
  const [participantType, setParticipantType] = useState("");
  const [promptText, setPromptText] = useState("");
  const [codeName, setCodeName] = useState("");
  const [codeCategory, setCodeCategory] = useState<QualitativeCodeCategory>("behavior");
  const [codeDefinition, setCodeDefinition] = useState("");
  const [codeCriteria, setCodeCriteria] = useState("");
  const [codeKeywords, setCodeKeywords] = useState("");
  const [responseParticipantId, setResponseParticipantId] = useState("");
  const [responsePromptId, setResponsePromptId] = useState("");
  const [responseText, setResponseText] = useState("");
  const [responseType, setResponseType] = useState<QualitativeResponseType>("standard");
  const [search, setSearch] = useState("");
  const [responseFilter, setResponseFilter] = useState<"all" | QualitativeResponseType>("all");
  const [annotationResponseId, setAnnotationResponseId] = useState("");
  const [captureAnnotationId, setCaptureAnnotationId] = useState("");

  const study = data.qualitativeStudies.find((item) => item.id === activeStudyId)
    ?? data.qualitativeStudies[0];
  const focusStudy = focusResponseId
    ? data.qualitativeStudies.find((item) => item.responses.some((response) => response.id === focusResponseId))
    : undefined;
  const source = data.sources.find((item) => item.id === study?.sourceId);
  const counts = useMemo(() => study ? qualitativeCodeCounts(study) : [], [study]);
  const filteredResponses = study?.responses.filter((response) =>
    (responseFilter === "all" || response.responseType === responseFilter) &&
    (!search || response.text.toLocaleLowerCase().includes(search.toLocaleLowerCase()) ||
      study.participants.find((participant) => participant.id === response.participantId)?.anonymousId.toLocaleLowerCase().includes(search.toLocaleLowerCase())),
  ) ?? [];

  useEffect(() => {
    if (!focusResponseId || !focusStudy) return;
    setActiveStudyId(focusStudy.id);
    setResponseFilter("all");
    setSearch("");
    const timer = window.setTimeout(() => {
      document.getElementById(`qual-response-${focusResponseId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [focusResponseId, focusStudy?.id]);

  function addStudy(event: FormEvent) {
    event.preventDefault();
    if (!newTitle.trim()) return;
    const created = createEntity({
      title: newTitle.trim(),
      sourceId: newSourceId || null,
      participants: [],
      prompts: [],
      codes: [],
      responses: [],
      annotations: [],
    });
    commitData((current) => ({ ...current, qualitativeStudies: [...current.qualitativeStudies, created] }));
    setActiveStudyId(created.id);
    setNewTitle("");
  }

  function update(updater: (current: QualitativeStudy) => QualitativeStudy) {
    if (!study) return;
    commitData((current) => updateStudy(current, study.id, updater));
  }

  function addParticipant(event: FormEvent) {
    event.preventDefault();
    if (!study || !participantId.trim() || study.participants.some((item) => item.anonymousId === participantId.trim())) return;
    const participant = createEntity({ anonymousId: participantId.trim(), userType: participantType.trim() });
    update((current) => ({ ...current, participants: [...current.participants, participant] }));
    setParticipantId("");
    setParticipantType("");
  }

  function addPrompt(event: FormEvent) {
    event.preventDefault();
    if (!study || !promptText.trim()) return;
    const prompt = createEntity({ text: promptText.trim() });
    update((current) => ({ ...current, prompts: [...current.prompts, prompt] }));
    setPromptText("");
  }

  function addCode(event: FormEvent) {
    event.preventDefault();
    if (!study || !codeName.trim()) return;
    const code = createEntity({
      name: codeName.trim(),
      category: codeCategory,
      definition: codeDefinition.trim(),
      criteria: codeCriteria.trim(),
      keywords: codeKeywords.split(",").map((value) => value.trim()).filter(Boolean),
    });
    update((current) => ({ ...current, codes: [...current.codes, code] }));
    setCodeName("");
    setCodeDefinition("");
    setCodeCriteria("");
    setCodeKeywords("");
  }

  function addResponse(event: FormEvent) {
    event.preventDefault();
    if (!study || !responseParticipantId || !responsePromptId || !responseText.trim()) return;
    const response = createEntity({
      participantId: responseParticipantId,
      promptId: responsePromptId,
      text: responseText.trim(),
      responseType,
    });
    update((current) => ({ ...current, responses: [...current.responses, response] }));
    setResponseText("");
    setResponseType("standard");
  }

  function removeResponse(responseId: string) {
    update((current) => ({
      ...current,
      responses: current.responses.filter((response) => response.id !== responseId),
      annotations: current.annotations.filter((annotation) => annotation.responseId !== responseId),
    }));
    const now = new Date().toISOString();
    commitData((current) => ({
      ...current,
      evidence: current.evidence.map((evidence) =>
        evidence.qualitativeResponseId === responseId
          ? { ...evidence, qualitativeResponseId: null, updatedAt: now }
          : evidence,
      ),
    }));
  }

  function removeParticipant(id: string) {
    if (!study) return;
    const responses = study.responses.filter((response) => response.participantId === id);
    const removedIds = new Set(responses.map((response) => response.id));
    const now = new Date().toISOString();
    commitData((current) => ({
      ...updateStudy(current, study.id, (currentStudy) => ({
        ...currentStudy,
        participants: currentStudy.participants.filter((participant) => participant.id !== id),
        responses: currentStudy.responses.filter((response) => !removedIds.has(response.id)),
        annotations: currentStudy.annotations.filter((annotation) => !removedIds.has(annotation.responseId)),
      })),
      evidence: current.evidence.map((evidence) =>
        evidence.qualitativeResponseId && removedIds.has(evidence.qualitativeResponseId)
          ? { ...evidence, qualitativeResponseId: null, updatedAt: now }
          : evidence,
      ),
    }));
  }

  function addAnnotation(responseId: string, excerpt: string, codeIds: string[]) {
    if (!study || !excerpt || !codeIds.length) return;
    const annotation = createEntity({ responseId, excerpt, codeIds });
    update((current) => ({ ...current, annotations: [...current.annotations, annotation] }));
    setAnnotationResponseId("");
  }

  function addEvidence(annotationId: string, excerpt: string, questionIds: string[]) {
    if (!study?.sourceId || !excerpt) return;
    const annotation = study.annotations.find((item) => item.id === annotationId);
    if (!annotation) return;
    const response = study.responses.find((item) => item.id === annotation.responseId);
    if (!response) return;
    const evidence: Evidence = createEntity({
      sourceId: study.sourceId,
      excerpt,
      page: "",
      value: "",
      unit: "",
      questionIds,
      qualitativeResponseId: response.id,
    });
    commitData((current) => ({ ...current, evidence: [...current.evidence, evidence] }));
    setCaptureAnnotationId("");
  }

  function deleteCode(codeId: string) {
    update((current) => ({
      ...current,
      codes: current.codes.filter((code) => code.id !== codeId),
      annotations: current.annotations.map((annotation) => ({
        ...annotation,
        codeIds: annotation.codeIds.filter((id) => id !== codeId),
        updatedAt: new Date().toISOString(),
      })),
    }));
  }

  function editCode(codeId: string, patch: Partial<QualitativeStudy["codes"][number]>) {
    update((current) => ({
      ...current,
      codes: current.codes.map((code) => code.id === codeId ? { ...code, ...patch, updatedAt: new Date().toISOString() } : code),
    }));
  }

  function deleteStudy() {
    if (!study || !window.confirm("정성 분석 기록을 삭제할까요? Phase 1 근거 자체는 유지되고, 원본 응답 연결만 해제됩니다.")) return;
    commitData((current) => removeQualitativeStudy(current, study.id));
    setActiveStudyId("");
  }

  return (
    <>
      <div className="page-heading">
        <div className="heading-index">06</div>
        <div className="heading-main"><div className="eyebrow">QUALITATIVE ANALYSIS / 정성 분석</div><h1>응답에서 의미와 예외를 찾습니다</h1><p>익명 참여자, 원문 응답, 다중 코드와 추출 근거를 연결합니다. 빈도는 코딩된 문장 수, 참여자 수는 고유 ID 수로 구분합니다.</p></div>
        <div className="heading-count"><strong>{String(data.qualitativeStudies.length).padStart(2, "0")}</strong><span>STUDIES</span></div>
      </div>
      {!isExample && <form className="analysis-panel study-create-form" onSubmit={addStudy}>
        <div className="section-head"><div><span className="eyebrow">QUALITATIVE STUDY</span><h2>인터뷰·관찰 자료 시작</h2></div></div>
        <div className="analysis-form-grid">
          <label className="field"><span>분석 제목</span><input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="예: 생활권 공간 이용 인터뷰" required /></label>
          <label className="field"><span>Phase 1 원본 자료</span><select value={newSourceId} onChange={(event) => setNewSourceId(event.target.value)}><option value="">출처 미연결</option>{data.sources.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
          <button type="submit" className="button primary">정성 분석 만들기</button>
        </div>
      </form>}
      {data.qualitativeStudies.length > 0 && (
        <>
          <div className="dataset-toolbar">
            <label className="field"><span>분석 프로젝트</span><select value={study?.id ?? ""} onChange={(event) => setActiveStudyId(event.target.value)}>{data.qualitativeStudies.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}</select></label>
            {study && <div className="dataset-actions">
              {!isExample && <label className="field"><span>분석 제목</span><input value={study.title} onChange={(event) => update((current) => ({ ...current, title: event.target.value }))} /></label>}
              {!isExample && <label className="field"><span>원본 자료 연결</span><select value={study.sourceId ?? ""} onChange={(event) => update((current) => ({ ...current, sourceId: event.target.value || null }))}><option value="">출처 미연결</option>{data.sources.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
              {source && <button className="button quiet" onClick={() => navigateToSource(source.id)}>원본 출처 ↗</button>}
              {!isExample && <button className="button quiet danger-text" onClick={deleteStudy}>분석 삭제</button>}
            </div>}
          </div>
          {study && <>
            {!study.sourceId && <p className="analysis-hint">원본 출처를 연결하면 추출한 문장을 Phase 1 Evidence로 등록할 수 있습니다. 인터뷰 대상은 익명 ID로만 입력하세요.</p>}
            <div className="qual-summary">
              <div><span>익명 참여자</span><strong>{study.participants.length}</strong></div>
              <div><span>질문</span><strong>{study.prompts.length}</strong></div>
              <div><span>응답</span><strong>{study.responses.length}</strong></div>
              <div><span>코드</span><strong>{study.codes.length}</strong></div>
            </div>
            {!isExample && <div className="qual-setup-grid">
              <section className="analysis-panel">
                <div className="section-head"><div><span className="eyebrow">PARTICIPANTS</span><h2>익명 참여자</h2></div></div>
                <form className="compact-form" onSubmit={addParticipant}>
                  <label className="field"><span>익명 ID</span><input value={participantId} onChange={(event) => setParticipantId(event.target.value)} placeholder="예: P01" required /></label>
                  <label className="field"><span>사용자 유형</span><input value={participantType} onChange={(event) => setParticipantType(event.target.value)} placeholder="예: 1인 가구" /></label>
                  <button type="submit" className="button small-button">참여자 추가</button>
                </form>
                <div className="qual-chip-list">{study.participants.map((participant) => <div className="participant-chip" key={participant.id}><span><strong>{participant.anonymousId}</strong> · {participant.userType || "유형 미분류"}</span><button aria-label={`${participant.anonymousId} 삭제`} onClick={() => removeParticipant(participant.id)}>×</button></div>)}</div>
              </section>
              <section className="analysis-panel">
                <div className="section-head"><div><span className="eyebrow">PROMPTS</span><h2>조사 질문</h2></div></div>
                <form className="compact-form prompt-form" onSubmit={addPrompt}><label className="field"><span>질문 내용</span><input value={promptText} onChange={(event) => setPromptText(event.target.value)} placeholder="조사 질문을 입력" required /></label><button type="submit" className="button small-button">질문 추가</button></form>
                <ol className="prompt-list">{study.prompts.map((prompt, index) => <li key={prompt.id}><span>{index + 1}. {prompt.text}</span><button aria-label="질문 삭제" onClick={() => {
                  const responses = study.responses.filter((response) => response.promptId === prompt.id);
                  const removedIds = new Set(responses.map((response) => response.id));
                  const now = new Date().toISOString();
                  commitData((current) => ({
                    ...updateStudy(current, study.id, (currentStudy) => ({
                      ...currentStudy,
                      prompts: currentStudy.prompts.filter((item) => item.id !== prompt.id),
                      responses: currentStudy.responses.filter((item) => !removedIds.has(item.id)),
                      annotations: currentStudy.annotations.filter((item) => !removedIds.has(item.responseId)),
                    })),
                    evidence: current.evidence.map((evidence) => evidence.qualitativeResponseId && removedIds.has(evidence.qualitativeResponseId)
                      ? { ...evidence, qualitativeResponseId: null, updatedAt: now }
                      : evidence),
                  }));
                }}>×</button></li>)}</ol>
              </section>
              <section className="analysis-panel code-setup-panel">
                <div className="section-head"><div><span className="eyebrow">CODEBOOK</span><h2>코드와 분류 기준</h2></div></div>
                <form className="code-form" onSubmit={addCode}>
                  <label className="field"><span>코드 이름</span><input value={codeName} onChange={(event) => setCodeName(event.target.value)} required /></label>
                  <label className="field"><span>분류</span><select value={codeCategory} onChange={(event) => setCodeCategory(event.target.value as QualitativeCodeCategory)}>{Object.entries(CATEGORY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                  <label className="field"><span>정의</span><textarea value={codeDefinition} onChange={(event) => setCodeDefinition(event.target.value)} rows={2} /></label>
                  <label className="field"><span>포함 / 제외 기준</span><textarea value={codeCriteria} onChange={(event) => setCodeCriteria(event.target.value)} rows={2} /></label>
                  <label className="field"><span>키워드 (쉼표로 구분)</span><input value={codeKeywords} onChange={(event) => setCodeKeywords(event.target.value)} /></label>
                  <button type="submit" className="button small-button">코드 추가</button>
                </form>
                <div className="codebook-list">{study.codes.map((code) => <details className="codebook-item" key={code.id}><summary><span className="type-tag">{CATEGORY_LABELS[code.category]}</span><strong>{code.name}</strong><span className="muted">{code.keywords.join(", ")}</span></summary><div className="code-edit-grid">
                  <label className="field"><span>코드명</span><input value={code.name} onChange={(event) => editCode(code.id, { name: event.target.value })} /></label>
                  <label className="field"><span>분류</span><select value={code.category} onChange={(event) => editCode(code.id, { category: event.target.value as QualitativeCodeCategory })}>{Object.entries(CATEGORY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                  <label className="field"><span>정의</span><textarea rows={2} value={code.definition} onChange={(event) => editCode(code.id, { definition: event.target.value })} /></label>
                  <label className="field"><span>포함 / 제외 기준</span><textarea rows={2} value={code.criteria} onChange={(event) => editCode(code.id, { criteria: event.target.value })} /></label>
                  <label className="field"><span>키워드</span><input value={code.keywords.join(", ")} onChange={(event) => editCode(code.id, { keywords: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} /></label>
                  <button type="button" className="text-button danger-text" onClick={() => deleteCode(code.id)}>코드 삭제</button>
                </div></details>)}</div>
              </section>
              <section className="analysis-panel response-create-panel">
                <div className="section-head"><div><span className="eyebrow">TRANSCRIPTS</span><h2>응답 원문 등록</h2></div></div>
                <form className="response-form" onSubmit={addResponse}>
                  <label className="field"><span>참여자 ID</span><select value={responseParticipantId} onChange={(event) => setResponseParticipantId(event.target.value)} required><option value="">선택</option>{study.participants.map((item) => <option key={item.id} value={item.id}>{item.anonymousId} · {item.userType || "유형 미분류"}</option>)}</select></label>
                  <label className="field"><span>조사 질문</span><select value={responsePromptId} onChange={(event) => setResponsePromptId(event.target.value)} required><option value="">선택</option>{study.prompts.map((item) => <option key={item.id} value={item.id}>{item.text}</option>)}</select></label>
                  <label className="field"><span>응답 구분</span><select value={responseType} onChange={(event) => setResponseType(event.target.value as QualitativeResponseType)}>{Object.entries(RESPONSE_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                  <label className="field response-text-field"><span>응답 원문</span><textarea value={responseText} onChange={(event) => setResponseText(event.target.value)} rows={4} placeholder="발화나 관찰 내용을 그대로 기록" required /></label>
                  <button type="submit" className="button primary" disabled={!study.participants.length || !study.prompts.length}>응답 저장</button>
                </form>
              </section>
            </div>}
            <section className="analysis-panel code-frequency-panel">
              <div className="section-head"><div><span className="eyebrow">CODE FREQUENCY & PARTICIPANT COVERAGE</span><h2>코드별 빈도와 참여자 수</h2></div></div>
              {study.codes.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>코드</th><th>코딩 문장 수</th><th>참여자 수</th><th>사용자 유형별 문장 수 / 참여자</th></tr></thead><tbody>{counts.map((count) => {
                const code = study.codes.find((item) => item.id === count.codeId)!;
                return <tr key={code.id}><td><span className="type-tag">{CATEGORY_LABELS[code.category]}</span> {code.name}</td><td><strong className="evidence-count">{count.occurrences}</strong></td><td><strong className="evidence-count">{count.participants}</strong></td><td>{count.byUserType.map((item) => `${item.userType}: ${item.occurrences}회 / ${item.participants}명`).join(" · ") || "—"}</td></tr>;
              })}</tbody></table></div> : <div className="small-empty">먼저 코드북에 코드를 등록하세요.</div>}
              <p className="table-caption">코딩 문장 수는 코드가 부여된 문장 단위의 빈도입니다. 같은 참여자가 여러 문장을 말해도 참여자 수에는 한 번만 계산됩니다. 인터뷰 참여자 수는 전체 모집단을 대표하지 않습니다.</p>
            </section>
            <section className="analysis-panel response-list-panel">
              <div className="section-head"><div><span className="eyebrow">ORIGINAL RESPONSES & ANNOTATIONS</span><h2>응답 · 추출 근거</h2></div>
                <div className="analysis-actions"><label className="search-box"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="응답 / 익명 ID 검색" /></label><select aria-label="응답 유형 필터" value={responseFilter} onChange={(event) => setResponseFilter(event.target.value as "all" | QualitativeResponseType)}><option value="all">모든 응답</option>{Object.entries(RESPONSE_TYPE_LABELS).filter(([value]) => value !== "standard").map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
              </div>
              <div className="qual-response-list">{filteredResponses.map((response) => {
                const participant = study.participants.find((item) => item.id === response.participantId);
                const prompt = study.prompts.find((item) => item.id === response.promptId);
                const annotations = study.annotations.filter((item) => item.responseId === response.id);
                return <article id={`qual-response-${response.id}`} className={`qual-response-card ${focusResponseId === response.id ? "focused" : ""}`} key={response.id}>
                  <div className="response-card-head"><div><strong>{participant?.anonymousId ?? "참여자 없음"}</strong><span>{participant?.userType || "유형 미분류"}</span>{isExample ? <span className={`response-type ${response.responseType}`}>{RESPONSE_TYPE_LABELS[response.responseType]}</span> : <select aria-label="응답 분류" className={`response-type ${response.responseType}`} value={response.responseType} onChange={(event) => update((current) => ({ ...current, responses: current.responses.map((item) => item.id === response.id ? { ...item, responseType: event.target.value as QualitativeResponseType, updatedAt: new Date().toISOString() } : item) }))}>{Object.entries(RESPONSE_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}</div>{!isExample && <button className="text-button danger-text" onClick={() => removeResponse(response.id)}>응답 삭제</button>}</div>
                  <p className="response-question">{prompt?.text ?? "삭제된 질문"}</p>
                  {isExample ? <blockquote>{response.text}</blockquote> : <label className="field response-original"><span>원본 응답</span><textarea rows={4} value={response.text} onChange={(event) => update((current) => ({ ...current, responses: current.responses.map((item) => item.id === response.id ? { ...item, text: event.target.value, updatedAt: new Date().toISOString() } : item) }))} /></label>}
                  <div className="annotation-list">{annotations.map((annotation) => {
                    const linkedEvidence = data.evidence.some((evidence) => evidence.qualitativeResponseId === response.id && evidence.excerpt === annotation.excerpt);
                    return <div className="annotation-card" key={annotation.id}>
                      <p>{annotation.excerpt}</p>
                      <div className="annotation-footer"><div>{annotation.codeIds.map((id) => {
                        const code = study.codes.find((item) => item.id === id);
                        return code ? <span className="code-badge" key={id}>{code.name}</span> : null;
                      })}</div>
                      {study.sourceId && !isExample && <button className="text-button" disabled={linkedEvidence} onClick={() => setCaptureAnnotationId(annotation.id)}>{linkedEvidence ? "Phase 1 근거 등록됨" : "Phase 1 근거로 추출"}</button>}</div>
                      {captureAnnotationId === annotation.id && study.sourceId && <EvidenceCapture initialExcerpt={annotation.excerpt} questions={data.questions} onSave={(excerpt, questionIds) => addEvidence(annotation.id, excerpt, questionIds)} onCancel={() => setCaptureAnnotationId("")} />}
                    </div>;
                  })}</div>
                  {!isExample && <>
                    {annotationResponseId === response.id ? <AnnotationEditor initialExcerpt={response.text} codes={study.codes} onSave={(excerpt, codeIds) => addAnnotation(response.id, excerpt, codeIds)} onCancel={() => setAnnotationResponseId("")} /> : <button className="button small-button" onClick={() => setAnnotationResponseId(response.id)}>＋ 의미 단위 추출 / 코드 지정</button>}
                  </>}
                </article>;
              })}{!filteredResponses.length && <div className="small-empty">조건에 맞는 응답이 없습니다.</div>}</div>
            </section>
          </>}
        </>
      )}
      {!data.qualitativeStudies.length && <div className="small-empty">정성 분석이 없습니다. 제목과 원본 자료를 지정해 분석을 시작하세요.</div>}
      {data.evidence.some((evidence) => evidence.qualitativeResponseId) && <div className="analysis-panel"><div className="section-head"><div><span className="eyebrow">PHASE 1 CONNECTIONS</span><h2>연결된 근거</h2></div></div>{data.evidence.filter((evidence) => evidence.qualitativeResponseId).map((evidence) => <div className="qual-linked-evidence" key={evidence.id}><p>{evidence.excerpt}</p><button className="text-button" onClick={() => {
        const owner = data.qualitativeStudies.find((item) => item.responses.some((response) => response.id === evidence.qualitativeResponseId));
        if (owner) {
          setActiveStudyId(owner.id);
          const responseId = evidence.qualitativeResponseId;
          window.setTimeout(() => document.getElementById(`qual-response-${responseId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
        }
      }}>원본 응답으로 이동 ↗</button></div>)}</div>}
    </>
  );
}
