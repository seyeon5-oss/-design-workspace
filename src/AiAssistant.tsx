import { useState, type FormEvent } from "react";
import type { WorkspaceData } from "./types";
import {
  DEFAULT_MODEL,
  ask,
  askPrompt,
  searchPlanPrompt,
  SEARCH_SITES,
  getApiKey,
  getModel,
  cleanKey,
  looksLikeKey,
  parseSearchPlans,
  projectContext,
  setApiKey,
  setModel,
  type AiReply,
  type SearchPlan,
} from "./ai";

type Tab = "find" | "ask" | "settings";

export default function AiAssistant({ data, onClose }: {
  data: WorkspaceData;
  onClose: () => void;
}) {
  const [hasKey, setHasKey] = useState(() => !!getApiKey());
  const [tab, setTab] = useState<Tab>(() => (getApiKey() ? "find" : "settings"));
  const [keyDraft, setKeyDraft] = useState("");
  const [modelDraft, setModelDraft] = useState(() => getModel());
  const [topic, setTopic] = useState(() => data.candidates[0]?.title ?? "");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [plans, setPlans] = useState<SearchPlan[]>([]);
  const [copied, setCopied] = useState("");
  const [reply, setReply] = useState<AiReply | null>(null);

  function saveSettings(event: FormEvent) {
    event.preventDefault();
    if (keyDraft.trim()) {
      if (!looksLikeKey(cleanKey(keyDraft)) || /[^\sA-Za-z0-9._-]/.test(keyDraft.trim())) {
        setError("키가 아닌 글자가 섞여 있어요. Google AI Studio에서 '키 복사'를 다시 누르고 붙여 넣어 주세요.");
        return;
      }
      setError("");
      setApiKey(keyDraft);
    }
    setModel(modelDraft || DEFAULT_MODEL);
    setKeyDraft("");
    const ok = !!getApiKey();
    setHasKey(ok);
    if (ok) setTab("find");
  }

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "AI 요청에 실패했어요.");
    } finally {
      setBusy(false);
    }
  }

  function findSources(event: FormEvent) {
    event.preventDefault();
    if (!topic.trim()) return;
    void run(async () => {
      setPlans([]);
      const result = await ask(searchPlanPrompt(topic.trim(), projectContext(data)), false, 0.3);
      const items = parseSearchPlans(result);
      if (!items.length) throw new Error("검색 계획을 정리하지 못했어요. 주제를 조금 바꿔서 다시 해 주세요.");
      setPlans(items);
    });
  }

  function copy(keyword: string) {
    void navigator.clipboard?.writeText(keyword).then(() => setCopied(keyword)).catch(() => undefined);
  }

  function askQuestion(event: FormEvent) {
    event.preventDefault();
    if (!question.trim()) return;
    void run(async () => {
      setReply(null);
      setReply(await ask(askPrompt(question.trim(), projectContext(data)), true));
    });
  }

  return (
    <aside className="ai-panel" role="dialog" aria-label="AI 도우미">
      <div className="ai-head">
        <strong>✨ AI 도우미</strong>
        <button className="icon-button" onClick={onClose} aria-label="닫기">×</button>
      </div>
      <div className="ai-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "find"} className={tab === "find" ? "active" : ""} disabled={!hasKey} onClick={() => setTab("find")}>자료 찾기</button>
        <button role="tab" aria-selected={tab === "ask"} className={tab === "ask" ? "active" : ""} disabled={!hasKey} onClick={() => setTab("ask")}>물어보기</button>
        <button role="tab" aria-selected={tab === "settings"} className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}>설정</button>
      </div>

      <div className="ai-body">
        {tab === "settings" && (
          <form onSubmit={saveSettings} className="ai-form">
            <p className="ai-guide">구글 무료 AI 키가 필요해요. 처음 한 번만 넣으면 돼요.</p>
            <ol className="ai-steps">
              <li><a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio ↗</a>를 열고 구글로 로그인</li>
              <li><b>Create API key</b> 누르기</li>
              <li>나온 키를 복사해서 아래에 붙여 넣기</li>
            </ol>
            <label className="field"><span>API 키 {hasKey && <em className="ai-ok">✓ 저장돼 있음</em>}</span>
              <input type="password" autoComplete="off" value={keyDraft} onChange={(event) => setKeyDraft(event.target.value)} placeholder={hasKey ? "바꿀 때만 새로 붙여 넣기" : "복사한 키를 Ctrl+V로 붙여 넣기"} />
            </label>
            <details className="more-fields">
              <summary>더 보기 <small>모델 이름</small></summary>
              <label className="field"><span>모델 이름</span><input value={modelDraft} onChange={(event) => setModelDraft(event.target.value)} /></label>
            </details>
            <p className="ai-note">키는 이 노트북 브라우저에만 저장돼요. 무료라서 1분에 몇 번까지만 쓸 수 있어요.</p>
            <div className="ai-actions">
              {hasKey && <button type="button" className="text-button danger-text" onClick={() => { setApiKey(""); setHasKey(false); }}>키 지우기</button>}
              <button className="button primary" type="submit">저장</button>
            </div>
          </form>
        )}

        {tab === "find" && (
          <>
            <form onSubmit={findSources} className="ai-form">
              <label className="field"><span>어떤 주제의 자료가 필요해요?</span>
                <input value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="예: 1인 가구 청년의 사회적 고립" />
              </label>
              <button className="button primary" type="submit" disabled={busy || !topic.trim()}>{busy ? "정리 중…" : "어디서 찾을지 알려줘"}</button>
              <p className="ai-note">AI가 자료를 지어내지 않도록, <b>무엇을 · 어디서 · 어떤 검색어로</b> 찾을지만 알려 줘요. 링크를 누르면 그 사이트 검색 결과가 열려요.</p>
            </form>
            {plans.length > 0 && (
              <div className="ai-results">
                <div className="ai-results-head"><span>찾아볼 자료 {plans.length}개</span></div>
                {plans.map((plan, index) => {
                  const site = SEARCH_SITES[plan.site];
                  return (
                    <article className="ai-card" key={`${plan.keyword}-${index}`}>
                      <div className="ai-card-top"><span className="type-tag">{site.kind}</span><small>{site.name}</small></div>
                      {plan.need && <strong>{plan.need}</strong>}
                      <p>검색어: <b>{plan.keyword}</b></p>
                      {plan.tip && <p className="ai-tip">⚠ {plan.tip}</p>}
                      <div className="ai-card-actions">
                        <a href={site.url(plan.keyword)} target="_blank" rel="noreferrer">{site.name}에서 검색 ↗</a>
                        <button className="text-button" type="button" onClick={() => copy(plan.keyword)}>{copied === plan.keyword ? "✓ 복사됨" : "검색어 복사"}</button>
                      </div>
                    </article>
                  );
                })}
                <p className="ai-note">좋은 자료를 찾으면 <b>자료 모음 → ＋ 자료 등록</b>에 넣어 주세요. 등록한 뒤 <b>✨ AI 검토</b>로 믿을 만한지 따져 볼 수 있어요.</p>
              </div>
            )}
          </>
        )}

        {tab === "ask" && (
          <>
            <form onSubmit={askQuestion} className="ai-form">
              <label className="field"><span>무엇이 궁금해요?</span>
                <textarea rows={3} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="예: 이 주제로 어떤 공간을 제안할 수 있을까?" />
              </label>
              <button className="button primary" type="submit" disabled={busy || !question.trim()}>{busy ? "생각 중…" : "물어보기"}</button>
            </form>
            {reply && (
              <div className="ai-reply">
                <p>{reply.text}</p>
                {reply.links.length > 0 && (
                  <ul className="ai-links">{reply.links.slice(0, 6).map((link) => <li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.title} ↗</a></li>)}</ul>
                )}
              </div>
            )}
          </>
        )}

        {error && <p className="ai-error" role="alert">{error}</p>}
      </div>
    </aside>
  );
}
