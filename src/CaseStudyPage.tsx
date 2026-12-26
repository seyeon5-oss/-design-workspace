import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createEntity, removeCaseStudy } from "./domain";
import { evaluateCaseComparison } from "./phaseThree";
import type { CaseComparisonCriterion, CaseStudy, CaseStudyAsset, WorkspaceData } from "./types";

type CaseDraft = Omit<CaseStudy, "id" | "createdAt" | "updatedAt">;

const EFFECT_LABELS: Record<CaseStudy["effectVerification"], string> = {
  "not-assessed": "효과 미평가",
  reported: "보고된 효과",
  "partially-verified": "일부 검증",
  verified: "검증된 효과",
  disputed: "효과 논쟁 중",
};

function blankCase(): CaseDraft {
  return {
    title: "",
    location: "",
    country: "",
    year: "",
    designer: "",
    projectType: "",
    description: "",
    context: "",
    users: "",
    problem: "",
    intervention: "",
    siteConditions: "",
    spatialProgram: "",
    spatialOrganization: "",
    accessAndCirculation: "",
    environmentalDesign: "",
    spatialAnalysis: "",
    policyContext: "",
    operationModel: "",
    fundingModel: "",
    managementMaintenance: "",
    nonSpatialConstraints: "",
    nonSpatialAnalysis: "",
    reportedEffects: "",
    verifiedEffects: "",
    effectVerification: "not-assessed",
    verificationMethod: "",
    evidenceIds: [],
    visualSimilarity: null,
    visualSimilarityRationale: "",
    problemSolutionSimilarity: null,
    problemSolutionSimilarityRationale: "",
    sourceIds: [],
    comparisonScores: {},
  };
}

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(name: string, content: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readImage(file: File, caseStudyId: string, kind: CaseStudyAsset["kind"]): Promise<CaseStudyAsset> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error(`${file.name}: 이미지 형식만 가져올 수 있습니다.`));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error(`${file.name} 파일을 읽지 못했습니다.`));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error(`${file.name} 파일을 미리보기 데이터로 변환하지 못했습니다.`));
        return;
      }
      resolve(createEntity({ caseStudyId, fileName: file.name, mediaType: file.type, sizeBytes: file.size, dataUrl: reader.result, kind }));
    };
    reader.readAsDataURL(file);
  });
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export default function CaseStudyPage({
  data,
  updateData,
  isExample,
  navigateToSource,
}: {
  data: WorkspaceData;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
  navigateToSource: (sourceId: string) => void;
}) {
  const [selectedId, setSelectedId] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CaseDraft>(blankCase);
  const [search, setSearch] = useState("");
  const [effectFilter, setEffectFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"title" | "year" | "updated">("updated");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [assetKind, setAssetKind] = useState<CaseStudyAsset["kind"]>("image");
  const [assetError, setAssetError] = useState("");
  const [storageEstimate, setStorageEstimate] = useState<{ usage?: number; quota?: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const selected = data.caseStudies.find((item) => item.id === selectedId);
  const visibleCases = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return data.caseStudies.filter((item) =>
      (effectFilter === "all" || item.effectVerification === effectFilter) &&
      (!query || [item.title, item.location, item.country, item.designer, item.projectType, item.problem, item.intervention]
        .some((value) => value.toLocaleLowerCase().includes(query))),
    ).sort((left, right) => {
      if (sortBy === "title") return left.title.localeCompare(right.title, "ko");
      if (sortBy === "year") return right.year.localeCompare(left.year, "ko");
      return right.updatedAt.localeCompare(left.updatedAt);
    });
  }, [data.caseStudies, effectFilter, search, sortBy]);
  const compareCases = data.caseStudies.filter((item) => compareIds.includes(item.id));
  const comparisonCompletion = (item: CaseStudy) => evaluateCaseComparison(item, data.caseComparisonCriteria);

  useEffect(() => {
    let active = true;
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then((estimate) => {
        if (active) setStorageEstimate({ usage: estimate.usage, quota: estimate.quota });
      }).catch((error: unknown) => {
        if (active) setAssetError(error instanceof Error ? `저장소 용량을 확인하지 못했습니다: ${error.message}` : "저장소 용량을 확인하지 못했습니다.");
      });
    }
    return () => { active = false; };
  }, [data.caseStudyAssets.length]);

  function saveCase(event: FormEvent) {
    event.preventDefault();
    const title = draft.title.trim();
    if (!title) return;
    if (selected) {
      const updated = { ...selected, ...draft, title, updatedAt: new Date().toISOString() };
      updateData((current) => ({ ...current, caseStudies: current.caseStudies.map((item) => item.id === selected.id ? updated : item) }));
    } else {
      const created = createEntity({ ...draft, title });
      updateData((current) => ({ ...current, caseStudies: [...current.caseStudies, created] }));
      setSelectedId(created.id);
    }
    setEditing(false);
  }

  function beginCreate() {
    setSelectedId("");
    setDraft(blankCase());
    setEditing(true);
  }

  function beginEdit(item: CaseStudy) {
    setSelectedId(item.id);
    setDraft({
      ...item,
      sourceIds: [...item.sourceIds],
      evidenceIds: [...item.evidenceIds],
      comparisonScores: { ...item.comparisonScores },
    });
    setEditing(true);
  }

  function updateCriterion(criterionId: string, patch: Partial<CaseComparisonCriterion>) {
    updateData((current) => ({
      ...current,
      caseComparisonCriteria: current.caseComparisonCriteria.map((criterion) =>
        criterion.id === criterionId ? { ...criterion, ...patch, updatedAt: new Date().toISOString() } : criterion,
      ),
    }));
  }

  function addCriterion() {
    const criterion = createEntity({
      name: `비교 기준 ${data.caseComparisonCriteria.length + 1}`,
      kind: "numeric" as const,
      weight: 1,
    });
    updateData((current) => ({ ...current, caseComparisonCriteria: [...current.caseComparisonCriteria, criterion] }));
  }

  function removeCriterion(criterionId: string) {
    updateData((current) => ({
      ...current,
      caseComparisonCriteria: current.caseComparisonCriteria.filter((criterion) => criterion.id !== criterionId),
      caseStudies: current.caseStudies.map((item) => {
        const comparisonScores = { ...item.comparisonScores };
        delete comparisonScores[criterionId];
        return { ...item, comparisonScores, updatedAt: new Date().toISOString() };
      }),
    }));
  }

  function setScore(caseId: string, criterion: CaseComparisonCriterion, raw: string) {
    const score: number | string | null = raw.trim() === ""
      ? null
      : criterion.kind === "numeric" ? Number(raw) : raw;
    if (criterion.kind === "numeric" && score !== null && (!Number.isFinite(score) || Number(score) < 1 || Number(score) > 5)) return;
    updateData((current) => ({
      ...current,
      caseStudies: current.caseStudies.map((item) => item.id === caseId
        ? { ...item, comparisonScores: { ...item.comparisonScores, [criterion.id]: score }, updatedAt: new Date().toISOString() }
        : item),
    }));
  }

  async function importAssets(files: FileList | null) {
    if (!files || !selected) return;
    setAssetError("");
    const additions = await Promise.all(Array.from(files).map((file) => readImage(file, selected.id, assetKind)));
    updateData((current) => ({ ...current, caseStudyAssets: [...current.caseStudyAssets, ...additions] }));
    if (fileRef.current) fileRef.current.value = "";
  }

  function deleteCase(item: CaseStudy) {
    if (!window.confirm(`「${item.title}」사례와 첨부 이미지를 삭제할까요?`)) return;
    updateData((current) => removeCaseStudy(current, item.id));
    setSelectedId("");
    setEditing(false);
    setCompareIds((current) => current.filter((id) => id !== item.id));
  }

  function exportComparison() {
    const headers = ["사례", "위치", "연도", "효과 상태", "시각 유사도 (1-5)", "시각 유사도 근거", "문제-해결 유사도 (1-5)", "문제-해결 유사도 근거",
      ...data.caseComparisonCriteria.flatMap((criterion) => [`${criterion.name} (가중치 ${criterion.weight})`, `${criterion.name} 입력 상태`])];
    const rows = compareCases.map((item) => [
      item.title, item.location, item.year, EFFECT_LABELS[item.effectVerification],
      item.visualSimilarity, item.visualSimilarityRationale, item.problemSolutionSimilarity, item.problemSolutionSimilarityRationale,
      ...data.caseComparisonCriteria.flatMap((criterion) => {
        const value = item.comparisonScores[criterion.id] ?? null;
        return [value, value === null || value === "" ? "미입력" : "입력"];
      }),
    ]);
    downloadCsv("case-comparison.csv", [headers, ...rows].map((row) => row.map((value) => csvCell(value as string | number | null)).join(",")).join("\r\n"));
  }

  const setDraftField = <K extends keyof CaseDraft>(key: K, value: CaseDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  return <>
    <div className="page-heading">
      <div className="heading-index">11</div>
      <div className="heading-main"><div className="eyebrow">CASE STUDY / 사례 분석</div><h1>사례의 조건과 효과를 비교합니다</h1><p>보고된 효과와 검증된 효과를 분리하고, 시스템은 최적 사례를 추천하지 않습니다.</p></div>
      <div className="heading-count"><strong>{String(data.caseStudies.length).padStart(2, "0")}</strong><span>CASES</span></div>
    </div>
    {!isExample && <div className="toolbar">
      <div className="search-box"><span>⌕</span><input aria-label="사례 검색" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="사례, 위치, 문제 검색" /></div>
      <div className="toolbar-actions"><label className="field"><span>효과 상태</span><select value={effectFilter} onChange={(event) => setEffectFilter(event.target.value)}><option value="all">전체</option>{Object.entries(EFFECT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="field"><span>정렬</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}><option value="updated">최근 수정</option><option value="title">이름</option><option value="year">연도</option></select></label><button type="button" className="button primary" onClick={beginCreate}>＋ 사례 등록</button></div>
    </div>}
    {!isExample && <section className="analysis-panel case-criteria">
      <div className="section-head"><div><span className="eyebrow">COMPARISON FRAMEWORK</span><h2>사용자 정의 비교 기준</h2></div><button className="button small-button" type="button" onClick={addCriterion}>＋ 기준 추가</button></div>
      {!data.caseComparisonCriteria.length && <p className="muted">기준과 가중치는 연구자가 정의합니다. 빈 점수는 미입력으로 유지됩니다.</p>}
      {data.caseComparisonCriteria.map((criterion) => <div className="case-criterion-row" key={criterion.id}>
        <input aria-label="비교 기준 이름" value={criterion.name} onChange={(event) => updateCriterion(criterion.id, { name: event.target.value })} />
        <select aria-label="비교 기준 점수 유형" value={criterion.kind} onChange={(event) => {
          const kind = event.target.value as CaseComparisonCriterion["kind"];
          updateCriterion(criterion.id, { kind });
          updateData((current) => ({ ...current, caseStudies: current.caseStudies.map((item) => {
            const comparisonScores = { ...item.comparisonScores };
            delete comparisonScores[criterion.id];
            return { ...item, comparisonScores };
          }) }));
        }}><option value="numeric">수치 1–5</option><option value="qualitative">서술</option></select>
        <label>가중치<input aria-label="비교 기준 가중치" type="number" min="0" step="0.1" value={criterion.weight} onChange={(event) => updateCriterion(criterion.id, { weight: Math.max(0, Number(event.target.value) || 0) })} /></label>
        <button type="button" className="text-button danger-text" onClick={() => removeCriterion(criterion.id)}>기준 삭제</button>
      </div>)}
    </section>}

    {editing && !isExample && <form className="analysis-panel" onSubmit={saveCase}>
      <div className="section-head"><div><span className="eyebrow">CASE RECORD</span><h2>{selected ? "사례 수정" : "사례 등록"}</h2></div><button type="button" className="text-button" onClick={() => setEditing(false)}>취소</button></div>
      <div className="analysis-form-grid case-form-grid">
        <label className="field"><span>사례명</span><input required value={draft.title} onChange={(event) => setDraftField("title", event.target.value)} /></label>
        <label className="field"><span>도시·장소</span><input value={draft.location} onChange={(event) => setDraftField("location", event.target.value)} /></label>
        <label className="field"><span>국가·지역</span><input value={draft.country} onChange={(event) => setDraftField("country", event.target.value)} /></label>
        <label className="field"><span>완공·운영 연도</span><input value={draft.year} onChange={(event) => setDraftField("year", event.target.value)} /></label>
        <label className="field"><span>설계자·기관</span><input value={draft.designer} onChange={(event) => setDraftField("designer", event.target.value)} /></label>
        <label className="field"><span>유형·프로그램</span><input value={draft.projectType} onChange={(event) => setDraftField("projectType", event.target.value)} /></label>
        {([
          ["description", "사례 개요"], ["context", "사회·공간 맥락"], ["users", "사용자·이해관계자"],
          ["problem", "대응 문제"], ["intervention", "개입 전략·공간 구성"], ["siteConditions", "대지·장소 조건"],
          ["spatialProgram", "공간 프로그램·이용"], ["spatialOrganization", "공간 구성·배치"],
          ["accessAndCirculation", "접근성·동선"], ["environmentalDesign", "환경·재료·감각 조건"],
          ["spatialAnalysis", "종합 공간 분석"], ["policyContext", "정책·제도 맥락"],
          ["operationModel", "운영 모델"], ["fundingModel", "재원·경제 구조"],
          ["managementMaintenance", "관리·유지보수"], ["nonSpatialConstraints", "비공간 제약·조건"],
          ["nonSpatialAnalysis", "종합 비공간 분석"], ["reportedEffects", "보고된 효과"], ["verifiedEffects", "검증된 효과"],
          ["verificationMethod", "효과 검증 방법"],
        ] as const).map(([key, label]) => <label className="field" key={key}><span>{label}</span><textarea rows={2} value={draft[key]} onChange={(event) => setDraftField(key, event.target.value)} /></label>)}
        <label className="field"><span>효과 상태 구분</span><select value={draft.effectVerification} onChange={(event) => setDraftField("effectVerification", event.target.value as CaseStudy["effectVerification"])}>{Object.entries(EFFECT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="field"><span>시각적 유사도 (1–5, 별도 평가)</span><input type="number" min="1" max="5" step="1" value={draft.visualSimilarity ?? ""} onChange={(event) => setDraftField("visualSimilarity", event.target.value === "" ? null : Number(event.target.value))} /></label>
        <label className="field"><span>시각적 유사도 판단 근거</span><textarea rows={2} value={draft.visualSimilarityRationale} onChange={(event) => setDraftField("visualSimilarityRationale", event.target.value)} /></label>
        <label className="field"><span>문제-해결 유사도 (1–5, 별도 평가)</span><input type="number" min="1" max="5" step="1" value={draft.problemSolutionSimilarity ?? ""} onChange={(event) => setDraftField("problemSolutionSimilarity", event.target.value === "" ? null : Number(event.target.value))} /></label>
        <label className="field"><span>문제-해결 유사도 판단 근거</span><textarea rows={2} value={draft.problemSolutionSimilarityRationale} onChange={(event) => setDraftField("problemSolutionSimilarityRationale", event.target.value)} /></label>
      </div>
      <div className="case-reference-grid">
        <fieldset className="field checkbox-field"><legend>연결 출처</legend>{data.sources.map((source) => <label key={source.id}><input type="checkbox" checked={draft.sourceIds.includes(source.id)} onChange={(event) => setDraftField("sourceIds", event.target.checked ? [...draft.sourceIds, source.id] : draft.sourceIds.filter((id) => id !== source.id))} />{source.title}</label>)}</fieldset>
        <fieldset className="field checkbox-field"><legend>연결 근거</legend>{data.evidence.map((evidence) => <label key={evidence.id}><input type="checkbox" checked={draft.evidenceIds.includes(evidence.id)} onChange={(event) => setDraftField("evidenceIds", event.target.checked ? [...draft.evidenceIds, evidence.id] : draft.evidenceIds.filter((id) => id !== evidence.id))} />{evidence.excerpt.slice(0, 100) || "발췌 미입력"}</label>)}</fieldset>
      </div>
      <div className="form-actions"><button type="submit" className="button primary">사례 저장</button></div>
    </form>}

    <section className="analysis-panel">
      <div className="section-head"><div><span className="eyebrow">CASE LIBRARY</span><h2>사례 목록 · 비교할 사례 선택</h2></div><span className="count-chip">{visibleCases.length}</span></div>
      {visibleCases.length ? <div className="case-list">{visibleCases.map((item) => {
        const evaluation = comparisonCompletion(item);
        return <article key={item.id} className={`case-list-item ${item.id === selectedId ? "selected" : ""}`}>
          <label className="case-compare-checkbox"><input type="checkbox" checked={compareIds.includes(item.id)} onChange={(event) => setCompareIds((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} aria-label={`${item.title} 비교에 포함`} /></label>
          <button type="button" className="case-list-main" onClick={() => { setSelectedId(item.id); setEditing(false); }}>
            <strong>{item.title || "제목 없는 사례"}</strong><span>{[item.location, item.country, item.year, item.projectType].filter(Boolean).join(" · ") || "메타데이터 미입력"}</span>
            <small>{EFFECT_LABELS[item.effectVerification]} · 비교 기준 입력 {evaluation.completed}/{evaluation.total}</small>
          </button>
          {!isExample && <div className="case-list-actions"><button type="button" className="text-button" onClick={() => beginEdit(item)}>수정</button><button type="button" className="text-button danger-text" onClick={() => deleteCase(item)}>삭제</button></div>}
        </article>;
      })}</div> : <p className="small-empty">사례가 없습니다. 출처와 분석 내용을 등록해 비교를 시작하세요.</p>}
    </section>

    {selected && !editing && <section className="analysis-panel">
      <div className="section-head"><div><span className="eyebrow">CASE DETAIL</span><h2>{selected.title}</h2></div>{!isExample && <div><button type="button" className="text-button" onClick={() => beginEdit(selected)}>수정</button><button type="button" className="text-button danger-text" onClick={() => deleteCase(selected)}>삭제</button></div>}</div>
      <dl className="case-detail-grid">{[
        ["위치·연도", [selected.location, selected.country, selected.year].filter(Boolean).join(" · ")],
        ["설계자·유형", [selected.designer, selected.projectType].filter(Boolean).join(" · ")],
        ["사례 개요", selected.description], ["사회·공간 맥락", selected.context], ["사용자", selected.users],
        ["대응 문제", selected.problem], ["공간 개입", selected.intervention], ["대지·장소 조건", selected.siteConditions],
        ["공간 프로그램·이용", selected.spatialProgram], ["공간 구성·배치", selected.spatialOrganization],
        ["접근성·동선", selected.accessAndCirculation], ["환경·재료·감각 조건", selected.environmentalDesign],
        ["종합 공간 분석", selected.spatialAnalysis], ["정책·제도 맥락", selected.policyContext],
        ["운영 모델", selected.operationModel], ["재원·경제 구조", selected.fundingModel],
        ["관리·유지보수", selected.managementMaintenance], ["비공간 제약·조건", selected.nonSpatialConstraints],
        ["종합 비공간 분석", selected.nonSpatialAnalysis], ["보고된 효과", selected.reportedEffects],
        ["검증된 효과", selected.verifiedEffects], ["효과 상태", EFFECT_LABELS[selected.effectVerification]],
        ["효과 검증 방법", selected.verificationMethod],
        ["시각적 유사도", selected.visualSimilarity === null ? "미입력" : `${selected.visualSimilarity}/5 · ${selected.visualSimilarityRationale || "근거 미기록"}`],
        ["문제-해결 유사도", selected.problemSolutionSimilarity === null ? "미입력" : `${selected.problemSolutionSimilarity}/5 · ${selected.problemSolutionSimilarityRationale || "근거 미기록"}`],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "미기록"}</dd></div>)}</dl>
      <div className="case-source-links">{selected.sourceIds.map((id) => {
        const source = data.sources.find((item) => item.id === id);
        return source ? <button type="button" className="button small-button" key={source.id} onClick={() => navigateToSource(source.id)}>출처: {source.title} ↗</button> : null;
      })}</div>
      <div className="case-assets">
        <div className="section-head"><div><span className="eyebrow">LOCAL VISUAL REFERENCES</span><h2>이미지 · 도면</h2></div><span className="muted">{formatBytes(data.caseStudyAssets.filter((asset) => asset.caseStudyId === selected.id).reduce((sum, asset) => sum + asset.sizeBytes, 0))}</span></div>
        {!isExample && <div className="case-asset-tools"><label className="field"><span>자료 구분</span><select value={assetKind} onChange={(event) => setAssetKind(event.target.value as CaseStudyAsset["kind"])}><option value="image">사진·이미지</option><option value="drawing">도면</option></select></label><button type="button" className="button small-button" onClick={() => fileRef.current?.click()}>로컬 파일 가져오기</button><input ref={fileRef} className="visually-hidden" type="file" accept="image/*" multiple onChange={(event) => void importAssets(event.target.files).catch((error: unknown) => setAssetError(error instanceof Error ? error.message : "이미지를 가져오지 못했습니다."))} /></div>}
        <p className="storage-limit-note">이미지와 도면은 데이터 URL로 IndexedDB와 JSON 전체 백업에 포함됩니다. 브라우저·기기별 저장 한도는 다르며 고정 최대 크기를 보장하지 않습니다. 가능하면 큰 이미지를 줄이고 정기적으로 백업하세요.{storageEstimate?.quota ? ` 브라우저 저장소 사용량: ${formatBytes(storageEstimate.usage ?? 0)} / ${formatBytes(storageEstimate.quota)}.` : " 이 브라우저는 저장소 용량 조회를 지원하지 않거나 용량을 보고하지 않습니다."}</p>
        {assetError && <p className="analysis-error" role="alert">{assetError}</p>}
        <div className="case-asset-grid">{data.caseStudyAssets.filter((asset) => asset.caseStudyId === selected.id).map((asset) => <figure key={asset.id}>
          <img src={asset.dataUrl} alt={`${asset.fileName} (${asset.kind === "drawing" ? "도면" : "이미지"})`} loading="lazy" />
          <figcaption>{asset.kind === "drawing" ? "도면" : "이미지"} · {asset.fileName} · {formatBytes(asset.sizeBytes)}</figcaption>
          {!isExample && <button type="button" className="text-button danger-text" onClick={() => updateData((current) => ({ ...current, caseStudyAssets: current.caseStudyAssets.filter((entry) => entry.id !== asset.id) }))}>첨부 제거</button>}
        </figure>)}</div>
      </div>
    </section>}

    <section className="analysis-panel">
      <div className="section-head"><div><span className="eyebrow">CASE COMPARISON</span><h2>사례 비교표</h2><p className="table-caption">가중치는 연구자가 기준으로 설정하며, 결측은 미입력으로 유지합니다. 자동 종합 추천·최적 사례 판정은 제공하지 않습니다.</p></div><button type="button" className="button small-button" disabled={!compareCases.length} onClick={exportComparison}>비교 CSV 내보내기</button></div>
      {compareCases.length ? <>
        <div className="case-adjacent-review">{compareCases.map((item) => <div key={item.id}><strong>{item.title}</strong><div>{data.caseStudyAssets.filter((asset) => asset.caseStudyId === item.id).map((asset) => <figure key={asset.id}><img src={asset.dataUrl} alt={`${item.title}: ${asset.fileName}`} loading="lazy" /><figcaption>{asset.kind === "drawing" ? "도면" : "이미지"} · {asset.fileName}</figcaption></figure>)}</div></div>)}</div>
        <div className="table-wrap matrix-wrap"><table className="data-table case-comparison-table"><thead><tr><th className="sticky-first">비교 항목</th>{compareCases.map((item) => <th key={item.id}>{item.title}<small>{item.location || "위치 미입력"}</small></th>)}</tr></thead><tbody>
          <tr><th className="sticky-first">보고된 효과</th>{compareCases.map((item) => <td key={item.id}>{item.reportedEffects || <span className="missing-score">미입력</span>}</td>)}</tr>
          <tr><th className="sticky-first">검증 상태 · 검증된 효과</th>{compareCases.map((item) => <td key={item.id}><span className={`status ${item.effectVerification}`}>{EFFECT_LABELS[item.effectVerification]}</span><small>{item.verifiedEffects || "검증 효과 미기록"}</small></td>)}</tr>
          <tr><th className="sticky-first">시각적 유사도</th>{compareCases.map((item) => <td key={item.id}>{item.visualSimilarity === null ? <span className="missing-score">미입력</span> : `${item.visualSimilarity}/5`}<small>{item.visualSimilarityRationale || "판단 근거 미입력"}</small></td>)}</tr>
          <tr><th className="sticky-first">문제-해결 유사도</th>{compareCases.map((item) => <td key={item.id}>{item.problemSolutionSimilarity === null ? <span className="missing-score">미입력</span> : `${item.problemSolutionSimilarity}/5`}<small>{item.problemSolutionSimilarityRationale || "판단 근거 미입력"}</small></td>)}</tr>
          {data.caseComparisonCriteria.map((criterion) => <tr key={criterion.id}><th className="sticky-first">{criterion.name}<small>{criterion.kind === "numeric" ? "수치 1–5" : "서술"} · 가중치 {criterion.weight}</small></th>{compareCases.map((item) => {
            const value = item.comparisonScores[criterion.id] ?? null;
            return <td key={item.id}>{isExample ? value ?? <span className="missing-score">미입력</span> : criterion.kind === "numeric"
              ? <select aria-label={`${item.title}: ${criterion.name}`} value={value ?? ""} onChange={(event) => setScore(item.id, criterion, event.target.value)}><option value="">미입력</option>{[1, 2, 3, 4, 5].map((score) => <option value={score} key={score}>{score}</option>)}</select>
              : <input aria-label={`${item.title}: ${criterion.name}`} value={typeof value === "string" ? value : ""} onChange={(event) => setScore(item.id, criterion, event.target.value)} placeholder="미입력" />}</td>;
          })}</tr>)}
        </tbody></table></div>
      </> : <p className="small-empty">비교할 사례를 목록에서 선택하세요. 비교는 연구자의 검토를 돕고 사례를 자동 순위화하지 않습니다.</p>}
    </section>
  </>;
}
