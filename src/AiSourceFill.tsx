import { useState } from "react";
import { createEntity } from "./domain";
import type { Source, WorkspaceData } from "./types";
import { extractSource, type ExtractedSource, aiAvailable } from "./ai";

export default function AiSourceFill({ data, onSave, onClose }: {
  data: WorkspaceData;
  onSave: (source: Source) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ExtractedSource | null>(null);
  const [questionIds, setQuestionIds] = useState<string[]>([]);

  async function run() {
    if (!aiAvailable()) {
      setError("먼저 위쪽 ✨ AI 도우미 → 설정에서 키를 넣어 주세요.");
      return;
    }
    if (text.trim().length < 80) {
      setError("원문을 조금 더 길게 붙여 넣어 주세요. 기사나 논문 본문을 통째로 복사하면 돼요.");
      return;
    }
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await extractSource(text.trim(), url.trim(), data.questions.map((question) => question.title)));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "정리에 실패했어요.");
    } finally {
      setBusy(false);
    }
  }

  function set<K extends keyof ExtractedSource>(key: K, value: ExtractedSource[K]) {
    setResult((current) => (current ? { ...current, [key]: value } : current));
  }

  function save() {
    if (!result || !result.title.trim()) {
      setError("제목이 비어 있어요. 제목을 적어 주세요.");
      return;
    }
    const summary = [result.summary, ...result.keyNumbers.map((line) => `• ${line}`)].filter(Boolean).join("\n");
    onSave(createEntity({
      title: result.title.trim(),
      type: result.type,
      author: result.author,
      publisher: result.publisher,
      publishedAt: result.publishedAt,
      url: /^https?:\/\//.test(url.trim()) ? url.trim() : "",
      doi: "",
      subject: "",
      region: result.region,
      studyPeriod: result.studyPeriod,
      sampleSize: result.sampleSize,
      method: result.method,
      summary,
      verification: "unchecked" as const,
      limitations: "",
      questionIds,
    }));
    setText("");
    setUrl("");
    setResult(null);
    setQuestionIds([]);
  }

  const fields: [keyof ExtractedSource, string][] = [
    ["title", "제목"], ["author", "저자"], ["publisher", "발행 기관"], ["publishedAt", "발행일"],
    ["region", "지역"], ["studyPeriod", "조사 기간"], ["sampleSize", "표본 수"], ["method", "조사 방법"],
  ];

  return (
    <section className="ai-question-box">
      <div className="ai-question-head">
        <strong>✨ AI로 자료 등록</strong>
        <button className="icon-button" onClick={onClose} aria-label="닫기">×</button>
      </div>
      <p className="ai-note">기사·논문·보고서 내용을 <b>Ctrl+A → Ctrl+C</b>로 복사해서 붙여 넣으면, AI가 칸을 채워 줘요. 붙여 넣은 글에 없는 내용은 빈칸으로 둬요.</p>
      <label className="field"><span>주소 (있으면)</span><input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://..." /></label>
      <label className="field"><span>원문 붙여 넣기</span><textarea rows={6} value={text} onChange={(event) => setText(event.target.value)} placeholder="여기에 본문을 붙여 넣어 주세요" /></label>
      <div className="ai-actions"><button className="button primary" onClick={() => void run()} disabled={busy || !text.trim()}>{busy ? "정리 중…" : "칸 채우기"}</button></div>
      {error && <p className="ai-error" role="alert">{error}</p>}
      {result && (
        <div className="ai-fill-result">
          <p className="ai-note">맞는지 확인하고, 틀린 칸은 고친 다음 저장하세요.</p>
          <div className="ai-fill-grid">
            <label className="field"><span>유형</span>
              <select value={result.type} onChange={(event) => set("type", event.target.value as ExtractedSource["type"])}>
                {["논문", "기사", "통계", "보고서", "인터뷰", "설문", "현장 조사", "공간 사례"].map((type) => <option key={type}>{type}</option>)}
              </select>
            </label>
            {fields.map(([key, label]) => (
              <label className="field" key={key}><span>{label}</span>
                <input value={result[key] as string} onChange={(event) => set(key, event.target.value as never)} placeholder="원문에 없음" />
              </label>
            ))}
          </div>
          <label className="field"><span>요약</span><textarea rows={3} value={result.summary} onChange={(event) => set("summary", event.target.value)} /></label>
          {result.keyNumbers.length > 0 && <div className="ai-numbers"><b>원문 속 중요한 숫자</b><ul>{result.keyNumbers.map((line) => <li key={line}>{line}</li>)}</ul></div>}
          {data.questions.length > 0 && (
            <fieldset className="ai-fill-questions"><legend>연결할 조사 질문</legend>
              {data.questions.map((question) => (
                <label key={question.id}><input type="checkbox" checked={questionIds.includes(question.id)} onChange={(event) => setQuestionIds((current) => event.target.checked ? [...current, question.id] : current.filter((id) => id !== question.id))} />{question.title}</label>
              ))}
            </fieldset>
          )}
          <div className="ai-actions"><button className="button primary" onClick={save}>자료로 저장</button></div>
        </div>
      )}
    </section>
  );
}
