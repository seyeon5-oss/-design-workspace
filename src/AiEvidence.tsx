import { useState } from "react";
import { createEntity } from "./domain";
import type { Evidence, WorkspaceData } from "./types";
import { extractEvidence, type DraftEvidence, aiAvailable } from "./ai";

export default function AiEvidence({ data, onAdd, onClose }: {
  data: WorkspaceData;
  onAdd: (evidence: Evidence[]) => void;
  onClose: () => void;
}) {
  const [sourceId, setSourceId] = useState(data.sources[data.sources.length - 1]?.id ?? "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<DraftEvidence[]>([]);
  const [saved, setSaved] = useState<number[]>([]);
  const source = data.sources.find((item) => item.id === sourceId);
  const usingSummary = !text.trim();

  async function run() {
    if (!source) return;
    if (!aiAvailable()) {
      setError("먼저 위쪽 ✨ AI 도우미 → 설정에서 키를 넣어 주세요.");
      return;
    }
    const body = text.trim() || source.summary.trim();
    if (body.length < 20) {
      setError("이 자료에는 요약이 거의 없어요. 원문을 아래 칸에 붙여 넣어 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    setDrafts([]);
    setSaved([]);
    try {
      setDrafts(await extractEvidence(body, source.title, data.questions.map((question) => question.title)));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "근거 뽑기에 실패했어요.");
    } finally {
      setBusy(false);
    }
  }

  function toEvidence(draft: DraftEvidence): Evidence {
    return createEntity({
      sourceId,
      excerpt: draft.excerpt,
      page: draft.page,
      value: draft.value,
      unit: draft.unit,
      questionIds: draft.questionIndexes.map((index) => data.questions[index - 1]?.id).filter((id): id is string => !!id),
      qualitativeResponseId: null,
    });
  }

  function addOne(index: number) {
    onAdd([toEvidence(drafts[index])]);
    setSaved((current) => [...current, index]);
  }

  function addAll() {
    const rest = drafts.map((draft, index) => ({ draft, index })).filter(({ index, draft }) => !saved.includes(index) && draft.exact);
    if (!rest.length) return;
    onAdd(rest.map(({ draft }) => toEvidence(draft)));
    setSaved((current) => [...current, ...rest.map(({ index }) => index)]);
  }

  return (
    <section className="ai-question-box">
      <div className="ai-question-head">
        <strong>✨ AI로 근거 뽑기</strong>
        <button className="icon-button" onClick={onClose} aria-label="닫기">×</button>
      </div>
      {!data.sources.length ? (
        <p className="ai-note">먼저 <b>자료 모음</b>에 자료를 하나 등록해 주세요.</p>
      ) : (
        <>
          <label className="field"><span>어떤 자료에서 뽑을까요?</span>
            <select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
              {data.sources.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>
          <label className="field"><span>원문 붙여 넣기 (비워 두면 저장한 요약에서 뽑아요)</span>
            <textarea rows={4} value={text} onChange={(event) => setText(event.target.value)} placeholder="원문을 붙여 넣으면 더 정확해요" />
          </label>
          {usingSummary && source && <p className="ai-note">지금은 이 자료의 <b>요약</b>에서 뽑아요. 요약은 세연님이 정리한 글이라, 논문·보고서에 인용하려면 원문 문장을 붙여 넣는 게 좋아요.</p>}
          <div className="ai-actions"><button className="button primary" onClick={() => void run()} disabled={busy || !sourceId}>{busy ? "뽑는 중…" : "근거 뽑기"}</button></div>
        </>
      )}
      {error && <p className="ai-error" role="alert">{error}</p>}
      {drafts.length > 0 && (
        <div className="ai-question-list">
          <div className="ai-results-head">
            <span>근거 후보 {drafts.length}개</span>
            <button className="button small-button" onClick={addAll} disabled={drafts.every((draft, index) => saved.includes(index) || !draft.exact)}>원문과 같은 것 모두 저장</button>
          </div>
          {drafts.map((draft, index) => (
            <article className="ai-q-card" key={`${index}-${draft.excerpt.slice(0, 20)}`}>
              <div className="ai-q-step">{draft.exact ? <span className="ai-ok">✓ 원문 그대로</span> : <span className="ai-bad">⚠ 원문과 달라요</span>}{draft.value && <em className="ai-value">{draft.value}{draft.unit}</em>}</div>
              <strong>“{draft.excerpt}”</strong>
              {draft.why && <p className="ai-critique"><b>판단</b> {draft.why}</p>}
              {draft.questionIndexes.length > 0 && <small className="ai-note">관련 질문: {draft.questionIndexes.map((number) => data.questions[number - 1]?.title).filter(Boolean).join(" / ")}</small>}
              <div className="ai-card-actions">
                <span>{!draft.exact && <small className="ai-note">AI가 문장을 바꿨을 수 있어요. 원문을 확인하고 저장하세요.</small>}</span>
                {saved.includes(index) ? <span className="ai-ok">✓ 저장됨</span> : <button className="text-button" onClick={() => addOne(index)}>근거로 저장</button>}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
