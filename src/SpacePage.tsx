import { useState } from "react";
import { createEntity } from "./domain";
import type { DesignConcept, PaletteColor, SpaceRoom, SpaceZone, StyleReference, WorkspaceData } from "./types";
import { CRITIC, aiJson, aiJsonWithLinks, asIndexes, asList, asText } from "./ai";
import { DraftPanel, problemLine, type Draft, type Line } from "./AiStagePanel";
import { insideClaude, saveFile } from "./claudeHost";
import { svgToPngBlob } from "./reportExport";
import { confirmAction } from "./dialog";

type Update = (updater: (current: WorkspaceData) => WorkspaceData) => void;
type Go = (module: "program" | "concept" | "style") => void;
const NOW = () => new Date().toISOString();

const ZONES: Record<SpaceZone, { label: string; color: string }> = {
  public: { label: "공용", color: "#4f6d8f" },
  semi: { label: "반공용", color: "#7d8f6a" },
  private: { label: "개인", color: "#a0785a" },
  service: { label: "지원", color: "#8a8a8a" },
};

function esc(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function Heading({ index, eyebrow, title, text, count, unit }: { index: string; eyebrow: string; title: string; text: string; count: number; unit: string }) {
  return <div className="page-heading"><div className="heading-index">{index}</div><div className="heading-main"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{text}</p></div><div className="heading-count"><strong>{String(count).padStart(2, "0")}</strong><span>{unit}</span></div></div>;
}

interface Step { label: string; done: boolean; hint: string; action?: { label: string; run: () => void } }

function Steps({ steps }: { steps: Step[] }) {
  const current = steps.findIndex((step) => !step.done);
  const now = current === -1 ? steps.length - 1 : current;
  const step = steps[now];
  return (
    <section className="space-steps" aria-label="이 화면 순서">
      <ol>
        {steps.map((item, index) => <li key={item.label} className={item.done ? "done" : index === now ? "now" : ""}>
          <span className="step-num">{item.done ? "✓" : index + 1}</span><span>{item.label}</span>
        </li>)}
      </ol>
      <div className="space-steps-now">
        <p><b>지금 할 일</b> {current === -1 ? "다 했어요! " : ""}{step.hint}</p>
        {step.action && <button className="button primary" onClick={step.action.run}>{step.action.label}</button>}
      </div>
    </section>
  );
}

function openAi() {
  const button = document.querySelector<HTMLButtonElement>(".ai-entry-row .ai-open");
  if (button) { button.click(); window.setTimeout(() => document.querySelector(".ai-question-box")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }
  else document.querySelector(".ai-question-box")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function pick(list: string[], id: string, on: boolean) {
  return on ? [...list, id] : list.filter((item) => item !== id);
}

function insightList(data: WorkspaceData, limit = 20) {
  return data.insights.slice(0, limit).map((item, index) => `${index + 1}. ${item.title} — 관찰: ${item.observation.slice(0, 120)} / 해석: ${item.interpretation.slice(0, 120)}`).join("\n");
}

// ---------------- 공간 프로그램 ----------------

function BubbleDiagram({ rooms }: { rooms: SpaceRoom[] }) {
  const order: SpaceZone[] = ["public", "semi", "private", "service"];
  const used = order.filter((zone) => rooms.some((room) => room.zone === zone));
  const width = 880;
  const column = width / Math.max(used.length, 1);
  const maxArea = Math.max(...rooms.map((room) => room.area ?? 10), 10);
  const pos = new Map<string, { x: number; y: number; r: number }>();
  let height = 200;
  used.forEach((zone, zoneIndex) => {
    let y = 120 + (zoneIndex % 2) * 40;
    rooms.filter((room) => room.zone === zone).forEach((room) => {
      const r = 22 + 38 * Math.sqrt((room.area ?? 10) / maxArea);
      y += r;
      pos.set(room.id, { x: column * zoneIndex + column / 2, y, r });
      y += r + 18;
    });
    height = Math.max(height, y + 10);
  });
  const lines = rooms.flatMap((room) => room.adjacentIds.filter((id) => id > room.id || !rooms.find((other) => other.id === id)?.adjacentIds.includes(room.id)).map((id) => [room.id, id] as const));
  return (
    <svg className="bubble-diagram" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="실 관계 다이어그램">
      {used.map((zone, index) => <text key={zone} x={column * index + column / 2} y={32} textAnchor="middle" className="bubble-zone">{ZONES[zone].label}</text>)}
      {lines.map(([a, b]) => {
        const p = pos.get(a); const q = pos.get(b);
        if (!p || !q) return null;
        const skip = Math.max(0, Math.round(Math.abs(q.x - p.x) / column) - 1);
        const mx = (p.x + q.x) / 2; const my = (p.y + q.y) / 2 - (skip ? 70 * skip + Math.max(p.r, q.r) : 0);
        return <path key={`${a}-${b}`} d={`M${p.x},${p.y} Q${mx},${my} ${q.x},${q.y}`} fill="none" stroke="#202b43" strokeWidth={1.5} />;
      })}
      {rooms.map((room) => { const p = pos.get(room.id); if (!p) return null; return <g key={room.id}>
        <circle cx={p.x} cy={p.y} r={p.r} fill="#ffffff" stroke={ZONES[room.zone].color} strokeWidth={2} />
        <text x={p.x} y={p.y - 2} textAnchor="middle" className="bubble-name">{room.name.slice(0, 10)}</text>
        {room.area !== null && <text x={p.x} y={p.y + 15} textAnchor="middle" className="bubble-area">{room.area}㎡</text>}
      </g>; })}
    </svg>
  );
}

function ProgramPage({ data, updateData, isExample, onGo }: { data: WorkspaceData; updateData: Update; isExample: boolean; onGo: Go }) {
  const [selectedId, setSelectedId] = useState("");
  const rooms = data.spaceRooms;
  const selected = rooms.find((room) => room.id === selectedId) ?? rooms[0];
  const total = rooms.reduce((sum, room) => sum + (room.area ?? 0), 0);
  const weak = (room: SpaceRoom) => room.area === null || (!room.insightIds.length && !room.requirementIds.length);
  const firstWeak = rooms.find(weak);
  const steps: Step[] = [
    data.briefRequirements.length + data.spatialOpportunities.length + data.insights.length > 0
      ? { label: "실 목록 만들기", done: rooms.length > 0, hint: "AI에게 실 목록 초안을 받아요. 버튼을 누르고 → '초안 만들기' → 마음에 들면 '모두 추가'.", action: { label: "✨ AI 초안 받기", run: openAi } }
      : { label: "실 목록 만들기", done: rooms.length > 0, hint: "AI 초안은 인사이트나 공간 기회가 있어야 받을 수 있어요. 지금은 '＋ 실 추가'로 직접 적거나, 분석하기 → 인사이트부터 만들어요.", action: { label: "＋ 실 직접 추가", run: add } },
    { label: "면적·근거 채우기", done: rooms.length > 0 && !firstWeak, hint: `⚠ 표시된 실${firstWeak ? `(${firstWeak.name})` : ""}을 눌러 면적을 넣고, 근거 인사이트에 체크해요.`, action: firstWeak ? { label: `'${firstWeak.name}' 고치기`, run: () => { setSelectedId(firstWeak.id); window.setTimeout(() => document.querySelector(".space-detail")?.scrollIntoView({ behavior: "smooth" }), 50); } } : undefined },
    { label: "콘셉트로 넘어가기", done: false, hint: "실이 정리됐으면 콘셉트를 만들어요.", action: { label: "콘셉트 · 모티브로 →", run: () => onGo("concept") } },
  ];

  function patch(id: string, change: Partial<SpaceRoom>) {
    updateData((current) => ({ ...current, spaceRooms: current.spaceRooms.map((room) => room.id === id ? { ...room, ...change, updatedAt: NOW() } : room) }));
  }
  function setAdjacent(room: SpaceRoom, otherId: string, on: boolean) {
    updateData((current) => ({ ...current, spaceRooms: current.spaceRooms.map((item) => {
      if (item.id === room.id) return { ...item, adjacentIds: pick(item.adjacentIds.filter((id) => id !== otherId), otherId, on), updatedAt: NOW() };
      if (item.id === otherId) return { ...item, adjacentIds: pick(item.adjacentIds.filter((id) => id !== room.id), room.id, on), updatedAt: NOW() };
      return item;
    }) }));
  }
  function add() {
    const room = createEntity<Omit<SpaceRoom, "id" | "createdAt" | "updatedAt">>({ name: "새 실", zone: "public", area: null, capacity: "", activities: "", rationale: "", requirementIds: [], insightIds: [], adjacentIds: [] });
    updateData((current) => ({ ...current, spaceRooms: [...current.spaceRooms, room] }));
    setSelectedId(room.id);
  }
  function remove(room: SpaceRoom) {
    if (!confirmAction(`'${room.name}' 실을 지울까요?`)) return;
    updateData((current) => ({ ...current, spaceRooms: current.spaceRooms.filter((item) => item.id !== room.id).map((item) => ({ ...item, adjacentIds: item.adjacentIds.filter((id) => id !== room.id) })) }));
    setSelectedId("");
  }

  return <>
    <Heading index="16" eyebrow="공간 프로그램" title="필요한 실과 면적을 근거와 함께 정해요" text="실마다 왜 필요한지(근거 인사이트·브리프)를 남겨야 심사에서 '이 실은 왜 있냐'에 답할 수 있어요." count={rooms.length} unit="개 실" />
    {!isExample && <Steps steps={steps} />}
    {!isExample && <DraftPanel title="AI 공간 프로그램 초안" hint="브리프 요구사항·공간 기회·인사이트를 보고 실 목록, 면적, 인접 관계를 제안해요. 면적은 법규·인체치수로 꼭 다시 확인하세요."
      canRun={data.briefRequirements.length + data.spatialOpportunities.length + data.insights.length > 0} emptyNote={<>브리프 요구사항, 공간 기회, 인사이트 중 하나는 있어야 해요.</>} runLabel="초안 만들기"
      run={async () => {
        const raw = await aiJson([CRITIC, problemLine(data),
          data.briefRequirements.length ? `브리프 요구사항:\n${data.briefRequirements.slice(0, 20).map((item) => `${item.code} ${item.title}: ${item.description.slice(0, 100)}`).join("\n")}` : "",
          data.spatialOpportunities.length ? `공간 기회:\n${data.spatialOpportunities.slice(0, 10).map((item) => `- ${item.problemSpace} / 프로그램: ${item.potentialPrograms} / 필요: ${item.unmetNeed}`).join("\n")}` : "",
          data.insights.length ? `인사이트:\n${insightList(data)}` : "",
          "실 목록을 6~12개 제안해. 근거 없는 실은 만들지 마. zone은 public|semi|private|service. area는 ㎡ 숫자(한국 실내 기준 일반적인 값, 인원과 가구를 고려). capacity는 인원. insightIndexes는 근거 인사이트 번호. adjacent는 가까워야 할 다른 실 이름. rationale은 이 실이 필요한 이유와 근거.",
          '아래 JSON만 출력: {"rooms":[{"name":"","zone":"public","area":20,"capacity":"4명","activities":"","rationale":"","insightIndexes":[1],"adjacent":[""]}],"critique":"이 프로그램의 약점(면적 근거, 빠진 실, 과한 실)"}'].filter(Boolean).join("\n"), "object") as Record<string, unknown>;
        const list = (Array.isArray(raw.rooms) ? raw.rooms : []).map((item) => item && typeof item === "object" ? item as Record<string, unknown> : {});
        const drafts: Draft[] = list.map((item) => {
          const zone = (Object.keys(ZONES) as SpaceZone[]).find((key) => key === asText(item.zone)) ?? "public";
          const area = typeof item.area === "number" && item.area > 0 ? Math.round(item.area) : null;
          return { heading: asText(item.name), badge: `${ZONES[zone].label}${area ? ` · ${area}㎡` : ""}`,
            lines: [["인원", asText(item.capacity)], ["활동", asText(item.activities)], ["필요한 이유", asText(item.rationale)], ["가까워야 할 실", asList(item.adjacent).join(", ")]] as Line[],
            payload: { zone, area, insight: asIndexes(item.insightIndexes, data.insights.length), adjacent: asList(item.adjacent) } };
        }).filter((draft) => draft.heading);
        if (drafts.length && asText(raw.critique)) drafts[0] = { ...drafts[0], critique: `전체 프로그램: ${asText(raw.critique)}` };
        return drafts;
      }}
      saveAllLabel="이 실들을 모두 추가"
      onSaveAll={(drafts) => updateData((current) => {
        const made = drafts.map((draft) => {
          const info = draft.payload as { zone: SpaceZone; area: number | null; insight: number[]; adjacent: string[] };
          const get = (label: string) => draft.lines.find(([name]) => name === label)?.[1] ?? "";
          return { info, room: createEntity<Omit<SpaceRoom, "id" | "createdAt" | "updatedAt">>({ name: draft.heading, zone: info.zone, area: info.area, capacity: get("인원"), activities: get("활동"), rationale: `[AI 초안] ${get("필요한 이유")}`, requirementIds: [], insightIds: info.insight.map((number) => current.insights[number - 1]?.id).filter((id): id is string => !!id), adjacentIds: [] }) };
        });
        const all = [...current.spaceRooms, ...made.map((item) => item.room)];
        const byName = new Map(all.map((room) => [room.name.trim(), room.id]));
        const links = new Map<string, Set<string>>();
        const link = (a: string, b: string) => { if (a === b) return; (links.get(a) ?? links.set(a, new Set()).get(a)!).add(b); (links.get(b) ?? links.set(b, new Set()).get(b)!).add(a); };
        made.forEach(({ info, room }) => info.adjacent.forEach((name) => { const id = byName.get(name.trim()); if (id) link(room.id, id); }));
        return { ...current, spaceRooms: all.map((room) => links.has(room.id) ? { ...room, adjacentIds: [...new Set([...room.adjacentIds, ...links.get(room.id)!])] } : room) };
      })} />}

    {!isExample && <div className="toolbar"><div className="toolbar-note"><span className="tiny-square" />합계 {total}㎡ · 면적 미입력 {rooms.filter((room) => room.area === null).length}개</div><button className="button primary" onClick={add}>＋ 실 추가</button></div>}
    {rooms.length > 0 && <section className="analysis-panel"><div className="section-head"><div><h2>실 관계 다이어그램</h2></div><small className="muted-note">선: 가까워야 할 실</small></div><BubbleDiagram rooms={rooms} /></section>}
    <div className="counterargument-layout">
      <section className="analysis-panel">
        <div className="section-head"><div><h2>실 목록</h2></div><span className="count-chip">{rooms.length}</span></div>
        {rooms.length ? <div className="counterargument-list">{rooms.map((room) => <button key={room.id} className={`counterargument-item ${selected?.id === room.id ? "selected" : ""}`} onClick={() => setSelectedId(room.id)}>
          <strong>{weak(room) ? "⚠ " : ""}{room.name}</strong><span>{ZONES[room.zone].label} · {room.area ?? "?"}㎡ · {room.capacity || "인원 미입력"}</span><small>근거 인사이트 {room.insightIds.length}개 · 인접 {room.adjacentIds.length}개</small>
        </button>)}</div> : <p className="small-empty">아직 실이 없어요. AI 초안을 받거나 직접 추가해 주세요.</p>}
      </section>
      {selected && <section className="analysis-panel space-detail">
        <div className="section-head"><div><h2>{selected.name}</h2></div>{!isExample && <button className="text-button danger-text" onClick={() => remove(selected)}>삭제</button>}</div>
        <fieldset disabled={isExample} className="space-form">
          <label className="field"><span>실 이름</span><input value={selected.name} onChange={(event) => patch(selected.id, { name: event.target.value })} /></label>
          <label className="field"><span>구역</span><select value={selected.zone} onChange={(event) => patch(selected.id, { zone: event.target.value as SpaceZone })}>{(Object.keys(ZONES) as SpaceZone[]).map((zone) => <option key={zone} value={zone}>{ZONES[zone].label}</option>)}</select></label>
          <label className="field"><span>면적 (㎡)</span><input type="number" min={0} value={selected.area ?? ""} onChange={(event) => patch(selected.id, { area: event.target.value === "" ? null : Number(event.target.value) })} /></label>
          <label className="field"><span>인원</span><input value={selected.capacity} onChange={(event) => patch(selected.id, { capacity: event.target.value })} /></label>
          <label className="field"><span>일어나는 활동</span><textarea rows={2} value={selected.activities} onChange={(event) => patch(selected.id, { activities: event.target.value })} /></label>
          <label className="field"><span>필요한 이유 · 근거</span><textarea rows={3} value={selected.rationale} onChange={(event) => patch(selected.id, { rationale: event.target.value })} /></label>
          <fieldset className="field checkbox-field"><legend>가까워야 할 실</legend>{rooms.filter((room) => room.id !== selected.id).map((room) => <label key={room.id}><input type="checkbox" checked={selected.adjacentIds.includes(room.id)} onChange={(event) => setAdjacent(selected, room.id, event.target.checked)} />{room.name}</label>)}</fieldset>
          <fieldset className="field checkbox-field"><legend>근거 인사이트</legend>{data.insights.length ? data.insights.map((item) => <label key={item.id}><input type="checkbox" checked={selected.insightIds.includes(item.id)} onChange={(event) => patch(selected.id, { insightIds: pick(selected.insightIds, item.id, event.target.checked) })} />{item.title}</label>) : <small>인사이트가 아직 없어요.</small>}</fieldset>
          <fieldset className="field checkbox-field"><legend>관련 브리프 요구사항</legend>{data.briefRequirements.length ? data.briefRequirements.map((item) => <label key={item.id}><input type="checkbox" checked={selected.requirementIds.includes(item.id)} onChange={(event) => patch(selected.id, { requirementIds: pick(selected.requirementIds, item.id, event.target.checked) })} />{item.code} {item.title}</label>) : <small>브리프 요구사항이 아직 없어요.</small>}</fieldset>
        </fieldset>
        {!selected.insightIds.length && !selected.requirementIds.length && <p className="ai-tip">⚠ 근거가 연결되지 않은 실이에요. 왜 필요한지 설명하기 어려워요.</p>}
      </section>}
    </div>
  </>;
}

// ---------------- 콘셉트 · 모티브 ----------------

function ConceptPage({ data, updateData, isExample, onGo }: { data: WorkspaceData; updateData: Update; isExample: boolean; onGo: Go }) {
  const [selectedId, setSelectedId] = useState("");
  const concepts = data.designConcepts;
  const selected = concepts.find((item) => item.id === selectedId) ?? concepts[0];
  const complete = (item: DesignConcept) => !!(item.statement && item.form && item.material && item.light && item.color && item.insightIds.length);
  const steps: Step[] = [
    { label: "콘셉트 후보 받기", done: concepts.length > 0, hint: data.insights.length ? "AI가 인사이트를 보고 콘셉트 3개를 제안해요. 마음에 드는 것만 '콘셉트로 저장'." : "인사이트가 없어요. 분석하기 → 인사이트를 먼저 만들어요.", action: data.insights.length ? { label: "✨ AI 콘셉트 받기", run: openAi } : undefined },
    { label: "하나 골라 채우기", done: concepts.some(complete), hint: "콘셉트 하나를 눌러 문장·형태·재료·빛·색·출발 인사이트를 모두 채워요. 비판에 적힌 약한 고리도 고쳐요.", action: selected && !complete(selected) ? { label: `'${selected.title}' 채우기`, run: () => document.querySelector(".space-detail")?.scrollIntoView({ behavior: "smooth" }) } : undefined },
    { label: "스타일로 넘어가기", done: false, hint: "콘셉트가 정해졌으면 레퍼런스를 찾아요.", action: { label: "스타일 · 무드보드로 →", run: () => onGo("style") } },
  ];
  function patch(id: string, change: Partial<DesignConcept>) {
    updateData((current) => ({ ...current, designConcepts: current.designConcepts.map((item) => item.id === id ? { ...item, ...change, updatedAt: NOW() } : item) }));
  }
  function add() {
    const item = createEntity<Omit<DesignConcept, "id" | "createdAt" | "updatedAt">>({ title: "새 콘셉트", statement: "", insightIds: [], form: "", material: "", light: "", color: "", critique: "" });
    updateData((current) => ({ ...current, designConcepts: [...current.designConcepts, item] }));
    setSelectedId(item.id);
  }
  function remove(item: DesignConcept) {
    if (!confirmAction(`'${item.title}' 콘셉트를 지울까요?`)) return;
    updateData((current) => ({ ...current, designConcepts: current.designConcepts.filter((entry) => entry.id !== item.id), styleReferences: current.styleReferences.map((ref) => ref.conceptId === item.id ? { ...ref, conceptId: null } : ref) }));
    setSelectedId("");
  }

  return <>
    <Heading index="17" eyebrow="콘셉트 · 모티브" title="인사이트에서 콘셉트를, 콘셉트에서 형태·재료·빛·색을" text="'따뜻한', '연결' 같은 말만으로는 콘셉트가 아니에요. 어떤 인사이트에서 나왔고, 공간에서 무엇으로 보이는지 이어져야 해요." count={concepts.length} unit="개 콘셉트" />
    {!isExample && <Steps steps={steps} />}
    {!isExample && <DraftPanel title="AI 콘셉트 제안" hint="인사이트를 보고 서로 다른 방향의 콘셉트 3개를 제안해요. 인사이트와 모티브 사이가 억지로 이어진 곳은 비판으로 알려 줘요."
      canRun={data.insights.length > 0} emptyNote={<>분석하기 → 인사이트를 먼저 하나 이상 만들어 주세요.</>} runLabel="콘셉트 제안받기"
      run={async () => {
        const raw = await aiJson([CRITIC, problemLine(data), `인사이트:\n${insightList(data)}`,
          data.spaceRooms.length ? `정한 실: ${data.spaceRooms.map((room) => room.name).join(", ")}` : "",
          "서로 다른 방향의 공간 콘셉트 3개. 진부한 말(따뜻한 쉼, 소통, 연결, 힐링)만으로 된 콘셉트는 금지. statement는 이 공간이 이용자의 어떤 행동·상태를 어떻게 바꾸는지 한 문장. insightIndexes는 출발한 인사이트 번호. form/material/light/color는 공간에서 실제로 어떻게 보이는지 구체적으로(예: '높이 900 벽으로 시선만 가림'). weakLink는 인사이트→콘셉트→모티브 중 억지로 이어진 곳을 솔직하게.",
          '아래 JSON 배열만 출력: [{"title":"","statement":"","insightIndexes":[1],"form":"","material":"","light":"","color":"","weakLink":""}]'].filter(Boolean).join("\n"), "array") as Record<string, unknown>[];
        return raw.map((item) => {
          const indexes = asIndexes(item.insightIndexes, Math.min(20, data.insights.length));
          return { heading: asText(item.title), badge: `인사이트 ${indexes.map((n) => `#${n}`).join(" ") || "없음"}`,
            lines: [["콘셉트 문장", asText(item.statement)], ["형태", asText(item.form)], ["재료", asText(item.material)], ["빛", asText(item.light)], ["색", asText(item.color)]] as Line[],
            critique: asText(item.weakLink), payload: indexes };
        }).filter((draft) => draft.heading);
      }}
      saveLabel="콘셉트로 저장"
      onSave={(draft) => {
        const get = (label: string) => draft.lines.find(([name]) => name === label)?.[1] ?? "";
        const item = createEntity<Omit<DesignConcept, "id" | "createdAt" | "updatedAt">>({ title: draft.heading, statement: get("콘셉트 문장"), insightIds: (draft.payload as number[]).map((n) => data.insights[n - 1]?.id).filter((id): id is string => !!id), form: get("형태"), material: get("재료"), light: get("빛"), color: get("색"), critique: draft.critique ? `[AI 비판] ${draft.critique}` : "" });
        updateData((current) => ({ ...current, designConcepts: [...current.designConcepts, item] }));
      }} />}
    {!isExample && <div className="toolbar"><div className="toolbar-note"><span className="tiny-square" />콘셉트는 1~2개로 좁히는 게 좋아요.</div><button className="button primary" onClick={add}>＋ 콘셉트 추가</button></div>}
    <div className="counterargument-layout">
      <section className="analysis-panel">
        <div className="section-head"><div><h2>콘셉트 목록</h2></div><span className="count-chip">{concepts.length}</span></div>
        {concepts.length ? <div className="counterargument-list">{concepts.map((item) => <button key={item.id} className={`counterargument-item ${selected?.id === item.id ? "selected" : ""}`} onClick={() => setSelectedId(item.id)}>
          <strong>{complete(item) ? "" : "⚠ "}{item.title}</strong><span>{item.statement.slice(0, 60) || "콘셉트 문장 미입력"}</span><small>근거 인사이트 {item.insightIds.length}개 · 레퍼런스 {data.styleReferences.filter((ref) => ref.conceptId === item.id).length}개</small>
        </button>)}</div> : <p className="small-empty">아직 콘셉트가 없어요.</p>}
      </section>
      {selected && <section className="analysis-panel space-detail">
        <div className="section-head"><div><h2>{selected.title}</h2></div>{!isExample && <button className="text-button danger-text" onClick={() => remove(selected)}>삭제</button>}</div>
        <fieldset disabled={isExample} className="space-form">
          <label className="field"><span>콘셉트 이름</span><input value={selected.title} onChange={(event) => patch(selected.id, { title: event.target.value })} /></label>
          <label className="field"><span>콘셉트 문장</span><textarea rows={2} value={selected.statement} onChange={(event) => patch(selected.id, { statement: event.target.value })} /></label>
          <fieldset className="field checkbox-field"><legend>출발한 인사이트</legend>{data.insights.map((item) => <label key={item.id}><input type="checkbox" checked={selected.insightIds.includes(item.id)} onChange={(event) => patch(selected.id, { insightIds: pick(selected.insightIds, item.id, event.target.checked) })} />{item.title}</label>)}</fieldset>
          <label className="field"><span>형태</span><textarea rows={2} value={selected.form} onChange={(event) => patch(selected.id, { form: event.target.value })} /></label>
          <label className="field"><span>재료</span><textarea rows={2} value={selected.material} onChange={(event) => patch(selected.id, { material: event.target.value })} /></label>
          <label className="field"><span>빛</span><textarea rows={2} value={selected.light} onChange={(event) => patch(selected.id, { light: event.target.value })} /></label>
          <label className="field"><span>색</span><textarea rows={2} value={selected.color} onChange={(event) => patch(selected.id, { color: event.target.value })} /></label>
          <label className="field"><span>약한 고리 · 메모</span><textarea rows={3} value={selected.critique} onChange={(event) => patch(selected.id, { critique: event.target.value })} /></label>
        </fieldset>
        {!selected.insightIds.length && <p className="ai-tip">⚠ 출발한 인사이트가 없어요. 리서치와 끊긴 콘셉트가 될 수 있어요.</p>}
      </section>}
    </div>
  </>;
}

// ---------------- 스타일 · 무드보드 ----------------

function cleanHex(value: string) {
  const hex = value.trim().replace(/^#?/, "#");
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : "";
}

function moodboardSvg(concept: DesignConcept | undefined, refs: StyleReference[]): string {
  const width = 1200;
  const palette: PaletteColor[] = [];
  refs.forEach((ref) => ref.palette.forEach((color) => { if (palette.length < 6 && !palette.some((item) => item.hex === color.hex)) palette.push(color); }));
  const materials = [...new Set(refs.flatMap((ref) => ref.materials))].slice(0, 6);
  const wrap = (text: string, size: number) => { const out: string[] = []; let line = ""; for (const ch of text) { line += ch; if (line.length >= size) { out.push(line); line = ""; } } if (line) out.push(line); return out; };
  const title = concept?.title ?? "레퍼런스 모음";
  const statement = wrap(concept?.statement ?? "", 46).slice(0, 3);
  const motifs: [string, string][] = concept ? [["형태", concept.form], ["재료", concept.material], ["빛", concept.light], ["색", concept.color]].filter(([, value]) => value) as [string, string][] : [];
  const parts: string[] = [];
  parts.push(`<rect width="${width}" height="860" fill="#FFFFFF"/>`);
  parts.push(`<text x="60" y="90" font-size="40" font-weight="700" fill="#202B43">${esc(title)}</text>`);
  statement.forEach((line, index) => parts.push(`<text x="60" y="${136 + index * 30}" font-size="20" fill="#4A5163">${esc(line)}</text>`));
  // 팔레트
  parts.push(`<text x="60" y="250" font-size="16" font-weight="700" fill="#202B43">색</text>`);
  palette.forEach((color, index) => {
    const x = 60 + index * 180;
    parts.push(`<rect x="${x}" y="270" width="160" height="160" fill="${color.hex}" stroke="#D9D9D9"/>`);
    parts.push(`<text x="${x}" y="456" font-size="15" fill="#202B43">${esc(color.name.slice(0, 12))}</text>`);
    parts.push(`<text x="${x}" y="478" font-size="13" fill="#7A7F8C">${color.hex}</text>`);
  });
  // 재료
  parts.push(`<text x="60" y="530" font-size="16" font-weight="700" fill="#202B43">재료</text>`);
  materials.forEach((material, index) => {
    const x = 60 + (index % 3) * 360; const y = 550 + Math.floor(index / 3) * 56;
    parts.push(`<rect x="${x}" y="${y}" width="340" height="44" fill="#F4F3EF"/>`);
    parts.push(`<text x="${x + 16}" y="${y + 28}" font-size="16" fill="#202B43">${esc(material.slice(0, 22))}</text>`);
  });
  // 모티브
  motifs.slice(0, 4).forEach(([label, value], index) => {
    const y = 700 + index * 34;
    parts.push(`<text x="60" y="${y}" font-size="15" font-weight="700" fill="#202B43">${label}</text><text x="120" y="${y}" font-size="15" fill="#4A5163">${esc(value.slice(0, 60))}</text>`);
  });
  // 레퍼런스
  parts.push(`<text x="800" y="700" font-size="15" font-weight="700" fill="#202B43">레퍼런스</text>`);
  refs.slice(0, 4).forEach((ref, index) => parts.push(`<text x="800" y="${732 + index * 30}" font-size="14" fill="#4A5163">${esc(`${ref.title}${ref.designer ? ` · ${ref.designer}` : ""}`.slice(0, 34))}</text>`));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="860" viewBox="0 0 ${width} 860" font-family="Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif">${parts.join("")}</svg>`;
}

function StylePage({ data, updateData, isExample, onGo }: { data: WorkspaceData; updateData: Update; isExample: boolean; onGo: Go }) {
  const [conceptId, setConceptId] = useState("");
  const concept = data.designConcepts.find((item) => item.id === conceptId) ?? data.designConcepts[0];
  const refs = data.styleReferences.filter((ref) => (concept ? ref.conceptId === concept.id : true));
  const search = insideClaude();
  const svg = moodboardSvg(concept, refs);
  const steps: Step[] = [
    { label: "콘셉트 고르기", done: !!concept, hint: "콘셉트가 없어요. 콘셉트 · 모티브에서 먼저 만들어요.", action: { label: "← 콘셉트 만들러 가기", run: () => onGo("concept") } },
    { label: "레퍼런스 3개 저장", done: refs.length >= 3, hint: `AI가 웹에서 실제 프로젝트를 찾아요. ✓ 주소 확인된 것 중 골라 '레퍼런스로 저장'. (지금 ${refs.length}개)`, action: { label: "✨ 레퍼런스 찾기", run: openAi } },
    { label: "색 고치고 무드보드 저장", done: false, hint: "원문 링크로 사진을 보고, 아래 레퍼런스의 색 칸을 눌러 고친 뒤 무드보드를 PNG로 저장해요.", action: { label: "무드보드 보기", run: () => document.querySelector(".moodboard")?.scrollIntoView({ behavior: "smooth" }) } },
  ];

  function patch(id: string, change: Partial<StyleReference>) {
    updateData((current) => ({ ...current, styleReferences: current.styleReferences.map((item) => item.id === id ? { ...item, ...change, updatedAt: NOW() } : item) }));
  }
  function remove(ref: StyleReference) {
    if (!confirmAction(`'${ref.title}' 레퍼런스를 지울까요?`)) return;
    updateData((current) => ({ ...current, styleReferences: current.styleReferences.filter((item) => item.id !== ref.id) }));
  }
  function saveRef(draft: { heading: string; lines: Line[]; payload?: unknown }) {
    const get = (label: string) => draft.lines.find(([name]) => name === label)?.[1] ?? "";
    const info = draft.payload as { url: string; verified: boolean; designer: string; location: string; year: string; materials: string[]; palette: PaletteColor[] };
    const item = createEntity<Omit<StyleReference, "id" | "createdAt" | "updatedAt">>({ conceptId: concept?.id ?? null, title: draft.heading, designer: info.designer, location: info.location, year: info.year, url: info.url, verified: info.verified, whyRelevant: get("참고할 점"), differences: get("내 프로젝트와 다른 점"), materials: info.materials, palette: info.palette });
    updateData((current) => ({ ...current, styleReferences: [...current.styleReferences, item] }));
  }
  async function exportBoard(kind: "svg" | "png") {
    const name = `moodboard-${(concept?.title ?? "references").replace(/[<>:"/\\|?*\s]+/g, "-")}`;
    const blob = kind === "svg" ? new Blob([svg], { type: "image/svg+xml" }) : await svgToPngBlob(svg, 2400);
    await saveFile(`${name}.${kind}`, blob).catch(() => undefined);
  }

  return <>
    <Heading index="18" eyebrow="스타일 · 무드보드" title="콘셉트에 맞는 실제 레퍼런스로 스타일을 잡아요" text="스타일 이름(미니멀, 재팬디)보다 '어떤 프로젝트의 무엇을 가져오는지'가 근거가 돼요. 레퍼런스마다 내 프로젝트와 다른 점도 함께 적어요." count={data.styleReferences.length} unit="개 레퍼런스" />
    {!isExample && <Steps steps={steps} />}
    <div className="toolbar">
      <label className="field inline-field"><span>콘셉트</span><select value={concept?.id ?? ""} onChange={(event) => setConceptId(event.target.value)}>{data.designConcepts.length ? data.designConcepts.map((item) => <option key={item.id} value={item.id}>{item.title}</option>) : <option value="">콘셉트 없음</option>}</select></label>
    </div>
    {!isExample && <DraftPanel key={concept?.id ?? "none"} title={search ? "AI 레퍼런스 찾기 (웹 검색)" : "AI 레퍼런스 찾기"} hint={search ? "ArchDaily·Dezeen 등에서 콘셉트에 맞는 실제 프로젝트를 찾아요. 주소가 검색 결과에서 확인되면 ✓가 붙어요. 색은 AI가 사진 설명을 보고 추정한 값이라 원본 사진으로 꼭 확인하세요." : "웹 검색이 없어서 AI가 아는 범위에서만 제안해요. 실제 프로젝트인지 꼭 확인하세요."}
      canRun={!!concept} emptyNote={<>먼저 콘셉트 · 모티브에서 콘셉트를 하나 만들어 주세요.</>} runLabel={search ? "웹에서 찾기 (1분쯤)" : "제안받기"}
      run={async () => {
        if (!concept) return [];
        const { value, links } = await aiJsonWithLinks([CRITIC, problemLine(data),
          `콘셉트: ${concept.title}\n문장: ${concept.statement}\n형태: ${concept.form}\n재료: ${concept.material}\n빛: ${concept.light}\n색: ${concept.color}`,
          data.spaceRooms.length ? `공간 프로그램: ${data.spaceRooms.map((room) => `${room.name}${room.area ? ` ${room.area}㎡` : ""}`).join(", ")}` : "",
          search ? "웹 검색으로 이 콘셉트의 형태·재료·빛을 실제로 구현한 실내 프로젝트를 4~5개 찾아(ArchDaily, Dezeen, Designboom, 공식 설계사무소 페이지 우선). 검색에서 실제로 연 페이지 주소만 url에 써. 없는 프로젝트를 지어내지 마." : "이 콘셉트에 참고할 실제 실내 프로젝트를 3~4개. 확실하지 않으면 넣지 마. url은 확실할 때만.",
          "whyRelevant: 이 프로젝트에서 무엇을(형태/재료/빛/색 중) 가져올지 구체적으로. differences: 내 프로젝트와 다른 조건(규모, 용도, 이용자, 예산, 기후) — 그대로 가져오면 안 되는 이유. materials: 실제 쓰인 재료 2~4개(예: 노출 콘크리트, 자작나무 합판). palette: 사진에서 보이는 주요 색 3~5개, name은 한국어 짧게, hex는 #RRGGBB.",
          '아래 JSON 배열만 출력: [{"title":"","designer":"","location":"","year":"","url":"https://","whyRelevant":"","differences":"","materials":[""],"palette":[{"name":"","hex":"#000000"}]}]'].filter(Boolean).join("\n"), "array", search);
        const real = links.map((link) => link.url.split("#")[0].replace(/\/$/, ""));
        return (value as Record<string, unknown>[]).map((item) => {
          const url = /^https:\/\//.test(asText(item.url)) ? asText(item.url) : "";
          const verified = !!url && real.includes(url.split("#")[0].replace(/\/$/, ""));
          const palette = (Array.isArray(item.palette) ? item.palette : []).map((color) => color && typeof color === "object" ? color as Record<string, unknown> : {}).map((color) => ({ name: asText(color.name), hex: cleanHex(asText(color.hex)) })).filter((color) => color.hex).slice(0, 5);
          return { heading: asText(item.title), badge: verified ? "✓ 주소 확인됨" : url ? "⚠ 주소 미확인" : "⚠ 주소 없음",
            lines: [["설계", [asText(item.designer), asText(item.location), asText(item.year)].filter(Boolean).join(" · ")], ["참고할 점", asText(item.whyRelevant)], ["내 프로젝트와 다른 점", asText(item.differences)], ["재료", asList(item.materials).join(", ")], ["색", palette.map((color) => `${color.name} ${color.hex}`).join(", ")], ["주소", url]] as Line[],
            payload: { url, verified, designer: asText(item.designer), location: asText(item.location), year: asText(item.year), materials: asList(item.materials), palette } };
        }).filter((draft) => draft.heading);
      }}
      saveLabel="레퍼런스로 저장" onSave={saveRef} />}

    <section className="analysis-panel">
      <div className="section-head"><div><h2>무드보드</h2></div><div className="ai-card-actions"><button className="text-button" onClick={() => void exportBoard("png")} disabled={!refs.length}>PNG 저장</button><button className="text-button" onClick={() => void exportBoard("svg")} disabled={!refs.length}>SVG 저장</button></div></div>
      {refs.length ? <div className="moodboard" dangerouslySetInnerHTML={{ __html: svg }} /> : <p className="small-empty">레퍼런스를 저장하면 색·재료가 모여 무드보드가 만들어져요.</p>}
      <p className="ai-note">사진은 저작권 때문에 넣지 않았어요. 레퍼런스의 원문 링크에서 사진을 확인하세요. 색은 레퍼런스에서 직접 고칠 수 있어요.</p>
    </section>

    <section className="analysis-panel">
      <div className="section-head"><div><h2>레퍼런스</h2></div><span className="count-chip">{refs.length}</span></div>
      {refs.length ? <div className="style-ref-list">{refs.map((ref) => <article className="ai-card" key={ref.id}>
        <div className="ai-card-top"><strong>{ref.title}</strong><small>{ref.verified ? "✓ 주소 확인됨" : "⚠ 주소 미확인"}</small></div>
        <small>{[ref.designer, ref.location, ref.year].filter(Boolean).join(" · ")}</small>
        <div className="palette-row">{ref.palette.map((color, index) => <label key={index} className="palette-chip" title={color.name}>
          <input type="color" value={color.hex} disabled={isExample} onChange={(event) => patch(ref.id, { palette: ref.palette.map((item, i) => i === index ? { ...item, hex: event.target.value.toUpperCase() } : item) })} />
          <span>{color.name}</span>
        </label>)}</div>
        <fieldset disabled={isExample} className="space-form">
          <label className="field"><span>참고할 점</span><textarea rows={2} value={ref.whyRelevant} onChange={(event) => patch(ref.id, { whyRelevant: event.target.value })} /></label>
          <label className="field"><span>내 프로젝트와 다른 점</span><textarea rows={2} value={ref.differences} onChange={(event) => patch(ref.id, { differences: event.target.value })} /></label>
          <label className="field"><span>재료 (쉼표로 구분)</span><input value={ref.materials.join(", ")} onChange={(event) => patch(ref.id, { materials: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} /></label>
        </fieldset>
        <div className="ai-card-actions">{ref.url ? <a href={ref.url} target="_blank" rel="noreferrer">원문 열기 ↗</a> : <span />}{!isExample && <button className="text-button danger-text" onClick={() => remove(ref)}>삭제</button>}</div>
      </article>)}</div> : <p className="small-empty">아직 레퍼런스가 없어요.</p>}
    </section>
  </>;
}

export default function SpacePage({ module, data, updateData, isExample, onGo }: { module: "program" | "concept" | "style"; data: WorkspaceData; updateData: Update; isExample: boolean; onGo: Go }) {
  if (module === "program") return <ProgramPage data={data} updateData={updateData} isExample={isExample} onGo={onGo} />;
  if (module === "concept") return <ConceptPage data={data} updateData={updateData} isExample={isExample} onGo={onGo} />;
  return <StylePage data={data} updateData={updateData} isExample={isExample} onGo={onGo} />;
}
