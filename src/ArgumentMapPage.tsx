import { useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { BoardChrome, useBoardView, type BoardDrag, type BoardTarget } from "./BoardPrimitives";
import { createEntity, removeArgumentMap } from "./domain";
import type {
  ArgumentMap,
  ArgumentMapEdge,
  ArgumentMapNode,
  ArgumentMapReference,
  ArgumentNodeKind,
  ArgumentRelation,
  ArgumentReferenceRelation,
  ArgumentSourceKind,
  WorkspaceData,
} from "./types";

const NODE_LABELS: Record<ArgumentNodeKind, string> = {
  claim: "주장",
  evidence: "근거",
  insight: "인사이트",
  "spatial-opportunity": "공간 개입 검토",
  counterargument: "반론",
  other: "기타",
};
const SOURCE_LABELS: Record<ArgumentSourceKind, string> = {
  claim: "주장",
  evidence: "Evidence",
  insight: "Insight",
  "spatial-opportunity": "Spatial Opportunity",
};
const REFERENCE_LABELS: Record<ArgumentReferenceRelation, string> = {
  supports: "지지",
  opposes: "반대",
  qualifies: "한정",
  contextualizes: "맥락 제공",
  questions: "질문",
  "derives-from": "도출",
};
const EDGE_LABELS: Record<ArgumentRelation, string> = {
  supports: "지지",
  rebuts: "반박",
  qualifies: "한정",
  "depends-on": "의존",
  "leads-to": "이어짐",
  contradicts: "상충",
  "responds-to": "응답",
};

type ImportSelection = { kind: ArgumentSourceKind; id: string };

function sourceText(data: WorkspaceData, kind: ArgumentSourceKind, id: string): string {
  if (kind === "evidence") return data.evidence.find((item) => item.id === id)?.excerpt || "발췌 미입력";
  if (kind === "claim") return data.claims.find((item) => item.id === id)?.text || "주장";
  if (kind === "insight") return data.insights.find((item) => item.id === id)?.title || "인사이트";
  const opportunity = data.spatialOpportunities.find((item) => item.id === id);
  return opportunity?.potentialPrograms || opportunity?.problemSpace || "공간 개입 검토";
}

function referenceSources(data: WorkspaceData, reference: ArgumentMapReference): string[] {
  const evidenceIds = reference.sourceKind === "evidence"
    ? [reference.sourceId]
    : reference.sourceKind === "claim"
      ? data.claimEvidenceLinks.filter((link) => link.claimId === reference.sourceId).map((link) => link.evidenceId)
      : reference.sourceKind === "insight"
        ? data.insightEvidenceLinks.filter((link) => link.insightId === reference.sourceId).map((link) => link.evidenceId)
        : (() => {
          const opportunity = data.spatialOpportunities.find((item) => item.id === reference.sourceId);
          return opportunity ? data.insightEvidenceLinks.filter((link) => link.insightId === opportunity.insightId).map((link) => link.evidenceId) : [];
        })();
  return [...new Set(evidenceIds.map((id) => data.evidence.find((item) => item.id === id)?.sourceId).filter((id): id is string => Boolean(id)))];
}

export default function ArgumentMapPage({
  data,
  updateData,
  isExample,
  navigateToSource,
  navigateToQualResponse,
}: {
  data: WorkspaceData;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
  navigateToSource: (sourceId: string) => void;
  navigateToQualResponse: (responseId: string) => void;
}) {
  const [selectedMapId, setSelectedMapId] = useState("");
  const map = data.argumentMaps.find((item) => item.id === selectedMapId) ?? data.argumentMaps[0];
  const [newTitle, setNewTitle] = useState("");
  const [rename, setRename] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [selectedEdgeId, setSelectedEdgeId] = useState("");
  const [nodeKind, setNodeKind] = useState<ArgumentNodeKind>("claim");
  const [nodeText, setNodeText] = useState("");
  const [imports, setImports] = useState<ImportSelection[]>([]);
  const [referenceSource, setReferenceSource] = useState("");
  const [referenceRelation, setReferenceRelation] = useState<ArgumentReferenceRelation>("supports");
  const [edgeSource, setEdgeSource] = useState("");
  const [edgeTarget, setEdgeTarget] = useState("");
  const [edgeRelation, setEdgeRelation] = useState<ArgumentRelation>("supports");
  const [edgeRationale, setEdgeRationale] = useState("");
  const [dragging, setDragging] = useState<BoardTarget | null>(null);
  const dragOrigin = useRef<BoardDrag | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const current = useRef(data);
  current.current = data;
  const history = useRef<{ past: WorkspaceData[]; future: WorkspaceData[] }>({ past: [], future: [] });
  const [historyVersion, setHistoryVersion] = useState(0);
  const view = useBoardView(svgRef);
  const nodes = data.argumentMapNodes.filter((item) => item.mapId === map?.id);
  const edges = data.argumentMapEdges.filter((item) => item.mapId === map?.id);
  const selectedNode = nodes.find((item) => item.id === selectedNodeId);
  const selectedEdge = edges.find((item) => item.id === selectedEdgeId);
  const references = selectedNode ? data.argumentMapReferences.filter((item) => item.nodeId === selectedNode.id) : [];

  const sourceOptions = useMemo(() => [
    ...data.evidence.map((item) => ({ kind: "evidence" as const, id: item.id, label: `근거 · ${item.excerpt || "발췌 미입력"}` })),
    ...data.claims.map((item) => ({ kind: "claim" as const, id: item.id, label: `주장 · ${item.text}` })),
    ...data.insights.map((item) => ({ kind: "insight" as const, id: item.id, label: `인사이트 · ${item.title}` })),
    ...data.spatialOpportunities.map((item) => ({ kind: "spatial-opportunity" as const, id: item.id, label: `공간 개입 · ${item.potentialPrograms || item.problemSpace || item.id.slice(0, 8)}` })),
  ], [data.claims, data.evidence, data.insights, data.spatialOpportunities]);

  function commit(next: WorkspaceData) {
    history.current.past = [...history.current.past.slice(-49), current.current];
    history.current.future = [];
    current.current = next;
    setHistoryVersion((value) => value + 1);
    updateData(() => next);
  }
  function undo() {
    const previous = history.current.past.pop();
    if (!previous) return;
    history.current.future.push(current.current);
    current.current = previous;
    setHistoryVersion((value) => value + 1);
    updateData(() => previous);
  }
  function redo() {
    const next = history.current.future.pop();
    if (!next) return;
    history.current.past.push(current.current);
    current.current = next;
    setHistoryVersion((value) => value + 1);
    updateData(() => next);
  }
  const historyState = useMemo(() => ({
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
    undo,
    redo,
  }), [historyVersion]);

  function createMap(event: FormEvent) {
    event.preventDefault();
    if (!newTitle.trim()) return;
    const created = createEntity< Omit<ArgumentMap, "id" | "createdAt" | "updatedAt"> >({ title: newTitle.trim() });
    commit({ ...data, argumentMaps: [...data.argumentMaps, created] });
    setSelectedMapId(created.id);
    setRename(created.title);
    setNewTitle("");
  }
  function addNode() {
    if (!map || !nodeText.trim()) return;
    const index = nodes.length;
    const created = createEntity<Omit<ArgumentMapNode, "id" | "createdAt" | "updatedAt">>({
      mapId: map.id, kind: nodeKind, text: nodeText.trim(), x: 55 + (index % 4) * 270, y: 70 + Math.floor(index / 4) * 150,
    });
    commit({ ...data, argumentMapNodes: [...data.argumentMapNodes, created] });
    setSelectedNodeId(created.id);
    setSelectedEdgeId("");
    setNodeText("");
  }
  function toggleImport(selection: ImportSelection, checked: boolean) {
    setImports((currentSelection) => checked
      ? [...currentSelection.filter((item) => item.id !== selection.id || item.kind !== selection.kind), selection]
      : currentSelection.filter((item) => item.id !== selection.id || item.kind !== selection.kind));
  }
  function importSelected() {
    if (!map || !imports.length) return;
    const nodesToAdd: ArgumentMapNode[] = [];
    const refsToAdd: ArgumentMapReference[] = [];
    imports.forEach((selection, index) => {
      const node = createEntity({
        mapId: map.id,
        kind: selection.kind,
        text: sourceText(data, selection.kind, selection.id),
        x: 50 + (index % 4) * 270,
        y: 50 + Math.floor(index / 4) * 150,
      });
      nodesToAdd.push(node);
      refsToAdd.push(createEntity({
        mapId: map.id,
        nodeId: node.id,
        sourceKind: selection.kind,
        sourceId: selection.id,
        relation: "contextualizes",
      }));
    });
    commit({ ...data, argumentMapNodes: [...data.argumentMapNodes, ...nodesToAdd], argumentMapReferences: [...data.argumentMapReferences, ...refsToAdd] });
    setSelectedNodeId(nodesToAdd[0]?.id ?? "");
    setSelectedEdgeId("");
    setImports([]);
  }
  function pointerDown(event: ReactPointerEvent<SVGElement>, node: ArgumentMapNode) {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = view.worldPoint(event);
    dragOrigin.current = { id: node.id, x: node.x, y: node.y, pointerX: point.x, pointerY: point.y };
    setDragging({ id: node.id, x: node.x, y: node.y });
    setSelectedNodeId(node.id);
    setSelectedEdgeId("");
  }
  function pointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const origin = dragOrigin.current;
    if (!origin) return;
    const point = view.worldPoint(event);
    setDragging({ id: origin.id, x: origin.x + point.x - origin.pointerX, y: origin.y + point.y - origin.pointerY });
  }
  function pointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const origin = dragOrigin.current;
    if (!origin) return;
    const point = view.worldPoint(event);
    const x = origin.x + point.x - origin.pointerX;
    const y = origin.y + point.y - origin.pointerY;
    if (Math.abs(x - origin.x) + Math.abs(y - origin.y) > 1) {
      commit({ ...data, argumentMapNodes: data.argumentMapNodes.map((item) => item.id === origin.id ? { ...item, x, y, updatedAt: new Date().toISOString() } : item) });
    }
    dragOrigin.current = null;
    setDragging(null);
  }
  function addReference(event: FormEvent) {
    event.preventDefault();
    if (!map || !selectedNode || !referenceSource) return;
    const source = sourceOptions.find((item) => `${item.kind}:${item.id}` === referenceSource);
    if (!source || data.argumentMapReferences.some((item) => item.mapId === map.id && item.nodeId === selectedNode.id && item.sourceKind === source.kind && item.sourceId === source.id && item.relation === referenceRelation)) return;
    const reference = createEntity<Omit<ArgumentMapReference, "id" | "createdAt" | "updatedAt">>({
      mapId: map.id, nodeId: selectedNode.id, sourceKind: source.kind, sourceId: source.id, relation: referenceRelation,
    });
    commit({ ...data, argumentMapReferences: [...data.argumentMapReferences, reference] });
    setReferenceSource("");
  }
  function addEdge(event: FormEvent) {
    event.preventDefault();
    if (!map || !edgeSource || !edgeTarget || edgeSource === edgeTarget) return;
    if (edges.some((edge) => edge.sourceNodeId === edgeSource && edge.targetNodeId === edgeTarget && edge.relation === edgeRelation)) return;
    const edge = createEntity<Omit<ArgumentMapEdge, "id" | "createdAt" | "updatedAt">>({
      mapId: map.id, sourceNodeId: edgeSource, targetNodeId: edgeTarget, relation: edgeRelation, rationale: edgeRationale.trim(),
    });
    commit({ ...data, argumentMapEdges: [...data.argumentMapEdges, edge] });
    setSelectedEdgeId(edge.id);
    setSelectedNodeId("");
    setEdgeRationale("");
  }
  function deleteNode(node: ArgumentMapNode) {
    const nodeIds = new Set([node.id]);
    commit({
      ...data,
      argumentMapNodes: data.argumentMapNodes.filter((item) => item.id !== node.id),
      argumentMapReferences: data.argumentMapReferences.filter((item) => item.nodeId !== node.id),
      argumentMapEdges: data.argumentMapEdges.filter((item) => !nodeIds.has(item.sourceNodeId) && !nodeIds.has(item.targetNodeId)),
    });
    setSelectedNodeId("");
  }
  function deleteSelectedMap() {
    if (!map || !window.confirm("논증 맵만 삭제할까요? 연결된 Evidence·Claim·Insight·공간 검토 원본은 보존됩니다.")) return;
    commit(removeArgumentMap(data, map.id));
    setSelectedMapId("");
    setSelectedNodeId("");
    setSelectedEdgeId("");
  }
  function getNode(id: string) {
    return nodes.find((node) => node.id === id);
  }

  return <>
    <div className="page-heading"><div className="heading-index">12</div><div className="heading-main"><div className="eyebrow">ARGUMENT MAP / 논증 맵</div><h1>주장·근거·반론의 연결을 시각화합니다</h1><p>원본 자료를 복제하지 않고 Phase 1–2 자료를 typed N:N 참조로 연결합니다.</p></div><div className="heading-count"><strong>{String(data.argumentMaps.length).padStart(2, "0")}</strong><span>MAPS</span></div></div>
    {!isExample && <div className="analysis-create-row">
      <form className="compact-form" onSubmit={createMap}><label className="field"><span>새 논증 맵 이름</span><input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} required /></label><button type="submit" className="button primary">맵 추가</button></form>
      {map && <><label className="field"><span>편집 중인 맵</span><select value={map.id} onChange={(event) => { setSelectedMapId(event.target.value); setSelectedNodeId(""); setSelectedEdgeId(""); }} >{data.argumentMaps.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className="field"><span>맵 이름</span><input value={rename || map.title} onChange={(event) => setRename(event.target.value)} onBlur={() => {
        const title = rename.trim();
        if (title && title !== map.title) commit({ ...data, argumentMaps: data.argumentMaps.map((item) => item.id === map.id ? { ...item, title, updatedAt: new Date().toISOString() } : item) });
      }} /></label><button type="button" className="text-button danger-text" onClick={deleteSelectedMap}>맵 삭제</button></>}
    </div>}
    {!map ? <div className="empty-state"><strong>논증 맵을 시작하세요</strong><p>Phase 1 Evidence·Claim과 Phase 2 Insight·공간 검토를 가져와 연결을 만듭니다. 모든 연결은 연구자가 구성합니다.</p></div> : <>
      {!isExample && <section className="analysis-panel">
        <div className="section-head"><div><span className="eyebrow">IMPORT SOURCE RECORDS</span><h2>기존 자료에서 노드 가져오기</h2></div><button className="button small-button" type="button" disabled={!imports.length} onClick={importSelected}>선택 자료 가져오기 ({imports.length})</button></div>
        <div className="argument-import-grid">{sourceOptions.map((source) => <label key={`${source.kind}:${source.id}`}><input type="checkbox" checked={imports.some((item) => item.kind === source.kind && item.id === source.id)} onChange={(event) => toggleImport({ kind: source.kind, id: source.id }, event.target.checked)} /><span><small>{SOURCE_LABELS[source.kind]}</small>{source.label.slice(source.kind.length + 3, 135)}</span></label>)}</div>
        {!sourceOptions.length && <p className="muted">먼저 기존 Evidence·Claim·Insight·공간 검토 기록을 등록하세요.</p>}
      </section>}
      {!isExample && <div className="analysis-create-row argument-node-form">
        <label className="field"><span>노드 유형</span><select value={nodeKind} onChange={(event) => setNodeKind(event.target.value as ArgumentNodeKind)}>{Object.entries(NODE_LABELS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label className="field"><span>새 노드 제목</span><input value={nodeText} onChange={(event) => setNodeText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addNode(); } }} /></label>
        <button type="button" className="button" disabled={!nodeText.trim()} onClick={addNode}>노드 추가</button>
      </div>}
      <BoardChrome svgRef={svgRef} selectedId={selectedNodeId || selectedEdgeId} history={historyState} view={view} className="argument-board-wrap" onPointerDown={() => {}} onPointerMove={pointerMove} onPointerUp={pointerUp}>
        {edges.map((edge) => {
          const source = getNode(edge.sourceNodeId);
          const target = getNode(edge.targetNodeId);
          if (!source || !target) return null;
          const sx = source.x + 110; const sy = source.y + 55; const tx = target.x + 110; const ty = target.y + 55;
          const mx = (sx + tx) / 2; const my = (sy + ty) / 2;
          return <g key={edge.id} data-board-id={`edge:${edge.id}`} className={`argument-edge ${selectedEdgeId === edge.id ? "selected" : ""}`} role="button" tabIndex={0} aria-label={`${EDGE_LABELS[edge.relation]} 연결`} onClick={() => { setSelectedEdgeId(edge.id); setSelectedNodeId(""); }}>
            <path d={`M ${sx} ${sy} L ${tx} ${ty}`} markerEnd="url(#cause-arrow)" />
            <text x={mx} y={my - 7} textAnchor="middle">{EDGE_LABELS[edge.relation]}</text>
          </g>;
        })}
        {nodes.map((node) => {
          const position = dragging?.id === node.id ? dragging : node;
          const nodeRefs = data.argumentMapReferences.filter((item) => item.nodeId === node.id);
          return <g key={node.id} data-board-id={`node:${node.id}`} transform={`translate(${position.x} ${position.y})`} className={`argument-node ${selectedNodeId === node.id ? "selected" : ""}`} role="button" tabIndex={0} aria-label={`${NODE_LABELS[node.kind]} ${node.text}`} onClick={() => { setSelectedNodeId(node.id); setSelectedEdgeId(""); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { setSelectedNodeId(node.id); setSelectedEdgeId(""); } }} onPointerDown={(event) => pointerDown(event, node)}>
            <rect width="220" height="110" rx="5" /><text x="12" y="20" className="argument-node-kind">{NODE_LABELS[node.kind]} · 원본 {nodeRefs.length}개</text>
            <text x="12" y="46" className="argument-node-title">{node.text.slice(0, 27)}</text><text x="12" y="72" className="cause-node-copy">{node.text.slice(27, 59)}</text>
            {nodeRefs.slice(0, 2).map((reference, index) => <text key={reference.id} x="12" y={91 + index * 12} className="cause-node-copy">{REFERENCE_LABELS[reference.relation]} · {SOURCE_LABELS[reference.sourceKind]}</text>)}
          </g>;
        })}
        {!nodes.length && <text x="390" y="360" className="board-empty-label">자료를 가져오거나 노드를 추가해 논증 구조를 만드세요.</text>}
      </BoardChrome>
      {!isExample && <section className="analysis-panel argument-edge-editor">
        <div className="section-head"><div><span className="eyebrow">DIRECTED TYPED RELATION</span><h2>방향 관계 추가</h2></div></div>
        <form className="analysis-form-grid" onSubmit={addEdge}>
          <label className="field"><span>시작 노드</span><select value={edgeSource} onChange={(event) => setEdgeSource(event.target.value)} required><option value="">선택</option>{nodes.map((node) => <option value={node.id} key={node.id}>{node.text}</option>)}</select></label>
          <label className="field"><span>도착 노드</span><select value={edgeTarget} onChange={(event) => setEdgeTarget(event.target.value)} required><option value="">선택</option>{nodes.map((node) => <option value={node.id} key={node.id}>{node.text}</option>)}</select></label>
          <label className="field"><span>관계 유형</span><select value={edgeRelation} onChange={(event) => setEdgeRelation(event.target.value as ArgumentRelation)}>{Object.entries(EDGE_LABELS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
          <label className="field"><span>연결 이유</span><input value={edgeRationale} onChange={(event) => setEdgeRationale(event.target.value)} /></label>
          <button className="button" type="submit" disabled={nodes.length < 2}>관계 추가</button>
        </form>
      </section>}
      {selectedNode && <section className="analysis-panel">
        <div className="section-head"><div><span className="eyebrow">ARGUMENT NODE</span><h2>{NODE_LABELS[selectedNode.kind]} · 노드 편집</h2></div>{!isExample && <button type="button" className="text-button danger-text" onClick={() => deleteNode(selectedNode)}>보드 노드 삭제</button>}</div>
        {!isExample && <div className="analysis-form-grid">
          <label className="field"><span>노드 유형</span><select value={selectedNode.kind} onChange={(event) => commit({ ...data, argumentMapNodes: data.argumentMapNodes.map((node) => node.id === selectedNode.id ? { ...node, kind: event.target.value as ArgumentNodeKind, updatedAt: new Date().toISOString() } : node) })}>{Object.entries(NODE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label className="field"><span>노드 내용</span><textarea rows={2} value={selectedNode.text} onChange={(event) => commit({ ...data, argumentMapNodes: data.argumentMapNodes.map((node) => node.id === selectedNode.id ? { ...node, text: event.target.value, updatedAt: new Date().toISOString() } : node) })} /></label>
          <form className="compact-form argument-reference-form" onSubmit={addReference}>
            <label className="field"><span>원본 typed reference</span><select value={referenceSource} onChange={(event) => setReferenceSource(event.target.value)}><option value="">원본 선택</option>{sourceOptions.map((item) => <option value={`${item.kind}:${item.id}`} key={`${item.kind}:${item.id}`}>{item.label.slice(0, 100)}</option>)}</select></label>
            <label className="field"><span>관계</span><select value={referenceRelation} onChange={(event) => setReferenceRelation(event.target.value as ArgumentReferenceRelation)}>{Object.entries(REFERENCE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <button type="submit" className="button" disabled={!referenceSource}>원본 연결</button>
          </form>
        </div>}
        <div className="argument-reference-list">{references.map((reference) => <article key={reference.id}><span>{SOURCE_LABELS[reference.sourceKind]} · {REFERENCE_LABELS[reference.relation]}</span><p>{sourceText(data, reference.sourceKind, reference.sourceId)}</p><div>{referenceSources(data, reference).map((sourceId) => {
          const source = data.sources.find((item) => item.id === sourceId);
          return source ? <button type="button" className="text-button" key={source.id} onClick={() => navigateToSource(source.id)}>출처: {source.title} ↗</button> : null;
        })}{reference.sourceKind === "evidence" && data.evidence.find((item) => item.id === reference.sourceId)?.qualitativeResponseId && <button type="button" className="text-button" onClick={() => navigateToQualResponse(data.evidence.find((item) => item.id === reference.sourceId)!.qualitativeResponseId!)}>원본 응답 ↗</button>}</div>{!isExample && <button type="button" className="text-button danger-text" onClick={() => commit({ ...data, argumentMapReferences: data.argumentMapReferences.filter((item) => item.id !== reference.id) })}>연결 제거</button>}</article>)}</div>
      </section>}
      {selectedEdge && <section className="analysis-panel"><div className="section-head"><div><span className="eyebrow">ARGUMENT RELATION</span><h2>{getNode(selectedEdge.sourceNodeId)?.text} → {getNode(selectedEdge.targetNodeId)?.text}</h2></div>{!isExample && <button type="button" className="text-button danger-text" onClick={() => { commit({ ...data, argumentMapEdges: data.argumentMapEdges.filter((item) => item.id !== selectedEdge.id) }); setSelectedEdgeId(""); }}>관계 삭제</button>}</div><span className="status">{EDGE_LABELS[selectedEdge.relation]}</span><p>{selectedEdge.rationale || "연결 이유 미기록"}</p></section>}
    </>}
  </>;
}
