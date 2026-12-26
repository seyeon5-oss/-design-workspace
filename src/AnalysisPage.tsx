import { useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject, type WheelEvent } from "react";
import { createEntity } from "./domain";
import type {
  AffinityCard,
  AffinityGroup,
  AnalysisConfidence,
  CauseDiagram,
  CauseDiagramType,
  CauseEdge,
  CauseNode,
  CauseNodeKind,
  CauseRelation,
  Insight,
  InsightEvidenceLink,
  SpatialOpportunity,
  WorkspaceData,
} from "./types";

type Section = "affinity" | "causes" | "insights" | "spatial";
type EvidenceLinkRelation = InsightEvidenceLink["relation"];
type BoardTarget = { id: string; x: number; y: number };
type BoardDrag = BoardTarget & { pointerX: number; pointerY: number };

const SECTION_INFO: Record<Section, { number: string; english: string; title: string; description: string }> = {
  affinity: {
    number: "07",
    english: "AFFINITY MAPPING / 어피니티 다이어그램",
    title: "근거를 분류하고 반복 패턴을 찾습니다",
    description: "원본 Evidence를 참조 카드로 배치합니다. 이동·분류는 출처나 응답을 복제하거나 수정하지 않습니다.",
  },
  causes: {
    number: "08",
    english: "CAUSE ANALYSIS / 원인·구조 분석",
    title: "문제의 발생 구조와 관계를 살핍니다",
    description: "네 가지 템플릿이 공통 노드 편집기를 사용합니다. 모든 연결은 방향과 관계 유형, 근거 수준을 구분합니다.",
  },
  insights: {
    number: "09",
    english: "INSIGHT MAPPING / 인사이트 도출",
    title: "분석과 근거를 연결해 인사이트를 기록합니다",
    description: "관찰·맥락·반복 패턴·해석을 기록하고 지지·상충·예외 근거와 분석 결과를 연결합니다.",
  },
  spatial: {
    number: "10",
    english: "SPATIAL OPPORTUNITY / 공간 개입 가능성",
    title: "공간 개입의 가능성과 한계를 검토합니다",
    description: "공간 설계가 바꿀 수 있는 조건과 정책·운영·경제 등 비공간 해결의 필요를 분리해 기록합니다.",
  },
};

const CONFIDENCE_LABELS: Record<AnalysisConfidence, string> = {
  documented: "자료에서 확인",
  interpretation: "사용자 해석",
  hypothesis: "검증할 가설",
};
const DIAGRAM_LABELS: Record<CauseDiagramType, string> = {
  "problem-tree": "문제 트리",
  "cause-effect": "원인·결과 관계도",
  stakeholder: "이해관계자 관계도",
  "user-space": "사용자·공간 환경 관계도",
};
const NODE_LABELS: Record<CauseNodeKind, string> = {
  problem: "핵심 문제",
  cause: "원인",
  effect: "결과",
  stakeholder: "이해관계자",
  user: "사용자",
  space: "공간",
  environment: "환경 조건",
  need: "미충족 요구",
  other: "기타",
};
const RELATION_LABELS: Record<CauseRelation, string> = {
  causes: "원인이 됨",
  contributes: "기여함",
  influences: "영향을 줌",
  supports: "지지함",
  conflicts: "상충함",
  "depends-on": "의존함",
  "interacts-with": "상호작용",
};
const DIAGRAM_TEMPLATES: Record<CauseDiagramType, { kind: CauseNodeKind; title: string; x: number; y: number }[]> = {
  "problem-tree": [
    { kind: "cause", title: "원인 후보", x: 100, y: 180 },
    { kind: "problem", title: "핵심 문제", x: 470, y: 300 },
    { kind: "effect", title: "영향·결과 후보", x: 850, y: 180 },
  ],
  "cause-effect": [
    { kind: "cause", title: "선행 조건", x: 120, y: 300 },
    { kind: "problem", title: "관찰된 현상", x: 470, y: 300 },
    { kind: "effect", title: "후속 영향", x: 850, y: 300 },
  ],
  stakeholder: [
    { kind: "user", title: "사용자·당사자", x: 120, y: 290 },
    { kind: "stakeholder", title: "이해관계자", x: 470, y: 150 },
    { kind: "stakeholder", title: "기관·운영 주체", x: 820, y: 390 },
  ],
  "user-space": [
    { kind: "user", title: "사용자", x: 70, y: 300 },
    { kind: "need", title: "행동·미충족 요구", x: 360, y: 300 },
    { kind: "space", title: "공간·환경 조건", x: 650, y: 150 },
    { kind: "environment", title: "물리·운영 환경", x: 650, y: 450 },
  ],
};

function PageHeading({ section, count }: { section: Section; count: number }) {
  const info = SECTION_INFO[section];
  return (
    <div className="page-heading">
      <div className="heading-index">{info.number}</div>
      <div className="heading-main">
        <div className="eyebrow">{info.english}</div>
        <h1>{info.title}</h1>
        <p>{info.description}</p>
      </div>
      <div className="heading-count"><strong>{String(count).padStart(2, "0")}</strong><span>RECORDS</span></div>
    </div>
  );
}

