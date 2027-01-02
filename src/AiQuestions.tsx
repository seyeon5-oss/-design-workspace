import { useState } from "react";
import { createEntity, evaluateCandidate } from "./domain";
import type { ResearchQuestion, WorkspaceData } from "./types";
import { generateQuestions, type DraftQuestion, aiAvailable } from "./ai";

function toQuestion(draft: DraftQuestion, candidateId: string): ResearchQuestion {
  return createEntity({
    title: draft.title,
    topicIds: [candidateId],
    hypothesis: draft.hypothesis,
    verify: draft.verify,
    requiredMaterials: draft.requiredMaterials,
    methods: draft.methods,
    falsificationMaterials: draft.falsificationMaterials,
    status: "unverified" as const,
    additionalResearch: draft.critique ? `[AI 비판] ${draft.critique}` : "",
  });
}

export default function AiQuestions({ data, onAdd, onClose }: {
  data: WorkspaceData;
  onAdd: (questions: ResearchQuestion[]) => void;
  onClose: () => void;
}) {
  const ranked = [...data.candidates].sort((a, b) => (evaluateCandidate(b, data.criteria).score ?? -1) - (evaluateCandidate(a, data.criteria).score ?? -1));
  const [candidateId, setCandidateId] = useState(ranked[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<DraftQuestion[]>([]);
  const [saved, setSaved] = useState<string[]>([]);

  async function run() {
    const candidate = data.candidates.find((item) => item.id === candidateId);
    if (!candidate) return;
    if (!aiAvailable()) {
      setError("먼저 위쪽 ✨ AI 도우미 → 설정에서 키를 넣어 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    setDrafts([]);
    setSaved([]);
    try {
      const existing = data.questions.filter((question) => question.topicIds.includes(candidate.id)).map((question) => question.title);
      setDrafts(await generateQuestions(candidate, existing));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "질문 뽑기에 실패했어요.");
    } finally {
      setBusy(false);
    }
  }

  function addOne(draft: DraftQuestion) {
    onAdd([toQuestion(draft, candidateId)]);
    setSaved((current) => [...current, draft.title]);
  }

  function addAll() {
    const rest = drafts.filter((draft) => !saved.includes(draft.title));
    if (!rest.length) return;
    onAdd(rest.map((draft) => toQuestion(draft, candidateId)));
    setSaved(drafts.map((draft) => draft.title));
  }

  return (
    <section className="ai-question-box">
      <div className="ai-question-head">
        <strong>✨ AI로 조사 질문 뽑기</strong>
        <button className="icon-button" onClick={onClose} aria-label="닫기">×</button>
      </div>
      {!data.candidates.length ? (
        <p className="ai-note">먼저 <b>사회문제 고르기</b>에서 문제를 하나 적어 주세요.</p>
      ) : (
        <div className="ai-question-form">
          <label className="field"><span>어떤 문제로 질문을 뽑을까요?</span>
            <select value={candidateId} onChange={(event) => setCandidateId(event.target.value)}>
              {ranked.map((candidate) => {
                const score = evaluateCandidate(candidate, data.criteria).score;
                return <option key={candidate.id} value={candidate.id}>{candidate.title}{score === null ? "" : ` (${score.toFixed(2)}점)`}</option>;
              })}
            </select>
          </label>
          <button className="button primary" onClick={() => void run()} disabled={busy || !candidateId}>{busy ? "뽑는 중…" : "단계별로 질문 뽑기"}</button>
        </div>
      )}
      <p className="ai-note">실태 → 원인 → 사용자 → 공간 → 기존 사례 순서로 하나씩, 약점까지 비판해서 뽑아요.</p>
      {error && <p className="ai-error" role="alert">{error}</p>}
      {drafts.length > 0 && (
        <div className="ai-question-list">
          <div className="ai-results-head">
            <span>{drafts.length}개 뽑았어요</span>
            <button className="button small-button" onClick={addAll} disabled={saved.length === drafts.length}>모두 질문으로 저장</button>
          </div>
          {drafts.map((draft, index) => (
            <article className="ai-q-card" key={draft.title}>
              <div className="ai-q-step"><span>{index + 1}</span>{draft.step || `${index + 1}단계`}</div>
              <strong>{draft.title}</strong>
              <dl>
                {draft.hypothesis && <><dt>가설</dt><dd>{draft.hypothesis}</dd></>}
                {draft.requiredMaterials && <><dt>필요한 자료</dt><dd>{draft.requiredMaterials}</dd></>}
                {draft.methods && <><dt>조사 방법</dt><dd>{draft.methods}</dd></>}
                {draft.falsificationMaterials && <><dt>가설이 틀렸다는 증거</dt><dd>{draft.falsificationMaterials}</dd></>}
              </dl>
              {draft.critique && <p className="ai-critique"><b>⚠ 비판</b> {draft.critique}</p>}
              <div className="ai-card-actions">
                <span />
                {saved.includes(draft.title) ? <span className="ai-ok">✓ 저장됨</span> : <button className="text-button" onClick={() => addOne(draft)}>질문으로 저장</button>}
              </div>
            </article>
          ))}
          <p className="ai-note">저장하면 "미검증" 상태로 들어가고, 비판은 <b>추가 조사</b> 칸에 남아요.</p>
        </div>
      )}
    </section>
  );
}
