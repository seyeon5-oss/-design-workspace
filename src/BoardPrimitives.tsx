import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject, type WheelEvent } from "react";

export type BoardTarget = { id: string; x: number; y: number };
export type BoardDrag = BoardTarget & { pointerX: number; pointerY: number };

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
    clone.setAttribute("viewBox", box ? `${box.x - padding} ${box.y - padding} ${width} ${height}` : "0 0 1200 760");
    clone.querySelector(".board-transform")?.setAttribute("transform", "translate(0 0) scale(1)");
    if (selected) {
      const match = [...clone.querySelectorAll<SVGGElement>("[data-board-id]")].find((item) => item.dataset.boardId === selectedId);
      match?.removeAttribute("transform");
      clone.querySelector(".board-transform")?.replaceChildren(match?.cloneNode(true) ?? document.createElementNS("http://www.w3.org/2000/svg", "g"));
    }
    const inlineStyle = document.createElementNS("http://www.w3.org/2000/svg", "style");
    inlineStyle.textContent = `
      text { font-family: Segoe UI, Malgun Gothic, sans-serif; }
      .affinity-group > rect { fill:#e8ebf6; stroke:#b8bdcd; stroke-width:1.5; stroke-dasharray:5 4; }
      .board-group-title { fill:#303e60; font-size:15px; font-weight:600; }
      .board-group-parent,.board-group-insight { fill:#687496; font-size:10px; }
      .affinity-card rect { fill:#fffefa; stroke:#bfc7e3; stroke-width:1.5; }
      .affinity-card.contradiction rect { fill:#fff7f4; stroke:#c7877f; }
      .affinity-card.exception rect { fill:#fffbef; stroke:#c4a261; }
      .affinity-card-status { fill:#657091; font-size:9px; font-weight:600; }
      .affinity-card-copy { fill:#36476f; font-size:10px; }
      .affinity-card-source { fill:#7b85a3; font-size:8px; }
      .cause-node rect,.argument-node rect { fill:#f6f8fe; stroke:#979fb6; stroke-width:1.5; }
      .cause-node.documented rect { fill:#e9ecf8; stroke:#556bb3; }
      .cause-node.interpretation rect { fill:#f0f1f5; stroke:#8290aa; }
      .cause-node.hypothesis rect { fill:#fbf4e7; stroke:#b89a62; stroke-dasharray:5 3; }
      .cause-node-kind,.cause-node-copy,.argument-node-kind { fill:#636e8e; font-size:9px; }
      .cause-node-title,.argument-node-title { fill:#2b3857; font-size:12px; font-weight:600; }
      .cause-edge path,.argument-edge path,.insight-graph-edge path { fill:none; stroke:#757f9f; stroke-width:2; }
      .cause-edge rect { fill:#f6f8fd; stroke:#d1d5e1; }
      .cause-edge text { fill:#56607c; font-size:9px; }
      .argument-edge text { fill:#56607c; font-size:10px; }
      .insight-graph-node rect { fill:#f6f8fe; stroke:#a4abbf; stroke-width:1.5; }
      .insight-graph-node.center rect { fill:#e4e8f5; stroke:#6d7899; stroke-width:2; }
      .insight-graph-label { fill:#35456b; font-size:11px; font-weight:600; }
      .insight-graph-copy { fill:#646f90; font-size:9px; }
      .board-label,.board-empty-label { fill:#687496; font-size:13px; }
    `;
    clone.insertBefore(inlineStyle, clone.firstChild);
    const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    background.setAttribute("x", box ? String(box.x - padding) : "0");
    background.setAttribute("y", box ? String(box.y - padding) : "0");
    background.setAttribute("width", String(width));
    background.setAttribute("height", String(height));
    background.setAttribute("fill", "#f6f8fd");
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
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((value) => value ? resolve(value) : reject(new Error("PNG 파일을 생성하지 못했습니다.")), "image/png"),
      );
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

export function useBoardView(svgRef: RefObject<SVGSVGElement>) {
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

export type BoardView = ReturnType<typeof useBoardView>;

export function BoardChrome({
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
        <defs><marker id="cause-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#657091" /></marker></defs>
        <rect width="1200" height="760" fill="#f1f4fb" pointerEvents="none" />
        <g className="board-transform" transform={`translate(${translation.x} ${translation.y}) scale(${scale})`}>{children}</g>
      </svg>
    </div>
  </>;
}