function Field({ label, value, onChange, rows = 2 }: { label: string; value: string; onChange: (value: string) => void; rows?: number }) {
  return <label className="field"><span>{label}</span><textarea rows={rows} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

function EvidencePicker({
  data,
  selected,
  onChange,
  label = "연결 근거",
}: {
  data: WorkspaceData;
  selected: string[];
  onChange: (ids: string[]) => void;
  label?: string;
}) {
  return (
    <fieldset className="field checkbox-field">
      <legend>{label}</legend>
      {data.evidence.length ? (
        <div className="checkbox-list evidence-picker">
          {data.evidence.map((evidence) => {
            const source = data.sources.find((item) => item.id === evidence.sourceId);
            return <label key={evidence.id} title={source?.title ?? "연결 출처 없음"}>
              <input type="checkbox" checked={selected.includes(evidence.id)} onChange={(event) => onChange(event.target.checked ? [...selected, evidence.id] : selected.filter((id) => id !== evidence.id))} />
              <span>{evidence.excerpt || "발췌 미입력"} <small>· {source?.title ?? "출처 없음"}</small></span>
            </label>;
          })}
        </div>
      ) : <small className="muted">먼저 Phase 1에서 근거를 등록해 주세요.</small>}
    </fieldset>
  );
}

function EvidenceReferences({
  data,
  evidenceIds,
  navigateToSource,
  navigateToQualResponse,
}: {
  data: WorkspaceData;
  evidenceIds: string[];
  navigateToSource: (id: string) => void;
  navigateToQualResponse: (id: string) => void;
}) {
  const evidence = data.evidence.filter((item) => evidenceIds.includes(item.id));
  if (!evidence.length) return <p className="muted">연결된 근거가 없습니다.</p>;
  return <div className="analysis-reference-list">{evidence.map((item) => {
    const source = data.sources.find((entry) => entry.id === item.sourceId);
    return <div className="analysis-reference" key={item.id}>
      <p>{item.excerpt || "원문 발췌 미입력"}</p>
      <div>
        {source && <button type="button" className="text-button" onClick={() => navigateToSource(source.id)}>{source.title} ↗</button>}
        {item.qualitativeResponseId && <button type="button" className="text-button" onClick={() => navigateToQualResponse(item.qualitativeResponseId!)}>원본 응답 ↗</button>}
      </div>
    </div>;
  })}</div>;
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CanvasToolbar({
  svgRef,
  selectedId,
  canUndo,
  canRedo,
  undo,
  redo,
  scale,
  setScale,
  fit,
}: {
  svgRef: RefObject<SVGSVGElement>;
  selectedId: string;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  scale: number;
  setScale: (scale: number) => void;
  fit: () => void;
}) {
  const [region, setRegion] = useState<"all" | "selected">("all");
  const [format, setFormat] = useState<"svg" | "png">("svg");
  const [error, setError] = useState("");
  async function exportBoard() {
    setError("");
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const boardTransform = svg.querySelector(".board-transform") as SVGGElement | null;
    const selected = region === "selected"
      ? [...svg.querySelectorAll<SVGGElement>("[data-board-id]")].find((item) => item.dataset.boardId === selectedId)
      : undefined;
    if (region === "selected" && !selected) {
      setError("내보낼 항목을 선택해 주세요.");
      return;
    }
    const box = selected?.getBBox() ?? boardTransform?.getBBox();
    const padding = selected ? 24 : 0;
    const width = box ? Math.max(1, box.width + padding * 2) : 1200;
    const height = box ? Math.max(1, box.height + padding * 2) : 760;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    clone.setAttribute("viewBox", box
      ? `${box.x - padding} ${box.y - padding} ${width} ${height}`
      : "0 0 1200 760");
    clone.querySelector(".board-transform")?.setAttribute("transform", "translate(0 0) scale(1)");
    if (selected) {
      const match = [...clone.querySelectorAll<SVGGElement>("[data-board-id]")].find((item) => item.dataset.boardId === selectedId);
      match?.removeAttribute("transform");
      clone.querySelector(".board-transform")?.replaceChildren(match?.cloneNode(true) ?? document.createElementNS("http://www.w3.org/2000/svg", "g"));
    }
    const inlineStyle = document.createElementNS("http://www.w3.org/2000/svg", "style");
    inlineStyle.textContent = `
      text { font-family: Segoe UI, Malgun Gothic, sans-serif; }
      .affinity-group > rect { fill:#eef2ec; stroke:#bdc9bc; stroke-width:1.5; stroke-dasharray:5 4; }
      .board-group-title { fill:#355b49; font-size:15px; font-weight:600; }
      .board-group-parent,.board-group-insight { fill:#78867c; font-size:10px; }
      .affinity-card rect { fill:#fffefa; stroke:#d8d7ca; stroke-width:1.5; }
      .affinity-card.contradiction rect { fill:#fff7f4; stroke:#c7877f; }
      .affinity-card.exception rect { fill:#fffbef; stroke:#c4a261; }
      .affinity-card-status { fill:#72847a; font-size:9px; font-weight:600; }
      .affinity-card-copy { fill:#4c5951; font-size:10px; }
      .affinity-card-source { fill:#8b938d; font-size:8px; }
      .cause-node rect { fill:#fbfcf8; stroke:#9eafa0; stroke-width:1.5; }
      .cause-node.documented rect { fill:#edf4ee; stroke:#72967b; }
      .cause-node.interpretation rect { fill:#f0f1f5; stroke:#8290aa; }
      .cause-node.hypothesis rect { fill:#fbf4e7; stroke:#b89a62; stroke-dasharray:5 3; }
      .cause-node-kind,.cause-node-copy { fill:#718078; font-size:9px; }
      .cause-node-title { fill:#374b3e; font-size:12px; font-weight:600; }
      .cause-edge path,.insight-graph-edge path { fill:none; stroke:#839187; stroke-width:2; }
      .cause-edge rect { fill:#fbfbf8; stroke:#d6ddd5; }
      .cause-edge text { fill:#617168; font-size:9px; }
      .insight-graph-node rect { fill:#fbfcf8; stroke:#aab9ab; stroke-width:1.5; }
      .insight-graph-node.center rect { fill:#e9f0e9; stroke:#75917b; stroke-width:2; }
      .insight-graph-label { fill:#465a4d; font-size:11px; font-weight:600; }
      .insight-graph-copy { fill:#748078; font-size:9px; }
      .board-label,.board-empty-label { fill:#78867c; font-size:13px; }
    `;
    clone.insertBefore(inlineStyle, clone.firstChild);
    const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    background.setAttribute("x", box ? String(box.x - padding) : "0");
    background.setAttribute("y", box ? String(box.y - padding) : "0");
    background.setAttribute("width", String(width));
    background.setAttribute("height", String(height));
    background.setAttribute("fill", "#fbfbf8");
    clone.insertBefore(background, clone.firstChild);
    const markup = new XMLSerializer().serializeToString(clone);
    const name = `research-${Date.now()}.${format}`;
    if (format === "svg") {
      download(name, new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
      return;
    }
    let imageUrl = "";
    try {
      const image = new Image();
      imageUrl = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
      image.src = imageUrl;
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("PNG 변환을 위한 SVG를 읽지 못했습니다."));
      });
      const canvas = document.createElement("canvas");
      canvas.width = width * 2;
      canvas.height = height * 2;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("PNG 내보내기에 필요한 Canvas를 사용할 수 없습니다.");
      context.scale(2, 2);
      context.drawImage(image, 0, 0, width, height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("PNG 파일을 생성하지 못했습니다.")), "image/png"));
      download(name, blob);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "이미지를 내보내지 못했습니다.");
    } finally {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    }
  }
  return <div className="analysis-board-toolbar">
    <div className="analysis-board-actions">
      <button className="button small-button" type="button" onClick={undo} disabled={!canUndo} aria-label="실행 취소">↶ 실행 취소</button>
      <button className="button small-button" type="button" onClick={redo} disabled={!canRedo} aria-label="다시 실행">↷ 다시 실행</button>
      <button className="button small-button" type="button" onClick={() => setScale(Math.max(.5, scale - .15))} aria-label="축소">−</button>
      <span className="board-zoom">{Math.round(scale * 100)}%</span>
      <button className="button small-button" type="button" onClick={() => setScale(Math.min(1.8, scale + .15))} aria-label="확대">＋</button>
      <button className="button small-button" type="button" onClick={fit}>전체 보기</button>
      <button className="button small-button" type="button" onClick={() => {
        const target = svgRef.current?.parentElement;
        if (target) void target.requestFullscreen().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "전체 화면을 열지 못했습니다."));
      }}>전체 화면</button>
    </div>
    <div className="analysis-board-actions">
      <select aria-label="내보내기 영역" value={region} onChange={(event) => setRegion(event.target.value as "all" | "selected")}>
        <option value="all">전체 보드</option><option value="selected">선택 항목</option>
      </select>
      <select aria-label="내보내기 형식" value={format} onChange={(event) => setFormat(event.target.value as "svg" | "png")}>
        <option value="svg">SVG</option><option value="png">PNG</option>
      </select>
      <button type="button" className="button small-button" onClick={() => void exportBoard()}>내보내기</button>
    </div>
    {error && <span className="analysis-export-error" role="alert">{error}</span>}
  </div>;
}

function HistoryButtons({ history }: { history: PanelProps["history"] }) {
  return <div className="analysis-board-actions">
    <button className="button small-button" type="button" onClick={history.undo} disabled={!history.canUndo}>↶ 실행 취소</button>
    <button className="button small-button" type="button" onClick={history.redo} disabled={!history.canRedo}>↷ 다시 실행</button>
  </div>;
}

function useBoardView(svgRef: RefObject<SVGSVGElement>) {
  const [scale, setScale] = useState(1);
  const [translation, setTranslation] = useState({ x: 0, y: 0 });
  const panStart = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  function point(event: ReactPointerEvent<SVGElement> | WheelEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return { x: 0, y: 0 };
    const p = svg.createSVGPoint();
    p.x = event.clientX;
    p.y = event.clientY;
    return p.matrixTransform(matrix.inverse());
  }
  function worldPoint(event: ReactPointerEvent<SVGElement>) {
    const p = point(event);
    return { x: (p.x - translation.x) / scale, y: (p.y - translation.y) / scale };
  }
  function startPan(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.target !== event.currentTarget) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);
    panStart.current = { x: p.x, y: p.y, tx: translation.x, ty: translation.y };
  }
  function movePan(event: ReactPointerEvent<SVGSVGElement>) {
    if (!panStart.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const p = point(event);
    setTranslation({ x: panStart.current.tx + p.x - panStart.current.x, y: panStart.current.ty + p.y - panStart.current.y });
  }
  function endPan() {
    panStart.current = null;
  }
  function fit() {
    setScale(1);
    setTranslation({ x: 0, y: 0 });
  }
  function onWheel(event: WheelEvent<SVGSVGElement>) {
    event.preventDefault();
    const p = point(event);
    const next = Math.min(1.8, Math.max(.5, scale * (event.deltaY < 0 ? 1.08 : .92)));
    const ratio = next / scale;
    setTranslation({ x: p.x - (p.x - translation.x) * ratio, y: p.y - (p.y - translation.y) * ratio });
    setScale(next);
  }
  return { scale, setScale, translation, worldPoint, startPan, movePan, endPan, onWheel, fit };
}

type BoardView = ReturnType<typeof useBoardView>;

function BoardChrome({
  svgRef,
  selectedId,
  history,
  children,
  view,
  className = "",
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: {
  svgRef: RefObject<SVGSVGElement>;
  selectedId: string;
  history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
  children: ReactNode;
  view: BoardView;
  className?: string;
  onPointerDown: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerMove: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerUp: (event: ReactPointerEvent<SVGSVGElement>) => void;
}) {
  const { scale, setScale, translation, startPan, movePan, endPan, onWheel, fit } = view;
  return <>
    <CanvasToolbar svgRef={svgRef} selectedId={selectedId} {...history} scale={scale} setScale={setScale} fit={fit} />
    <div className={`analysis-board-wrap ${className}`}>
      <svg ref={svgRef} className="analysis-board" viewBox="0 0 1200 760" role="group" aria-label="분석 작업 보드"
        onPointerDown={(event) => { startPan(event); onPointerDown(event); }}
        onPointerMove={(event) => { movePan(event); onPointerMove(event); }}
        onPointerUp={(event) => { endPan(); onPointerUp(event); }}
        onPointerCancel={(event) => { endPan(); onPointerUp(event); }}
        onWheel={onWheel}>
        <defs><marker id="cause-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#72847a" /></marker></defs>
        <rect width="1200" height="760" fill="#f7f8f4" pointerEvents="none" />
        <g className="board-transform" transform={`translate(${translation.x} ${translation.y}) scale(${scale})`}>{children}</g>
      </svg>
    </div>
  </>;
}

export default function AnalysisPage({
  data,
  updateData,
  section,
  isExample,
  navigateToSource,
  navigateToQualResponse,
}: {
  data: WorkspaceData;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  section: Section;
  isExample: boolean;
  navigateToSource: (sourceId: string) => void;
  navigateToQualResponse: (responseId: string) => void;
}) {
  const current = useRef(data);
  current.current = data;
  const history = useRef<{ past: WorkspaceData[]; future: WorkspaceData[] }>({ past: [], future: [] });
  const [historyVersion, setHistoryVersion] = useState(0);
  function commit(next: WorkspaceData) {
    history.current.past = [...history.current.past.slice(-49), current.current];
    history.current.future = [];
    current.current = next;
    setHistoryVersion((version) => version + 1);
    updateData(() => next);
  }
  function undo() {
    const previous = history.current.past.pop();
    if (!previous) return;
    history.current.future.push(current.current);
    current.current = previous;
    setHistoryVersion((version) => version + 1);
    updateData(() => previous);
  }
  function redo() {
    const next = history.current.future.pop();
    if (!next) return;
    history.current.past.push(current.current);
    current.current = next;
    setHistoryVersion((version) => version + 1);
    updateData(() => next);
  }
  const historyState = useMemo(() => ({
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
    undo,
    redo,
  // historyVersion makes the mutable history stack observable by the toolbar.
  }), [historyVersion]);
  const shared = { data, commit, history: historyState, isExample, navigateToSource, navigateToQualResponse };
  return section === "affinity" ? <AffinityPanel {...shared} />
    : section === "causes" ? <CausePanel {...shared} />
      : section === "insights" ? <InsightPanel {...shared} />
        : <SpatialPanel {...shared} />;
}

type PanelProps = {
  data: WorkspaceData;
  commit: (next: WorkspaceData) => void;
  history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
  isExample: boolean;
  navigateToSource: (sourceId: string) => void;
  navigateToQualResponse: (responseId: string) => void;
};

function AffinityPanel({ data, commit, history, isExample, navigateToSource, navigateToQualResponse }: PanelProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [newGroup, setNewGroup] = useState("");
  const [newEvidenceId, setNewEvidenceId] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [dragging, setDragging] = useState<BoardTarget | null>(null);
  const dragOrigin = useRef<BoardDrag | null>(null);
  const view = useBoardView(svgRef);
  const unplacedEvidence = data.evidence.filter((item) => !data.affinityCards.some((card) => card.evidenceId === item.id));
  function createGroup(event: FormEvent) {
    event.preventDefault();
    if (!newGroup.trim()) return;
    const index = data.affinityGroups.length;
    const group = createEntity<Omit<AffinityGroup, "id" | "createdAt" | "updatedAt">>({
      name: newGroup.trim(),
      parentId: null,
      x: 30 + (index % 3) * 390,
      y: 30 + Math.floor(index / 3) * 310,
      representativeEvidenceId: null,
      insight: "",
    });
    commit({ ...data, affinityGroups: [...data.affinityGroups, group] });
    setSelectedId(`group:${group.id}`);
    setNewGroup("");
  }
  function addCard(event: FormEvent) {
    event.preventDefault();
    if (!newEvidenceId || data.affinityCards.some((item) => item.evidenceId === newEvidenceId)) return;
    const index = data.affinityCards.filter((item) => item.groupId === null).length;
    const card = createEntity<Omit<AffinityCard, "id" | "createdAt" | "updatedAt">>({
      evidenceId: newEvidenceId,
      groupId: null,
      x: 30 + (index % 5) * 190,
      y: 485 + Math.floor(index / 5) * 105,
      classification: "normal",
    });
    commit({ ...data, affinityCards: [...data.affinityCards, card] });
    setSelectedId(`card:${card.id}`);
    setNewEvidenceId("");
  }
  function moveTarget(id: string, dx: number, dy: number) {
    if (id.startsWith("group:")) {
      const groupId = id.slice(6);
      commit({
        ...data,
        affinityGroups: data.affinityGroups.map((group) => group.id === groupId ? { ...group, x: group.x + dx, y: group.y + dy, updatedAt: new Date().toISOString() } : group),
        affinityCards: data.affinityCards.map((card) => card.groupId === groupId ? { ...card, x: card.x + dx, y: card.y + dy, updatedAt: new Date().toISOString() } : card),
      });
      return;
    }
    const cardId = id.slice(5);
    const card = data.affinityCards.find((item) => item.id === cardId);
    if (!card) return;
    const x = card.x + dx;
    const y = card.y + dy;
    const group = data.affinityGroups.find((item) => x + 84 >= item.x && x <= item.x + 360 && y + 40 >= item.y && y <= item.y + 270);
    commit({
      ...data,
      affinityCards: data.affinityCards.map((item) => item.id === cardId ? { ...item, x, y, groupId: group?.id ?? null, updatedAt: new Date().toISOString() } : item),
    });
  }
  function pointerDown(event: ReactPointerEvent<SVGElement>, id: string, position: BoardTarget) {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = view.worldPoint(event);
    dragOrigin.current = { ...position, id, pointerX: start.x, pointerY: start.y };
    setDragging({ ...position, id });
    setSelectedId(id);
  }
  function pointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!dragOrigin.current) return;
    const point = view.worldPoint(event);
    setDragging({ id: dragOrigin.current.id, x: dragOrigin.current.x + point.x - dragOrigin.current.pointerX, y: dragOrigin.current.y + point.y - dragOrigin.current.pointerY });
  }
  function pointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const origin = dragOrigin.current;
    if (!origin) return;
    const point = view.worldPoint(event);
    const dx = point.x - origin.pointerX;
    const dy = point.y - origin.pointerY;
    if (Math.abs(dx) + Math.abs(dy) > 1) moveTarget(origin.id, dx, dy);
    dragOrigin.current = null;
    setDragging(null);
  }
  const selectedGroup = data.affinityGroups.find((item) => selectedId === `group:${item.id}`);
  const selectedCard = data.affinityCards.find((item) => selectedId === `card:${item.id}`);
  const selectedEvidence = data.evidence.find((item) => item.id === selectedCard?.evidenceId);
  const selectedSource = data.sources.find((item) => item.id === selectedEvidence?.sourceId);
  const selectedResponse = data.qualitativeStudies.flatMap((study) => study.responses).find((item) => item.id === selectedEvidence?.qualitativeResponseId);
  function isDescendant(candidateId: string, ancestorId: string) {
    let current = data.affinityGroups.find((item) => item.id === candidateId);
    while (current?.parentId) {
      if (current.parentId === ancestorId) return true;
      current = data.affinityGroups.find((item) => item.id === current?.parentId);
    }
    return false;
  }
  function editGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedGroup) return;
    const form = new FormData(event.currentTarget);
    const parentId = String(form.get("parentId") || "") || null;
    if (parentId === selectedGroup.id || (parentId !== null && isDescendant(parentId, selectedGroup.id))) return;
    const representativeEvidenceId = String(form.get("representativeEvidenceId") || "") || null;
    commit({ ...data, affinityGroups: data.affinityGroups.map((group) => group.id === selectedGroup.id
      ? { ...group, name: String(form.get("name") || "").trim() || group.name, parentId, representativeEvidenceId, insight: String(form.get("insight") || ""), updatedAt: new Date().toISOString() }
      : group) });
  }
  return <>
    <PageHeading section="affinity" count={data.affinityCards.length} />
    {!isExample && <div className="analysis-create-row">
      <form className="compact-form" onSubmit={addCard}>
        <label className="field"><span>Phase 1 근거에서 카드 만들기</span><select value={newEvidenceId} onChange={(event) => setNewEvidenceId(event.target.value)}><option value="">근거 선택</option>{unplacedEvidence.map((evidence) => <option key={evidence.id} value={evidence.id}>{evidence.excerpt.slice(0, 75) || "발췌 미입력"}</option>)}</select></label>
        <button className="button primary" type="submit" disabled={!newEvidenceId}>근거 카드 추가</button>
      </form>
      <form className="compact-form" onSubmit={createGroup}>
        <label className="field"><span>그룹 이름</span><input value={newGroup} onChange={(event) => setNewGroup(event.target.value)} placeholder="예: 이동 접근 부담" /></label>
        <button className="button" type="submit" disabled={!newGroup.trim()}>그룹 추가</button>
      </form>
    </div>}
    <BoardChrome svgRef={svgRef} selectedId={selectedId} history={history} view={view} onPointerDown={() => {}} onPointerMove={pointerMove} onPointerUp={pointerUp}>
      <g className="affinity-unassigned"><text x="24" y="28" className="board-label">미분류 근거 · 그룹 바깥에 놓인 카드는 미분류입니다</text></g>
      {data.affinityGroups.map((group) => {
        const position = dragging?.id === `group:${group.id}` ? dragging : group;
        return <g key={group.id} data-board-id={`group:${group.id}`} transform={`translate(${position.x} ${position.y})`} className={`affinity-group ${selectedId === `group:${group.id}` ? "selected" : ""}`}
          role="button" tabIndex={0} aria-label={`어피니티 그룹 ${group.name}`} onClick={() => setSelectedId(`group:${group.id}`)}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setSelectedId(`group:${group.id}`); }}
          onPointerDown={(event) => pointerDown(event, `group:${group.id}`, group)}>
          <rect width="360" height="270" rx="4" />
          <text x="14" y="25" className="board-group-title">{group.name}</text>
          {group.parentId && <text x="14" y="43" className="board-group-parent">하위 그룹 · {data.affinityGroups.find((item) => item.id === group.parentId)?.name ?? "상위 그룹 없음"}</text>}
          {group.insight && <text x="14" y={group.parentId ? 62 : 45} className="board-group-insight">{group.insight.slice(0, 46)}</text>}
          {group.representativeEvidenceId && <text x="14" y="252" className="board-group-parent">대표 근거 지정됨</text>}
        </g>;
      })}
      {data.affinityCards.map((card) => {
        const evidence = data.evidence.find((item) => item.id === card.evidenceId);
        if (!evidence) return null;
        const position = dragging?.id === `card:${card.id}` ? dragging : card;
        const response = data.qualitativeStudies.flatMap((study) => study.responses).find((item) => item.id === evidence.qualitativeResponseId);
        const marker = card.classification === "exception" || response?.responseType === "exception"
          ? "예외" : card.classification === "contradiction" || response?.responseType === "contradiction" ? "상충" : "";
        return <g key={card.id} data-board-id={`card:${card.id}`} transform={`translate(${position.x} ${position.y})`} role="button" tabIndex={0} aria-label={`근거 카드 ${evidence.excerpt.slice(0, 50)}`} onClick={() => setSelectedId(`card:${card.id}`)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setSelectedId(`card:${card.id}`); }}
          className={`affinity-card ${card.classification} ${selectedId === `card:${card.id}` ? "selected" : ""}`}
          onPointerDown={(event) => pointerDown(event, `card:${card.id}`, card)}>
          <rect width="170" height="88" rx="3" />
          <text x="9" y="17" className="affinity-card-status">{marker || (card.groupId ? "분류됨" : "미분류")}</text>
          <text x="9" y="38" className="affinity-card-copy">{evidence.excerpt.slice(0, 24) || "원문 발췌 미입력"}</text>
          <text x="9" y="55" className="affinity-card-copy">{evidence.excerpt.slice(24, 48)}</text>
          <text x="9" y="76" className="affinity-card-source">{data.sources.find((item) => item.id === evidence.sourceId)?.title.slice(0, 24) ?? "출처 없음"}</text>
        </g>;
      })}
      {!data.affinityCards.length && <text x="420" y="380" className="board-empty-label">근거 목록에서 카드를 추가해 분류를 시작하세요.</text>}
    </BoardChrome>
    <div className="analysis-edit-panel">
      {selectedGroup && <form className="analysis-panel" onSubmit={editGroup}>
        <div className="section-head"><div><span className="eyebrow">AFFINITY GROUP</span><h2>그룹 · 하위 범주 편집</h2></div><button type="button" className="text-button danger-text" onClick={() => {
          if (!window.confirm("그룹을 지울까요? 근거 카드는 보존하고 상위 그룹으로 이동합니다.")) return;
          const parentId = selectedGroup.parentId;
          commit({
            ...data,
            affinityGroups: data.affinityGroups.filter((item) => item.id !== selectedGroup.id).map((item) => item.parentId === selectedGroup.id ? { ...item, parentId, updatedAt: new Date().toISOString() } : item),
            affinityCards: data.affinityCards.map((item) => item.groupId === selectedGroup.id ? { ...item, groupId: parentId, updatedAt: new Date().toISOString() } : item),
            insights: data.insights.map((item) => item.affinityGroupIds.includes(selectedGroup.id) ? { ...item, affinityGroupIds: item.affinityGroupIds.filter((id) => id !== selectedGroup.id), updatedAt: new Date().toISOString() } : item),
          });
          setSelectedId("");
        }}>그룹 삭제</button></div>
        <div className="analysis-form-grid">
          <label className="field"><span>그룹 이름</span><input name="name" defaultValue={selectedGroup.name} required /></label>
          <label className="field"><span>상위 범주</span><select name="parentId" defaultValue={selectedGroup.parentId ?? ""}><option value="">최상위 그룹</option>{data.affinityGroups.filter((item) => item.id !== selectedGroup.id && !isDescendant(item.id, selectedGroup.id)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="field"><span>대표 근거</span><select name="representativeEvidenceId" defaultValue={selectedGroup.representativeEvidenceId ?? ""}><option value="">선택 안 함</option>{data.affinityCards.filter((card) => card.groupId === selectedGroup.id).map((card) => <option key={card.evidenceId} value={card.evidenceId}>{data.evidence.find((item) => item.id === card.evidenceId)?.excerpt.slice(0, 60)}</option>)}</select></label>
          <label className="field"><span>그룹 인사이트</span><textarea name="insight" rows={2} defaultValue={selectedGroup.insight} /></label>
        </div>
        <button className="button primary" type="submit">그룹 저장</button>
      </form>}
      {selectedCard && selectedEvidence && <section className="analysis-panel">
        <div className="section-head"><div><span className="eyebrow">SOURCE REFERENCE · {selectedEvidence.id.slice(0, 8)}</span><h2>근거 카드 분류</h2></div></div>
        {!isExample && <div className="analysis-form-grid">
          <label className="field"><span>분류</span><select value={selectedCard.classification} onChange={(event) => {
            const classification = event.target.value as AffinityCard["classification"];
            commit({ ...data, affinityCards: data.affinityCards.map((item) => item.id === selectedCard.id ? { ...item, classification, updatedAt: new Date().toISOString() } : item) });
          }}><option value="normal">일반 근거</option><option value="contradiction">상충 근거</option><option value="exception">예외 근거</option></select></label>
          <button type="button" className="button danger-text" onClick={() => {
            commit({ ...data, affinityCards: data.affinityCards.filter((item) => item.id !== selectedCard.id), affinityGroups: data.affinityGroups.map((group) => group.representativeEvidenceId === selectedEvidence.id ? { ...group, representativeEvidenceId: null, updatedAt: new Date().toISOString() } : group) });
            setSelectedId("");
          }}>카드만 제거</button>
        </div>}
        <blockquote>{selectedEvidence.excerpt}</blockquote>
        <EvidenceReferences data={data} evidenceIds={[selectedEvidence.id]} navigateToSource={navigateToSource} navigateToQualResponse={navigateToQualResponse} />
        {selectedSource && <p className="table-caption">원본 자료: {selectedSource.title}{selectedResponse ? ` · 응답 ${selectedResponse.id.slice(0, 8)}` : ""}</p>}
      </section>}
    </div>
  </>;
}

function CausePanel({ data, commit, history, isExample, navigateToSource, navigateToQualResponse }: PanelProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [selectedDiagramId, setSelectedDiagramId] = useState("");
  const diagram = data.causeDiagrams.find((item) => item.id === selectedDiagramId) ?? data.causeDiagrams[0];
  const [newDiagramTitle, setNewDiagramTitle] = useState("");
  const [newDiagramType, setNewDiagramType] = useState<CauseDiagramType>("problem-tree");
  const [nodeKind, setNodeKind] = useState<CauseNodeKind>("cause");
  const [selectedId, setSelectedId] = useState("");
  const [dragging, setDragging] = useState<BoardTarget | null>(null);
  const dragOrigin = useRef<BoardDrag | null>(null);
  const [evidenceDraft, setEvidenceDraft] = useState<{ target: "node" | "edge"; ids: string[] }>({ target: "node", ids: [] });
  const [newEdgeEvidenceIds, setNewEdgeEvidenceIds] = useState<string[]>([]);
  const nodes = data.causeNodes.filter((node) => node.diagramId === diagram?.id);
  const edges = data.causeEdges.filter((edge) => edge.diagramId === diagram?.id);
  const view = useBoardView(svgRef);
  function addDiagram(event: FormEvent) {
    event.preventDefault();
    if (!newDiagramTitle.trim()) return;
    const created = createEntity<Omit<CauseDiagram, "id" | "createdAt" | "updatedAt">>({ title: newDiagramTitle.trim(), type: newDiagramType });
    const templateNodes = DIAGRAM_TEMPLATES[newDiagramType].map(({ kind, title, x, y }) => createEntity({
      diagramId: created.id,
      kind,
      title,
      description: "",
      rationale: "",
      confidence: "hypothesis" as const,
      evidenceIds: [],
      x,
      y,
    }));
    commit({ ...data, causeDiagrams: [...data.causeDiagrams, created], causeNodes: [...data.causeNodes, ...templateNodes] });
    setSelectedDiagramId(created.id);
    setNewDiagramTitle("");
  }
  function addNode() {
    if (!diagram) return;
    const index = nodes.length;
    const node = createEntity<Omit<CauseNode, "id" | "createdAt" | "updatedAt">>({
      diagramId: diagram.id,
      kind: nodeKind,
      title: NODE_LABELS[nodeKind],
      description: "",
      rationale: "",
      confidence: "hypothesis",
      evidenceIds: [],
      x: 100 + (index % 3) * 340,
      y: 90 + Math.floor(index / 3) * 185,
    });
    commit({ ...data, causeNodes: [...data.causeNodes, node] });
    setSelectedId(`node:${node.id}`);
  }
  function pointerDown(event: ReactPointerEvent<SVGElement>, node: CauseNode) {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = view.worldPoint(event);
    dragOrigin.current = { id: node.id, x: node.x, y: node.y, pointerX: start.x, pointerY: start.y };
    setDragging({ id: node.id, x: node.x, y: node.y });
    setSelectedId(`node:${node.id}`);
  }
  function pointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!dragOrigin.current) return;
    const point = view.worldPoint(event);
    setDragging({ id: dragOrigin.current.id, x: dragOrigin.current.x + point.x - dragOrigin.current.pointerX, y: dragOrigin.current.y + point.y - dragOrigin.current.pointerY });
  }
  function pointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const origin = dragOrigin.current;
    if (!origin) return;
    const point = view.worldPoint(event);
    const dx = point.x - origin.pointerX;
    const dy = point.y - origin.pointerY;
    if (Math.abs(dx) + Math.abs(dy) > 1) {
      commit({ ...data, causeNodes: data.causeNodes.map((node) => node.id === origin.id ? { ...node, x: origin.x + dx, y: origin.y + dy, updatedAt: new Date().toISOString() } : node) });
    }
    dragOrigin.current = null;
    setDragging(null);
  }
  const selectedNode = nodes.find((node) => selectedId === `node:${node.id}`);
  const selectedEdge = edges.find((edge) => selectedId === `edge:${edge.id}`);
  function saveNode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedNode) return;
    const form = new FormData(event.currentTarget);
    const evidenceIds = form.getAll("evidenceId").map(String);
    commit({ ...data, causeNodes: data.causeNodes.map((node) => node.id === selectedNode.id ? {
      ...node,
      title: String(form.get("title") || "").trim() || node.title,
      kind: String(form.get("kind")) as CauseNodeKind,
      description: String(form.get("description") || ""),
      rationale: String(form.get("rationale") || ""),
      confidence: String(form.get("confidence")) as AnalysisConfidence,
      evidenceIds,
      updatedAt: new Date().toISOString(),
    } : node) });
  }
  function saveEdge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedEdge) return;
    const form = new FormData(event.currentTarget);
    commit({ ...data, causeEdges: data.causeEdges.map((edge) => edge.id === selectedEdge.id ? {
      ...edge,
      relation: String(form.get("relation")) as CauseRelation,
      rationale: String(form.get("rationale") || ""),
      confidence: String(form.get("confidence")) as AnalysisConfidence,
      evidenceIds: form.getAll("evidenceId").map(String),
      updatedAt: new Date().toISOString(),
    } : edge) });
  }
  function addEdge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!diagram || nodes.length < 2) return;
    const form = new FormData(event.currentTarget);
    const sourceNodeId = String(form.get("sourceNodeId") || "");
    const targetNodeId = String(form.get("targetNodeId") || "");
    if (!sourceNodeId || !targetNodeId || sourceNodeId === targetNodeId) return;
    const edge = createEntity<Omit<CauseEdge, "id" | "createdAt" | "updatedAt">>({
      diagramId: diagram.id,
      sourceNodeId,
      targetNodeId,
      relation: String(form.get("relation")) as CauseRelation,
      rationale: String(form.get("rationale") || ""),
      confidence: String(form.get("confidence")) as AnalysisConfidence,
      evidenceIds: newEdgeEvidenceIds,
    });
    commit({ ...data, causeEdges: [...data.causeEdges, edge] });
    setSelectedId(`edge:${edge.id}`);
    setNewEdgeEvidenceIds([]);
    event.currentTarget.reset();
  }
  const edgeNode = (id: string) => nodes.find((node) => node.id === id);
  return <>
    <PageHeading section="causes" count={data.causeDiagrams.length} />
    {!isExample && <div className="analysis-create-row">
      <label className="field"><span>분석 유형</span><select value={newDiagramType} onChange={(event) => setNewDiagramType(event.target.value as CauseDiagramType)}>{Object.entries(DIAGRAM_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <form className="compact-form" onSubmit={addDiagram}><label className="field"><span>다이어그램 이름</span><input value={newDiagramTitle} onChange={(event) => setNewDiagramTitle(event.target.value)} placeholder="분석 제목" /></label><button className="button primary" type="submit" disabled={!newDiagramTitle.trim()}>다이어그램 추가</button></form>
      {diagram && <label className="field"><span>편집 중인 다이어그램</span><select value={diagram.id} onChange={(event) => { setSelectedDiagramId(event.target.value); setSelectedId(""); }}>{data.causeDiagrams.map((item) => <option key={item.id} value={item.id}>{DIAGRAM_LABELS[item.type]} · {item.title}</option>)}</select></label>}
    </div>}
    {!diagram ? <div className="empty-state"><strong>원인 분석을 시작하세요</strong><p>문제 트리, 원인·결과, 이해관계자, 사용자·공간 환경 템플릿을 만들 수 있습니다.</p></div> : <>
      <div className="cause-actions">
        {!isExample && <><label className="field"><span>새 노드 유형</span><select value={nodeKind} onChange={(event) => setNodeKind(event.target.value as CauseNodeKind)}>{Object.entries(NODE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button className="button" type="button" onClick={addNode}>＋ 노드 추가</button></>}
        <strong>{DIAGRAM_LABELS[diagram.type]} · {diagram.title}</strong>
      </div>
      <BoardChrome svgRef={svgRef} selectedId={selectedId} history={history} view={view} onPointerDown={() => {}} onPointerMove={pointerMove} onPointerUp={pointerUp} className="cause-board-wrap">
        {edges.map((edge) => {
          const source = edgeNode(edge.sourceNodeId);
          const target = edgeNode(edge.targetNodeId);
          if (!source || !target) return null;
          const sx = source.x + 130; const sy = source.y + 52; const tx = target.x + 130; const ty = target.y + 52;
          const middleX = (sx + tx) / 2; const middleY = (sy + ty) / 2;
          return <g data-board-id={`edge:${edge.id}`} key={edge.id} className={`cause-edge ${selectedId === `edge:${edge.id}` ? "selected" : ""}`} role="button" tabIndex={0} aria-label={`${RELATION_LABELS[edge.relation]} 연결`} onClick={() => setSelectedId(`edge:${edge.id}`)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setSelectedId(`edge:${edge.id}`); }}>
            <path d={`M ${sx} ${sy} L ${tx} ${ty}`} markerEnd="url(#cause-arrow)" />
            <rect x={middleX - 57} y={middleY - 13} width="114" height="23" rx="3" />
            <text x={middleX} y={middleY + 3} textAnchor="middle">{RELATION_LABELS[edge.relation]} · {CONFIDENCE_LABELS[edge.confidence]}</text>
          </g>;
        })}
        {nodes.map((node) => {
          const position = dragging?.id === node.id ? dragging : node;
          return <g key={node.id} data-board-id={`node:${node.id}`} transform={`translate(${position.x} ${position.y})`}
            className={`cause-node ${node.confidence} ${selectedId === `node:${node.id}` ? "selected" : ""}`}
            role="button" tabIndex={0} aria-label={`노드 ${node.title}`} onClick={() => setSelectedId(`node:${node.id}`)}
            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setSelectedId(`node:${node.id}`); }}
            onPointerDown={(event) => pointerDown(event, node)}>
            <rect width="260" height="104" rx="5" />
            <text x="12" y="20" className="cause-node-kind">{NODE_LABELS[node.kind]} · {CONFIDENCE_LABELS[node.confidence]}</text>
            <text x="12" y="44" className="cause-node-title">{node.title.slice(0, 28)}</text>
            <text x="12" y="66" className="cause-node-copy">{node.description.slice(0, 32)}</text>
            <text x="12" y="88" className="cause-node-copy">근거 {node.evidenceIds.length}개</text>
          </g>;
        })}
        {!nodes.length && <text x="400" y="360" className="board-empty-label">노드를 추가해 분석 구조를 만드세요.</text>}
      </BoardChrome>
      {!isExample && <form className="analysis-panel cause-edge-form" onSubmit={addEdge}>
        <div className="section-head"><div><span className="eyebrow">DIRECTED RELATION</span><h2>방향 연결 추가</h2></div></div>
        <div className="analysis-form-grid">
          <label className="field"><span>시작 노드</span><select name="sourceNodeId" required>{nodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}</select></label>
          <label className="field"><span>도착 노드</span><select name="targetNodeId" required>{nodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}</select></label>
          <label className="field"><span>관계 유형</span><select name="relation">{Object.entries(RELATION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="field"><span>근거 수준</span><select name="confidence">{Object.entries(CONFIDENCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="field"><span>판단 이유</span><textarea name="rationale" rows={2} /></label>
          <EvidencePicker data={data} selected={newEdgeEvidenceIds} onChange={setNewEdgeEvidenceIds} />
          <NodeEvidenceHiddenInput selected={newEdgeEvidenceIds} />
        </div>
        <button className="button" type="submit" disabled={nodes.length < 2}>연결 만들기</button>
      </form>}
      {selectedNode && <form className="analysis-panel" onSubmit={saveNode}>
        <div className="section-head"><div><span className="eyebrow">CAUSE NODE</span><h2>노드 편집 · {selectedNode.id.slice(0, 8)}</h2></div><button type="button" className="text-button danger-text" onClick={() => {
          commit({ ...data, causeNodes: data.causeNodes.filter((node) => node.id !== selectedNode.id), causeEdges: data.causeEdges.filter((edge) => edge.sourceNodeId !== selectedNode.id && edge.targetNodeId !== selectedNode.id), insights: data.insights.map((insight) => insight.causeNodeIds.includes(selectedNode.id) ? { ...insight, causeNodeIds: insight.causeNodeIds.filter((id) => id !== selectedNode.id), updatedAt: new Date().toISOString() } : insight) });
          setSelectedId("");
        }}>노드 삭제</button></div>
        <div className="analysis-form-grid">
          <label className="field"><span>노드 제목</span><input name="title" defaultValue={selectedNode.title} required /></label>
          <label className="field"><span>노드 유형</span><select name="kind" defaultValue={selectedNode.kind}>{Object.entries(NODE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="field"><span>근거 구분</span><select name="confidence" defaultValue={selectedNode.confidence}>{Object.entries(CONFIDENCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="field"><span>설명</span><textarea name="description" rows={3} defaultValue={selectedNode.description} /></label>
          <label className="field"><span>판단 이유 / 검증할 질문</span><textarea name="rationale" rows={3} defaultValue={selectedNode.rationale} /></label>
          <EvidencePicker data={data} selected={nodeEvidenceDraftFor(selectedNode)} onChange={(ids) => {
            setNodeEvidenceDraft(ids);
          }} />
          <NodeEvidenceHiddenInput selected={nodeEvidenceDraftFor(selectedNode)} />
        </div>
        <button className="button primary" type="submit">노드 저장</button>
        <EvidenceReferences data={data} evidenceIds={selectedNode.evidenceIds} navigateToSource={navigateToSource} navigateToQualResponse={navigateToQualResponse} />
      </form>}
      {selectedEdge && <form className="analysis-panel" onSubmit={saveEdge}>
        <div className="section-head"><div><span className="eyebrow">CAUSE EDGE · {edgeNode(selectedEdge.sourceNodeId)?.title} → {edgeNode(selectedEdge.targetNodeId)?.title}</span><h2>연결 편집</h2></div><button type="button" className="text-button danger-text" onClick={() => {
          commit({ ...data, causeEdges: data.causeEdges.filter((edge) => edge.id !== selectedEdge.id) });
          setSelectedId("");
        }}>연결 삭제</button></div>
        <div className="analysis-form-grid">
          <label className="field"><span>관계 유형</span><select name="relation" defaultValue={selectedEdge.relation}>{Object.entries(RELATION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="field"><span>근거 구분</span><select name="confidence" defaultValue={selectedEdge.confidence}>{Object.entries(CONFIDENCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="field"><span>판단 이유</span><textarea name="rationale" rows={3} defaultValue={selectedEdge.rationale} /></label>
          <EvidencePicker data={data} selected={edgeEvidenceDraftFor(selectedEdge)} onChange={(ids) => setEdgeEvidenceDraft(ids)} />
          <NodeEvidenceHiddenInput selected={edgeEvidenceDraftFor(selectedEdge)} />
        </div>
        <button className="button primary" type="submit">연결 저장</button>
        <EvidenceReferences data={data} evidenceIds={selectedEdge.evidenceIds} navigateToSource={navigateToSource} navigateToQualResponse={navigateToQualResponse} />
      </form>}
    </>}
  </>;

  // These state holders are declared here through helpers to keep evidence selection stable while the form is edited.
  function setNodeEvidenceDraft(ids: string[]) { setEvidenceDraft({ target: "node", ids }); }
  function setEdgeEvidenceDraft(ids: string[]) { setEvidenceDraft({ target: "edge", ids }); }
  function nodeEvidenceDraftFor(node: CauseNode) { return evidenceDraft.target === "node" && selectedId === `node:${node.id}` ? evidenceDraft.ids : node.evidenceIds; }
  function edgeEvidenceDraftFor(edge: CauseEdge) { return evidenceDraft.target === "edge" && selectedId === `edge:${edge.id}` ? evidenceDraft.ids : edge.evidenceIds; }
}

function NodeEvidenceHiddenInput({ selected }: { selected: string[] }) {
  return <div className="visually-hidden">{selected.map((id) => <input key={id} type="checkbox" name="evidenceId" value={id} checked readOnly />)}</div>;
}

function InsightPanel({ data, commit, history, isExample, navigateToSource, navigateToQualResponse }: PanelProps) {
  const [selectedId, setSelectedId] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editingTitle, setEditingTitle] = useState("");
  const insight = creating ? undefined : data.insights.find((item) => item.id === selectedId) ?? (!selectedId ? data.insights[0] : undefined);
  const links = insight ? data.insightEvidenceLinks.filter((item) => item.insightId === insight.id) : [];
  function openNew() {
    setSelectedId("");
    setEditingTitle("");
    setEditing(false);
    setCreating(true);
  }
  return <>
    <PageHeading section="insights" count={data.insights.length} />
    <div className="analysis-create-row">
      <label className="field"><span>인사이트 선택</span><select value={insight?.id ?? ""} onChange={(event) => { setSelectedId(event.target.value); setCreating(false); setEditing(false); }}>{data.insights.map((item) => <option value={item.id} key={item.id}>{item.title || "제목 없는 인사이트"}</option>)}</select></label>
      {!isExample && <button type="button" className="button primary" onClick={openNew}>＋ 인사이트 등록</button>}
    </div>
    <div className="analysis-board-toolbar"><HistoryButtons history={history} /></div>
    {creating && !isExample && <InsightEditor data={data} initialTitle={editingTitle} onCancel={() => setCreating(false)} onSave={(draft, evidenceLinks) => {
      const created = createEntity(draft);
      const newLinks = evidenceLinks.map((link) => createEntity({ insightId: created.id, ...link }));
      commit({ ...data, insights: [...data.insights, created], insightEvidenceLinks: [...data.insightEvidenceLinks, ...newLinks] });
      setSelectedId(created.id);
      setCreating(false);
      setEditing(false);
    }} />}
    {insight ? <>
      {!isExample && !creating && editing && <InsightEditor key={insight.id} data={data} initial={insight} initialTitle={insight.title} initialEvidenceLinks={links} onCancel={() => setEditing(false)} onSave={(draft, evidenceLinks) => {
        const updated = { ...insight, ...draft, updatedAt: new Date().toISOString() };
        const newLinks = evidenceLinks.map((link) => createEntity({ insightId: insight.id, ...link }));
        commit({ ...data, insights: data.insights.map((item) => item.id === insight.id ? updated : item), insightEvidenceLinks: [...data.insightEvidenceLinks.filter((item) => item.insightId !== insight.id), ...newLinks] });
        setEditing(false);
      }} />}
      <InsightConnections data={data} insight={insight} links={links} history={history} navigateToSource={navigateToSource} navigateToQualResponse={navigateToQualResponse} />
      {!isExample && !creating && !editing && <button className="button" type="button" onClick={() => setEditing(true)}>인사이트 수정</button>}
      {!isExample && <button className="button danger-text" type="button" onClick={() => {
        if (!window.confirm("인사이트와 이 인사이트의 근거 연결을 삭제할까요? 원본 자료와 근거는 삭제되지 않습니다.")) return;
        commit({ ...data, insights: data.insights.filter((item) => item.id !== insight.id), insightEvidenceLinks: data.insightEvidenceLinks.filter((item) => item.insightId !== insight.id), spatialOpportunities: data.spatialOpportunities.filter((item) => item.insightId !== insight.id) });
        setSelectedId("");
      }}>인사이트 삭제</button>}
    </> : !creating && <div className="empty-state"><strong>아직 등록된 인사이트가 없습니다</strong><p>시스템은 인사이트를 자동 생성하지 않습니다. 조사와 분석을 바탕으로 직접 기록하세요.</p></div>}
    {isExample && <p className="analysis-hint">예시 데이터에는 분석 결과가 자동 생성되지 않습니다.</p>}
  </>;
}

type InsightDraft = Omit<Insight, "id" | "createdAt" | "updatedAt">;
type InsightTextField = "observation" | "users" | "context" | "repeatedPattern" | "interpretation" | "solutionLimits" | "spatialImplication" | "validationNeeded";
type EvidenceLinkDraft = { evidenceId: string; relation: EvidenceLinkRelation };

function InsightEditor({
  data,
  initial,
  initialTitle,
  initialEvidenceLinks = [],
  onCancel,
  onSave,
}: {
  data: WorkspaceData;
  initial?: Insight;
  initialTitle: string;
  initialEvidenceLinks?: InsightEvidenceLink[];
  onCancel: () => void;
  onSave: (draft: InsightDraft, links: EvidenceLinkDraft[]) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [textDraft, setTextDraft] = useState<Partial<InsightDraft>>({});
  const [evidenceRelations, setEvidenceRelations] = useState<Record<string, EvidenceLinkRelation>>(
    Object.fromEntries(initialEvidenceLinks.map((link) => [link.evidenceId, link.relation])),
  );
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const arrays = (name: string) => form.getAll(name).map(String);
    const draft: InsightDraft = {
      title: title.trim(),
      observation: textDraft.observation ?? initial?.observation ?? "",
      users: textDraft.users ?? initial?.users ?? "",
      context: textDraft.context ?? initial?.context ?? "",
      repeatedPattern: textDraft.repeatedPattern ?? initial?.repeatedPattern ?? "",
      interpretation: textDraft.interpretation ?? initial?.interpretation ?? "",
      solutionLimits: textDraft.solutionLimits ?? initial?.solutionLimits ?? "",
      spatialImplication: textDraft.spatialImplication ?? initial?.spatialImplication ?? "",
      validationNeeded: textDraft.validationNeeded ?? initial?.validationNeeded ?? "",
      affinityGroupIds: arrays("affinityGroupId"),
      causeNodeIds: arrays("causeNodeId"),
      quantitativeDatasetIds: arrays("quantitativeDatasetId"),
      qualitativeStudyIds: arrays("qualitativeStudyId"),
    };
    onSave(draft, Object.entries(evidenceRelations).map(([evidenceId, relation]) => ({ evidenceId, relation })));
  }
  const fields: { key: InsightTextField; label: string }[] = [
    { key: "observation", label: "관찰 현상" }, { key: "users", label: "관련 사용자" },
    { key: "context", label: "발생 맥락" }, { key: "repeatedPattern", label: "반복 패턴" },
    { key: "interpretation", label: "사용자 해석" }, { key: "solutionLimits", label: "기존 해결의 한계" },
    { key: "spatialImplication", label: "공간 디자인 시사점" }, { key: "validationNeeded", label: "추가 검증 사항" },
  ];
  return <form className="analysis-panel" onSubmit={save}>
    <div className="section-head"><div><span className="eyebrow">INSIGHT RECORD</span><h2>{initial ? "인사이트 수정" : "인사이트 작성"}</h2></div></div>
    <div className="analysis-form-grid">
      <label className="field"><span>인사이트 제목</span><input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
      {fields.map((field) => <Field key={field.key} label={field.label} value={textDraft[field.key] ?? initial?.[field.key] ?? ""} onChange={(value) => setFieldValue(field.key, value)} />)}
    </div>
    <div className="analysis-link-grid">
      <ReferenceChecklist label="연결 어피니티 그룹" name="affinityGroupId" items={data.affinityGroups.map((item) => ({ id: item.id, label: item.name }))} selected={initial?.affinityGroupIds ?? []} />
      <ReferenceChecklist label="연결 원인 분석 노드" name="causeNodeId" items={data.causeNodes.map((item) => ({ id: item.id, label: item.title }))} selected={initial?.causeNodeIds ?? []} />
      <ReferenceChecklist label="정량 분석" name="quantitativeDatasetId" items={data.quantitativeDatasets.map((item) => ({ id: item.id, label: item.name }))} selected={initial?.quantitativeDatasetIds ?? []} />
      <ReferenceChecklist label="정성 분석" name="qualitativeStudyId" items={data.qualitativeStudies.map((item) => ({ id: item.id, label: item.title }))} selected={initial?.qualitativeStudyIds ?? []} />
    </div>
    <fieldset className="field checkbox-field"><legend>지지·상충·예외 Evidence 연결 (다대다)</legend>
      {data.evidence.map((evidence) => <label className="insight-evidence-choice" key={evidence.id}>
        <input type="checkbox" checked={Boolean(evidenceRelations[evidence.id])} onChange={(event) => setEvidenceRelations((current) => {
          const next = { ...current };
          if (event.target.checked) next[evidence.id] = "support";
          else delete next[evidence.id];
          return next;
        })} />
        <span>{evidence.excerpt.slice(0, 110) || "원문 발췌 미입력"}</span>
        {evidenceRelations[evidence.id] && <select aria-label="근거 관계" value={evidenceRelations[evidence.id]} onChange={(event) => setEvidenceRelations((current) => ({ ...current, [evidence.id]: event.target.value as EvidenceLinkRelation }))}>
          <option value="support">지지</option><option value="contradiction">상충</option><option value="exception">예외</option>
        </select>}
      </label>)}
      {!data.evidence.length && <small className="muted">연결할 Evidence가 없습니다. 인사이트는 근거 없이도 초안으로 저장할 수 있습니다.</small>}
    </fieldset>
    <div className="form-actions"><button className="button quiet" type="button" onClick={onCancel}>취소</button><button className="button primary" type="submit" disabled={!title.trim()}>인사이트 저장</button></div>
  </form>;

  function setFieldValue(key: InsightTextField, value: string) {
    setTextDraft((current) => ({ ...current, [key]: value }));
  }
}

function ReferenceChecklist({ label, name, items, selected }: { label: string; name: string; items: { id: string; label: string }[]; selected: string[] }) {
  return <fieldset className="field checkbox-field"><legend>{label}</legend>{items.length
    ? <div className="checkbox-list">{items.map((item) => <label key={item.id}><input type="checkbox" name={name} value={item.id} defaultChecked={selected.includes(item.id)} />{item.label}</label>)}</div>
    : <small className="muted">연결할 분석 결과가 없습니다.</small>}</fieldset>;
}

function InsightConnections({ data, insight, links, history, navigateToSource, navigateToQualResponse }: {
  data: WorkspaceData;
  insight: Insight;
  links: InsightEvidenceLink[];
  history: PanelProps["history"];
  navigateToSource: (id: string) => void;
  navigateToQualResponse: (id: string) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [selectedId, setSelectedId] = useState("");
  const view = useBoardView(svgRef);
  const connectedGroups = data.affinityGroups.filter((item) => insight.affinityGroupIds.includes(item.id));
  const connectedNodes = data.causeNodes.filter((item) => insight.causeNodeIds.includes(item.id));
  const connectedDatasets = data.quantitativeDatasets.filter((item) => insight.quantitativeDatasetIds.includes(item.id));
  const connectedStudies = data.qualitativeStudies.filter((item) => insight.qualitativeStudyIds.includes(item.id));
  const graphNodes: { id: string; label: string; subtitle: string; x: number; y: number; relation: string }[] = [
    ...links.flatMap((link, index) => {
      const evidence = data.evidence.find((item) => item.id === link.evidenceId);
      return evidence ? [{ id: `evidence:${evidence.id}`, label: evidence.excerpt.slice(0, 32) || "Evidence", subtitle: link.relation === "support" ? "지지 근거" : link.relation === "contradiction" ? "상충 근거" : "예외 근거", x: 35, y: 65 + index * 108, relation: link.relation }] : [];
    }),
    ...connectedGroups.map((item, index) => ({ id: `group:${item.id}`, label: item.name, subtitle: "어피니티 그룹", x: 900, y: 55 + index * 92, relation: "analysis" })),
    ...connectedNodes.map((item, index) => ({ id: `node:${item.id}`, label: item.title, subtitle: `${NODE_LABELS[item.kind]} · ${CONFIDENCE_LABELS[item.confidence]}`, x: 900, y: 390 + index * 92, relation: "analysis" })),
    ...connectedDatasets.map((item, index) => ({ id: `dataset:${item.id}`, label: item.name, subtitle: "정량 데이터셋", x: 330 + index * 240, y: 635, relation: "analysis" })),
    ...connectedStudies.map((item, index) => ({ id: `study:${item.id}`, label: item.title, subtitle: "정성 분석", x: 330 + (connectedDatasets.length + index) * 240, y: 635, relation: "analysis" })),
  ];
  const missing = !links.some((link) => link.relation === "support") || !insight.observation.trim() || !insight.repeatedPattern.trim();
  return <section className="analysis-panel insight-summary">
    <div className="section-head"><div><span className="eyebrow">EVIDENCE TRACEABILITY</span><h2>{insight.title}</h2></div><span className="count-chip">{links.length} 근거</span></div>
    {missing && <div className="analysis-hint warning-copy" role="status">근거 누락: 관찰 현상·반복 패턴 또는 지지 근거가 비어 있습니다. 이 상태는 자동 검증 결과가 아니라 입력 누락 알림입니다.</div>}
    <h3 className="analysis-graph-title">인사이트와 분석·근거 관계</h3>
    <BoardChrome svgRef={svgRef} selectedId={selectedId} history={history} view={view} className="insight-graph-board" onPointerDown={() => {}} onPointerMove={() => {}} onPointerUp={() => {}}>
      {graphNodes.map((node) => <g key={`link-${node.id}`} className={`insight-graph-edge ${node.relation}`}><path d={`M 600 370 L ${node.x + 105} ${node.y + 32}`} /></g>)}
      <g data-board-id="insight:center" className="insight-graph-node center" role="button" tabIndex={0} aria-label={`인사이트 ${insight.title}`} onClick={() => setSelectedId("insight:center")}>
        <rect x="475" y="315" width="250" height="110" rx="6" />
        <text x="490" y="343" className="insight-graph-label">{insight.title.slice(0, 28)}</text>
        <text x="490" y="368" className="insight-graph-copy">인사이트</text>
        <text x="490" y="397" className="insight-graph-copy">근거 {links.length}개 · 분석 연결 {insight.affinityGroupIds.length + insight.causeNodeIds.length + insight.quantitativeDatasetIds.length + insight.qualitativeStudyIds.length}개</text>
      </g>
      {graphNodes.map((node) => <g key={node.id} data-board-id={node.id} transform={`translate(${node.x} ${node.y})`} className={`insight-graph-node ${node.relation} ${selectedId === node.id ? "selected" : ""}`} role="button" tabIndex={0} aria-label={`${node.subtitle}: ${node.label}`} onClick={() => setSelectedId(node.id)}>
        <rect width="210" height="66" rx="4" />
        <text x="10" y="24" className="insight-graph-label">{node.label}</text>
        <text x="10" y="47" className="insight-graph-copy">{node.subtitle}</text>
      </g>)}
      {!graphNodes.length && <text x="490" y="490" className="board-empty-label">인사이트를 Evidence·분석 결과와 연결하면 관계가 표시됩니다.</text>}
    </BoardChrome>
    <div className="insight-evidence-list">{links.map((link) => {
      const evidence = data.evidence.find((item) => item.id === link.evidenceId);
      if (!evidence) return null;
      return <article key={link.id} className={`insight-evidence ${link.relation}`}>
        <span className={`relation-chip ${link.relation === "support" ? "support" : link.relation === "contradiction" ? "refute" : "condition"}`}>{link.relation === "support" ? "지지" : link.relation === "contradiction" ? "상충" : "예외"}</span>
        <p>{evidence.excerpt}</p>
        <EvidenceReferences data={data} evidenceIds={[evidence.id]} navigateToSource={navigateToSource} navigateToQualResponse={navigateToQualResponse} />
      </article>;
    })}</div>
    <div className="analysis-link-grid">
      <RelationSummary label="어피니티 그룹" values={connectedGroups.map((item) => item.name)} />
      <RelationSummary label="원인 분석 노드" values={connectedNodes.map((item) => item.title)} />
      <RelationSummary label="정량 데이터셋" values={connectedDatasets.map((item) => item.name)} />
      <RelationSummary label="정성 분석" values={connectedStudies.map((item) => item.title)} />
    </div>
  </section>;
}

function RelationSummary({ label, values }: { label: string; values: string[] }) {
  return <div className="analysis-relation-summary"><strong>{label}</strong><span>{values.length ? values.join(" · ") : "연결 없음"}</span></div>;
}

function SpatialPanel({ data, commit, isExample }: PanelProps) {
  const [selectedInsightId, setSelectedInsightId] = useState("");
  const insight = data.insights.find((item) => item.id === selectedInsightId) ?? data.insights[0];
  const existing = data.spatialOpportunities.find((item) => item.insightId === insight?.id);
  const empty: Omit<SpatialOpportunity, "id" | "createdAt" | "updatedAt"> = {
    insightId: insight?.id ?? "",
    problemSpace: "",
    affectedBehavior: "",
    unmetNeed: "",
    changeableConditions: "",
    nonSpatialNeeds: "",
    potentialPrograms: "",
    expectedEffects: "",
    validationMethod: "",
    limitations: "",
  };
  return <>
    <PageHeading section="spatial" count={data.spatialOpportunities.length} />
    <div className="analysis-create-row">
      <label className="field"><span>검토할 인사이트</span><select value={insight?.id ?? ""} onChange={(event) => setSelectedInsightId(event.target.value)}>{data.insights.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
    </div>
    {!insight ? <div className="empty-state"><strong>먼저 인사이트를 등록하세요</strong><p>문제 진술만으로 공간 개입을 확정하지 않습니다. 근거와 해석을 정리한 뒤 가능성과 한계를 검토합니다.</p></div> : <>
      <div className="analysis-panel spatial-caution"><strong>{insight.title}</strong><p>이 기록은 설계 필요성을 확정하지 않습니다. 공간에서 바꿀 조건과 공간 외부의 제도·운영·경제적 지원을 함께 구분합니다.</p></div>
      {!isExample ? <SpatialOpportunityEditor key={insight.id} initial={existing ?? empty} onSave={(draft) => {
        const opportunity = existing
          ? { ...existing, ...draft, updatedAt: new Date().toISOString() }
          : createEntity(draft);
        commit({ ...data, spatialOpportunities: [...data.spatialOpportunities.filter((item) => item.insightId !== insight.id), opportunity] });
      }} /> : existing ? <SpatialSummary item={existing} /> : <div className="small-empty">이 예시 인사이트에는 공간 개입 검토가 없습니다.</div>}
    </>}
  </>;
}

function SpatialOpportunityEditor({ initial, onSave }: { initial: Omit<SpatialOpportunity, "id" | "createdAt" | "updatedAt">; onSave: (draft: Omit<SpatialOpportunity, "id" | "createdAt" | "updatedAt">) => void }) {
  const [values, setValues] = useState(initial);
  const fields: { key: keyof Omit<SpatialOpportunity, "id" | "createdAt" | "updatedAt">; label: string }[] = [
    { key: "problemSpace", label: "문제 발생 공간·환경" },
    { key: "affectedBehavior", label: "영향받는 사용자 행동" },
    { key: "unmetNeed", label: "미충족 요구" },
    { key: "changeableConditions", label: "공간 디자인으로 변경 가능한 환경 조건" },
    { key: "nonSpatialNeeds", label: "정책·운영·경제 등 공간 외 해결 필요" },
    { key: "potentialPrograms", label: "잠재 공간 기능·프로그램" },
    { key: "expectedEffects", label: "예상 효과" },
    { key: "validationMethod", label: "효과 검증 방법" },
    { key: "limitations", label: "공간적 해결의 한계" },
  ];
  return <form className="analysis-panel" onSubmit={(event) => {
    event.preventDefault();
    onSave({
      insightId: values.insightId,
      problemSpace: values.problemSpace,
      affectedBehavior: values.affectedBehavior,
      unmetNeed: values.unmetNeed,
      changeableConditions: values.changeableConditions,
      nonSpatialNeeds: values.nonSpatialNeeds,
      potentialPrograms: values.potentialPrograms,
      expectedEffects: values.expectedEffects,
      validationMethod: values.validationMethod,
      limitations: values.limitations,
    });
  }}>
    <div className="section-head"><div><span className="eyebrow">SPATIAL INTERVENTION REVIEW</span><h2>{"id" in initial ? "검토 내용 수정" : "개입 가능성 검토"}</h2></div></div>
    <div className="analysis-form-grid">{fields.map((field) => <Field key={field.key} label={field.label} value={values[field.key] as string} onChange={(value) => setValues((current) => ({ ...current, [field.key]: value }))} rows={field.key === "nonSpatialNeeds" || field.key === "limitations" ? 3 : 2} />)}</div>
    <div className="form-actions"><button className="button primary" type="submit">공간 개입 검토 저장</button></div>
  </form>;
}

function SpatialSummary({ item }: { item: SpatialOpportunity }) {
  return <dl className="spatial-summary">{[
    ["문제 발생 공간·환경", item.problemSpace], ["영향 사용자 행동", item.affectedBehavior], ["미충족 요구", item.unmetNeed],
    ["변경 가능한 환경 조건", item.changeableConditions], ["공간 외 해결 필요", item.nonSpatialNeeds], ["잠재 공간 프로그램", item.potentialPrograms],
    ["예상 효과", item.expectedEffects], ["효과 검증 방법", item.validationMethod], ["공간적 해결 한계", item.limitations],
  ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "미기록"}</dd></div>)}</dl>;
}
