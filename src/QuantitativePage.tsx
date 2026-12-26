import { useEffect, useMemo, useRef, useState } from "react";
import { createEntity } from "./domain";
import { decodeCsv, parseCsv, type CsvEncoding } from "./csv";
import { annualChanges, crossTab, frequency, groupSummary, missingCellCount, numericSummary } from "./quantitative";
import type { DataType, QuantitativeDataset, WorkspaceData } from "./types";

type ChartType = "bar" | "line" | "stacked" | "scatter" | "table";

interface CsvPreview {
  variables: { name: string; dataType: DataType }[];
  rows: Record<string, string | number | null>[];
}

function inferColumn(values: string[]): { dataType: DataType; values: (string | number | null)[] } {
  const present = values.map((value) => value.trim()).filter(Boolean);
  if (present.length && present.every((value) => Number.isFinite(Number(value)))) {
    return { dataType: "number", values: values.map((value) => value.trim() ? Number(value) : null) };
  }
  if (present.length && present.every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value))) {
    return { dataType: "date", values: values.map((value) => value.trim() || null) };
  }
  return { dataType: "category", values: values.map((value) => value.trim() || null) };
}

function asCellText(value: string | number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

function colorAt(index: number): string {
  return ["#315d50", "#b27a35", "#617c96", "#9b6258", "#758647", "#7a6593"][index % 6];
}

function download(name: string, content: Blob) {
  const url = URL.createObjectURL(content);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function QuantitativePage({
  data,
  updateData,
  isExample,
}: {
  data: WorkspaceData;
  updateData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  isExample: boolean;
}) {
  const [activeDatasetId, setActiveDatasetId] = useState("");
  const [datasetName, setDatasetName] = useState("");
  const [datasetSource, setDatasetSource] = useState("");
  const [datasetYear, setDatasetYear] = useState("");
  const [datasetRegion, setDatasetRegion] = useState("");
  const [datasetSampleSize, setDatasetSampleSize] = useState("");
  const [datasetOrigin, setDatasetOrigin] = useState<"original" | "processed">("original");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [encoding, setEncoding] = useState<CsvEncoding>("utf-8");
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [search, setSearch] = useState("");
  const [sortVariableId, setSortVariableId] = useState("");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [missingFilterId, setMissingFilterId] = useState("");
  const [firstVariableId, setFirstVariableId] = useState("");
  const [secondVariableId, setSecondVariableId] = useState("");
  const [chartType, setChartType] = useState<ChartType>("bar");
  const [chartTitle, setChartTitle] = useState("데이터 분포");
  const [xLabel, setXLabel] = useState("값");
  const [yLabel, setYLabel] = useState("빈도");
  const [legend, setLegend] = useState("빈도");
  const [chartError, setChartError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const chartRef = useRef<SVGSVGElement>(null);

  const activeDataset = data.quantitativeDatasets.find((dataset) => dataset.id === activeDatasetId)
    ?? data.quantitativeDatasets[0];
  const variableById = useMemo(
    () => new Map(activeDataset?.variables.map((variable) => [variable.id, variable]) ?? []),
    [activeDataset],
  );
  const visibleRows = useMemo(() => {
    if (!activeDataset) return [];
    const filtered = activeDataset.rows.filter((row) => {
      const matchesText = !search || Object.values(row.values).some((value) => asCellText(value).toLocaleLowerCase().includes(search.toLocaleLowerCase()));
      const matchesMissing = !missingFilterId ||
        row.values[missingFilterId] === null ||
        row.values[missingFilterId] === undefined ||
        String(row.values[missingFilterId]).trim() === "";
      return matchesText && matchesMissing;
    });
    if (!sortVariableId) return filtered;
    const variable = variableById.get(sortVariableId);
    return [...filtered].sort((left, right) => {
      const a = left.values[sortVariableId];
      const b = right.values[sortVariableId];
      if (a === null || a === undefined) return 1;
      if (b === null || b === undefined) return -1;
      const comparison = variable?.dataType === "number"
        ? Number(a) - Number(b)
        : String(a).localeCompare(String(b), "ko");
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [activeDataset, missingFilterId, search, sortDirection, sortVariableId, variableById]);

  useEffect(() => {
    let current = true;
    setCsvPreview(null);
    setPreviewError("");
    if (csvFile) {
      csvFile.arrayBuffer()
        .then((buffer) => parseCsv(decodeCsv(buffer, encoding)))
        .then((parsed) => {
          const headers = parsed[0];
          const rawRows = parsed.slice(1);
          const inferred = headers.map((name, index) => ({
            name,
            ...inferColumn(rawRows.map((row) => row[index])),
          }));
          if (!current) return;
          setCsvPreview({
            variables: inferred.map(({ name, dataType }) => ({ name, dataType })),
            rows: rawRows.map((_, rowIndex) =>
              Object.fromEntries(inferred.map((column) => [column.name, column.values[rowIndex]])),
            ),
          });
        })
        .catch((error: unknown) => {
          if (current) {
            setCsvPreview(null);
            setPreviewError(error instanceof Error ? error.message : "CSV를 읽지 못했습니다.");
          }
        });
    }
    return () => {
      current = false;
    };
  }, [csvFile, encoding]);

  function updateDataset(id: string, updater: (dataset: QuantitativeDataset) => QuantitativeDataset) {
    updateData((workspace) => ({
      ...workspace,
      quantitativeDatasets: workspace.quantitativeDatasets.map((dataset) =>
        dataset.id === id ? updater({ ...dataset, updatedAt: new Date().toISOString() }) : dataset,
      ),
    }));
  }

  function datasetFromPreview(preview: CsvPreview, name: string): QuantitativeDataset {
    const variables = preview.variables.map((variable) => createEntity({ ...variable, unit: "" }));
    const variableIdsByName = new Map(variables.map((variable) => [variable.name, variable.id]));
    return createEntity({
      name,
      sourceId: datasetSource || null,
      origin: datasetOrigin,
      year: datasetYear,
      region: datasetRegion,
      sampleSize: datasetSampleSize.trim() ? Number(datasetSampleSize) : null,
      variables,
      rows: preview.rows.map((row) =>
        createEntity({
          values: Object.fromEntries(
            Object.entries(row).map(([name, value]) => [variableIdsByName.get(name)!, value]),
          ),
        }),
      ),
    });
  }

  function finishImport() {
    if (!csvPreview || !csvFile || !datasetName.trim()) return;
    const dataset = datasetFromPreview(csvPreview, datasetName.trim());
    updateData((workspace) => ({ ...workspace, quantitativeDatasets: [...workspace.quantitativeDatasets, dataset] }));
    setActiveDatasetId(dataset.id);
    setCsvFile(null);
    setCsvPreview(null);
    setDatasetName("");
    if (fileInput.current) fileInput.current.value = "";
  }

  function createManualDataset() {
    if (!datasetName.trim()) return;
    const variables = [
      createEntity({ name: "변수 1", dataType: "number" as const, unit: "" }),
      createEntity({ name: "변수 2", dataType: "category" as const, unit: "" }),
    ];
    const dataset = createEntity({
      name: datasetName.trim(),
      sourceId: datasetSource || null,
      origin: datasetOrigin,
      year: datasetYear,
      region: datasetRegion,
      sampleSize: datasetSampleSize.trim() ? Number(datasetSampleSize) : null,
      variables,
      rows: Array.from({ length: 3 }, () =>
        createEntity({ values: Object.fromEntries(variables.map((variable) => [variable.id, null])) }),
      ),
    });
    updateData((workspace) => ({ ...workspace, quantitativeDatasets: [...workspace.quantitativeDatasets, dataset] }));
    setActiveDatasetId(dataset.id);
    setDatasetName("");
  }

  function addVariable() {
    if (!activeDataset) return;
    const variable = createEntity({ name: "새 변수", dataType: "text" as const, unit: "" });
    updateDataset(activeDataset.id, (dataset) => ({
      ...dataset,
      variables: [...dataset.variables, variable],
      rows: dataset.rows.map((row) => ({
        ...row,
        updatedAt: new Date().toISOString(),
        values: { ...row.values, [variable.id]: null },
      })),
    }));
  }

  function addRow() {
    if (!activeDataset) return;
    const row = createEntity({ values: Object.fromEntries(activeDataset.variables.map((variable) => [variable.id, null])) });
    updateDataset(activeDataset.id, (dataset) => ({ ...dataset, rows: [...dataset.rows, row] }));
  }

  function updateCell(rowId: string, variableId: string, text: string) {
    if (!activeDataset) return;
    const variable = variableById.get(variableId);
    const value = text.trim() === ""
      ? null
      : variable?.dataType === "number" && Number.isFinite(Number(text))
        ? Number(text)
        : text;
    updateDataset(activeDataset.id, (dataset) => ({
      ...dataset,
      rows: dataset.rows.map((row) =>
        row.id === rowId
          ? { ...row, updatedAt: new Date().toISOString(), values: { ...row.values, [variableId]: value } }
          : row,
      ),
    }));
  }

  function changeVariable(variableId: string, patch: { name?: string; unit?: string; dataType?: DataType }) {
    if (!activeDataset) return;
    if (patch.dataType === "number" && activeDataset.rows.some((row) => {
      const value = row.values[variableId];
      return typeof value === "string" && value.trim() !== "" && !Number.isFinite(Number(value));
    })) {
      window.alert("일부 셀은 숫자로 변환할 수 없습니다. 값을 먼저 수정하거나 문자형을 유지해 주세요.");
      return;
    }
    updateDataset(activeDataset.id, (dataset) => ({
      ...dataset,
      variables: dataset.variables.map((variable) =>
        variable.id === variableId ? { ...variable, ...patch, updatedAt: new Date().toISOString() } : variable,
      ),
      rows: patch.dataType
        ? dataset.rows.map((row) => ({
            ...row,
            values: {
              ...row.values,
              [variableId]: patch.dataType === "number"
                ? (row.values[variableId] === null || row.values[variableId] === undefined || row.values[variableId] === "" ? null : Number(row.values[variableId]))
                : row.values[variableId] === null || row.values[variableId] === undefined ? null : String(row.values[variableId]),
            },
          }))
        : dataset.rows,
    }));
  }

  function deleteDataset(dataset: QuantitativeDataset) {
    if (!window.confirm(`「${dataset.name}」분석 데이터셋을 삭제할까요?`)) return;
    updateData((workspace) => ({
      ...workspace,
      quantitativeDatasets: workspace.quantitativeDatasets.filter((item) => item.id !== dataset.id),
    }));
    setActiveDatasetId("");
  }

  function createProcessedCopy() {
    if (!activeDataset) return;
    const variables = activeDataset.variables.map((variable) =>
      createEntity({ name: variable.name, dataType: variable.dataType, unit: variable.unit }),
    );
    const variableIds = new Map(activeDataset.variables.map((variable, index) => [variable.id, variables[index].id]));
    const copy = createEntity({
      ...activeDataset,
      name: `${activeDataset.name} (가공본)`,
      origin: "processed" as const,
      variables,
      rows: activeDataset.rows.map((row) => createEntity({
        values: Object.fromEntries(
          activeDataset.variables.map((variable) => [variableIds.get(variable.id)!, row.values[variable.id] ?? null]),
        ),
      })),
    });
    updateData((workspace) => ({ ...workspace, quantitativeDatasets: [...workspace.quantitativeDatasets, copy] }));
    setActiveDatasetId(copy.id);
  }

  function exportChart(format: "svg" | "png") {
    const svg = chartRef.current;
    if (!svg) return;
    setChartError("");
    const exportSvg = svg.cloneNode(true) as SVGSVGElement;
    exportSvg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    exportSvg.setAttribute("width", "1200");
    exportSvg.setAttribute("height", "720");
    const exportStyles = document.createElementNS("http://www.w3.org/2000/svg", "style");
    exportStyles.textContent = ".chart-title{fill:#34463e;font:600 14px 'Segoe UI','Malgun Gothic',sans-serif}.chart-axis{fill:#68766e;font:10px 'Segoe UI','Malgun Gothic',sans-serif}.chart-tick,.chart-legend{fill:#728078;font:8px 'Segoe UI','Malgun Gothic',sans-serif}";
    exportSvg.prepend(exportStyles);
    const source = new XMLSerializer().serializeToString(exportSvg);
    const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
    if (format === "svg") {
      download("analysis-chart.svg", blob);
      return;
    }
    const image = new Image();
    const url = URL.createObjectURL(blob);
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 720;
      const context = canvas.getContext("2d");
      if (!context) {
        URL.revokeObjectURL(url);
        setChartError("PNG로 변환할 수 없습니다. 브라우저의 Canvas 기능을 확인해 주세요.");
        return;
      }
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((png) => {
        URL.revokeObjectURL(url);
        if (png) download("analysis-chart.png", png);
        else setChartError("PNG 파일을 생성하지 못했습니다.");
      }, "image/png");
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setChartError("그래프를 이미지로 변환하지 못했습니다.");
    };
    image.src = url;
  }

  const firstVariable = variableById.get(firstVariableId) ?? activeDataset?.variables[0];
  const secondVariable = variableById.get(secondVariableId) ?? activeDataset?.variables.find((variable) => variable.id !== firstVariable?.id);
  const chartRows = activeDataset?.rows ?? [];
  const numericVariables = activeDataset?.variables.filter((variable) => variable.dataType === "number") ?? [];
  const summary = firstVariable?.dataType === "number"
    ? numericSummary(chartRows.map((row) => row.values[firstVariable.id] as number | null | undefined))
    : null;
  const frequencies = firstVariable && firstVariable.dataType !== "number"
    ? frequency(chartRows.map((row) => row.values[firstVariable.id]))
    : [];
  const groups = firstVariable && secondVariable && firstVariable.dataType !== "number" && secondVariable.dataType === "number"
    ? groupSummary(chartRows, firstVariable.id, secondVariable.id)
    : [];
  const crosstab = firstVariable && secondVariable && firstVariable.dataType !== "number" && secondVariable.dataType !== "number"
    ? crossTab(chartRows, firstVariable.id, secondVariable.id)
    : null;
  const changes = firstVariable && secondVariable && firstVariable.dataType === "number" && secondVariable.dataType === "number"
    ? annualChanges(chartRows, firstVariable.id, secondVariable.id)
    : [];
  const annualExtent = changes.length
    ? [Math.min(...changes.map((item) => item.value)), Math.max(...changes.map((item) => item.value))]
    : [0, 1];
  const missingCount = firstVariable && activeDataset ? missingCellCount(activeDataset, firstVariable.id) : 0;
  const plotWidth = 760;
  const plotHeight = 360;
  const pad = { left: 55, right: 24, top: 45, bottom: 64 };
  const innerWidth = plotWidth - pad.left - pad.right;
  const innerHeight = plotHeight - pad.top - pad.bottom;
  const maxFrequency = Math.max(1, ...frequencies.map((item) => item.count));
  const crossMax = crosstab ? Math.max(1, ...crosstab.counts.flat()) : 1;
  const scatterPairs = firstVariable && secondVariable
    ? chartRows.flatMap((row) => {
        const x = row.values[firstVariable.id];
        const y = row.values[secondVariable.id];
        return typeof x === "number" && typeof y === "number" ? [{ x, y, id: row.id }] : [];
      })
    : [];
  const xExtent = scatterPairs.length ? [Math.min(...scatterPairs.map((point) => point.x)), Math.max(...scatterPairs.map((point) => point.x))] : [0, 1];
  const yExtent = scatterPairs.length ? [Math.min(...scatterPairs.map((point) => point.y)), Math.max(...scatterPairs.map((point) => point.y))] : [0, 1];

  return (
    <>
      <div className="page-heading">
        <div className="heading-index">05</div>
        <div className="heading-main"><div className="eyebrow">QUANTITATIVE ANALYSIS / 정량 분석</div><h1>데이터에서 패턴을 확인합니다</h1><p>원본과 가공 데이터를 구분하고, 결측값을 유지한 채 통계와 비교 그래프를 확인합니다.</p></div>
        <div className="heading-count"><strong>{String(data.quantitativeDatasets.length).padStart(2, "0")}</strong><span>DATASETS</span></div>
      </div>
      {!isExample && (
        <section className="analysis-panel">
          <div className="section-head"><div><span className="eyebrow">DATASET SETUP</span><h2>데이터 불러오기 또는 직접 입력</h2></div></div>
          <div className="analysis-form-grid">
            <label className="field"><span>데이터셋 이름</span><input value={datasetName} onChange={(event) => setDatasetName(event.target.value)} placeholder="예: 지역별 생활 만족도" /></label>
            <label className="field"><span>원본 출처 연결</span><select value={datasetSource} onChange={(event) => setDatasetSource(event.target.value)}><option value="">출처 미연결</option>{data.sources.map((source) => <option key={source.id} value={source.id}>{source.title}</option>)}</select></label>
            <label className="field"><span>데이터 구분</span><select value={datasetOrigin} onChange={(event) => setDatasetOrigin(event.target.value as "original" | "processed")}><option value="original">원본 데이터</option><option value="processed">가공 데이터</option></select></label>
            <label className="field"><span>조사 연도</span><input value={datasetYear} onChange={(event) => setDatasetYear(event.target.value)} placeholder="예: 2026" /></label>
            <label className="field"><span>지역</span><input value={datasetRegion} onChange={(event) => setDatasetRegion(event.target.value)} placeholder="예: 서울시 종로구" /></label>
            <label className="field"><span>표본 규모</span><input type="number" min="0" value={datasetSampleSize} onChange={(event) => setDatasetSampleSize(event.target.value)} placeholder="명 / 건" /></label>
          </div>
          <div className="analysis-actions">
            <label className="field encoding-select"><span>CSV 문자 인코딩</span><select value={encoding} onChange={(event) => setEncoding(event.target.value as CsvEncoding)}><option value="utf-8">UTF-8 / UTF-8 BOM</option><option value="euc-kr">CP949 / EUC-KR</option></select></label>
            <input ref={fileInput} className="visually-hidden" type="file" accept=".csv,text/csv" onChange={(event) => setCsvFile(event.target.files?.[0] ?? null)} />
            <button className="button" onClick={() => fileInput.current?.click()}>CSV 파일 선택</button>
            <button className="button" onClick={createManualDataset} disabled={!datasetName.trim()}>직접 입력 데이터셋</button>
          </div>
          {previewError && <p className="analysis-error" role="alert">미리보기 오류: {previewError}</p>}
          {csvPreview && (
            <div className="csv-preview">
              <div className="section-head"><div><span className="eyebrow">IMPORT PREVIEW · {csvPreview.rows.length} ROWS</span><h3>{csvFile?.name} · {encoding === "utf-8" ? "UTF-8" : "CP949/EUC-KR"}</h3></div><button className="button primary" disabled={!datasetName.trim()} onClick={finishImport}>미리보기 데이터 가져오기</button></div>
              <div className="table-wrap"><table className="data-table"><thead><tr>{csvPreview.variables.map((variable) => <th key={variable.name}>{variable.name}<small>{variable.dataType === "number" ? "숫자" : variable.dataType === "date" ? "날짜" : "범주/문자"}</small></th>)}</tr></thead><tbody>{csvPreview.rows.slice(0, 8).map((row, index) => <tr key={index}>{csvPreview.variables.map((variable) => <td key={variable.name}>{asCellText(row[variable.name]) || <span className="missing-cell">결측</span>}</td>)}</tr>)}</tbody></table></div>
              <p className="table-caption">앞의 8개 행 미리보기 · 빈 셀은 결측값으로 보존되며 0으로 바꾸지 않습니다.</p>
            </div>
          )}
        </section>
      )}
      {data.quantitativeDatasets.length > 0 && (
        <>
          <div className="dataset-toolbar">
            <label className="field"><span>분석 데이터셋</span><select value={activeDataset?.id ?? ""} onChange={(event) => setActiveDatasetId(event.target.value)}>{data.quantitativeDatasets.map((dataset) => <option key={dataset.id} value={dataset.id}>{dataset.name} · {dataset.origin === "original" ? "원본" : "가공"}</option>)}</select></label>
            {activeDataset && <div className="dataset-actions">
              {!isExample && <button className="button quiet" onClick={createProcessedCopy}>가공본 복제</button>}
              {!isExample && <button className="button quiet danger-text" onClick={() => deleteDataset(activeDataset)}>데이터셋 삭제</button>}
            </div>}
          </div>
          {activeDataset && (
            <>
              <div className="dataset-meta">
                <span className={`origin-chip ${activeDataset.origin}`}>{activeDataset.origin === "original" ? "원본 데이터" : "가공 데이터"}</span>
                <label>데이터셋 <input value={activeDataset.name} disabled={isExample} onChange={(event) => updateDataset(activeDataset.id, (dataset) => ({ ...dataset, name: event.target.value }))} /></label>
                <label>연도 <input value={activeDataset.year} disabled={isExample} onChange={(event) => updateDataset(activeDataset.id, (dataset) => ({ ...dataset, year: event.target.value }))} /></label>
                <label>지역 <input value={activeDataset.region} disabled={isExample} onChange={(event) => updateDataset(activeDataset.id, (dataset) => ({ ...dataset, region: event.target.value }))} /></label>
                <label>표본 <input type="number" min="0" value={activeDataset.sampleSize ?? ""} disabled={isExample} onChange={(event) => updateDataset(activeDataset.id, (dataset) => ({ ...dataset, sampleSize: event.target.value ? Number(event.target.value) : null }))} /></label>
                <label>출처 <select value={activeDataset.sourceId ?? ""} disabled={isExample} onChange={(event) => updateDataset(activeDataset.id, (dataset) => ({ ...dataset, sourceId: event.target.value || null }))}><option value="">미연결</option>{data.sources.map((source) => <option key={source.id} value={source.id}>{source.title}</option>)}</select></label>
              </div>
              {activeDataset.sourceId && <p className="table-caption">원본 출처: {data.sources.find((source) => source.id === activeDataset.sourceId)?.title ?? "삭제된 자료"}</p>}
              <section className="analysis-panel data-editor-panel">
                <div className="section-head"><div><span className="eyebrow">DATA TABLE · {visibleRows.length}/{activeDataset.rows.length} ROWS</span><h2>{activeDataset.name}</h2></div><div className="analysis-actions">
                  <label className="search-box"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="표에서 검색" /></label>
                  <select aria-label="결측값 필터" value={missingFilterId} onChange={(event) => setMissingFilterId(event.target.value)}><option value="">전체 행</option>{activeDataset.variables.map((variable) => <option key={variable.id} value={variable.id}>{variable.name} 결측만</option>)}</select>
                  {!isExample && <button className="button small-button" onClick={addVariable}>＋ 변수</button>}
                  {!isExample && <button className="button small-button" onClick={addRow}>＋ 행</button>}
                </div></div>
                <div className="table-wrap quantitative-table-wrap">
                  <table className="data-table quantitative-table">
                    <thead><tr><th>#</th>{activeDataset.variables.map((variable) => <th key={variable.id}>
                      {isExample ? variable.name : <input className="variable-name-input" aria-label="변수명" value={variable.name} onChange={(event) => changeVariable(variable.id, { name: event.target.value })} />}
                      {!isExample && <div className="variable-meta-controls"><select aria-label={`${variable.name} 자료형`} value={variable.dataType} onChange={(event) => changeVariable(variable.id, { dataType: event.target.value as DataType })}><option value="number">숫자</option><option value="category">범주</option><option value="text">문자</option><option value="date">날짜</option></select><input aria-label={`${variable.name} 단위`} value={variable.unit} onChange={(event) => changeVariable(variable.id, { unit: event.target.value })} placeholder="단위" /></div>}
                      <button className="sort-button" onClick={() => { setSortVariableId(variable.id); setSortDirection((current) => sortVariableId === variable.id && current === "asc" ? "desc" : "asc"); }}>정렬 {sortVariableId === variable.id ? sortDirection === "asc" ? "↑" : "↓" : "↕"}</button>
                      {!isExample && activeDataset.variables.length > 1 && <button className="sort-button danger-text" onClick={() => updateDataset(activeDataset.id, (dataset) => ({
                        ...dataset,
                        variables: dataset.variables.filter((item) => item.id !== variable.id),
                        rows: dataset.rows.map((row) => {
                          const { [variable.id]: _removed, ...values } = row.values;
                          return { ...row, values, updatedAt: new Date().toISOString() };
                        }),
                      }))}>변수 삭제</button>}
                    </th>)}{!isExample && <th>행</th>}</tr></thead>
                    <tbody>{visibleRows.map((row) => <tr key={row.id}><td>{activeDataset.rows.findIndex((item) => item.id === row.id) + 1}</td>{activeDataset.variables.map((variable) => <td key={variable.id}>{isExample ? asCellText(row.values[variable.id]) : <input aria-label={`${variable.name} 값`} className={row.values[variable.id] === null ? "missing-input" : ""} type={variable.dataType === "number" ? "number" : "text"} value={asCellText(row.values[variable.id])} placeholder="결측" onChange={(event) => updateCell(row.id, variable.id, event.target.value)} />}</td>)}{!isExample && <td><button className="text-button danger-text" aria-label="행 삭제" onClick={() => updateDataset(activeDataset.id, (dataset) => ({ ...dataset, rows: dataset.rows.filter((item) => item.id !== row.id) }))}>삭제</button></td>}</tr>)}</tbody>
                  </table>
                </div>
                {!activeDataset.rows.length && <div className="small-empty">데이터 행이 없습니다. 행을 추가하거나 CSV를 불러오세요.</div>}
                <p className="table-caption">결측 셀 {activeDataset.variables.reduce((sum, variable) => sum + missingCellCount(activeDataset, variable.id), 0)}개 · 결측값은 통계에서 제외되며 0으로 대체되지 않습니다.</p>
              </section>

              <section className="analysis-panel">
                <div className="section-head"><div><span className="eyebrow">DESCRIPTIVE ANALYSIS</span><h2>계산과 비교</h2></div></div>
                <div className="analysis-form-grid analysis-options">
                  <label className="field"><span>변수 A / 분류 기준</span><select value={firstVariable?.id ?? ""} onChange={(event) => setFirstVariableId(event.target.value)}>{activeDataset.variables.map((variable) => <option key={variable.id} value={variable.id}>{variable.name}</option>)}</select></label>
                  <label className="field"><span>변수 B / 비교 변수</span><select value={secondVariable?.id ?? ""} onChange={(event) => setSecondVariableId(event.target.value)}><option value="">선택 안 함</option>{activeDataset.variables.filter((variable) => variable.id !== firstVariable?.id).map((variable) => <option key={variable.id} value={variable.id}>{variable.name}</option>)}</select></label>
                  <label className="field"><span>그래프 유형</span><select value={chartType} onChange={(event) => setChartType(event.target.value as ChartType)}><option value="bar">막대그래프</option><option value="line">선그래프</option><option value="stacked">누적 막대그래프</option><option value="scatter">산점도</option><option value="table">비교표</option></select></label>
                  {chartType === "scatter" && <label className="field"><span>수치 변수 선택</span><span>{numericVariables.length}개 숫자 변수</span></label>}
                </div>
                {summary && <div className="stat-cards">
                  {[["유효 표본", String(summary.count)], ["결측", String(missingCount)], ["평균", summary.mean?.toLocaleString("ko-KR") ?? "—"], ["중앙값", summary.median?.toLocaleString("ko-KR") ?? "—"], ["최솟값", summary.minimum?.toLocaleString("ko-KR") ?? "—"], ["최댓값", summary.maximum?.toLocaleString("ko-KR") ?? "—"]].map(([label, value]) => <div className="stat-card" key={label}><span>{label}{label === "평균" || label === "중앙값" || label === "최솟값" || label === "최댓값" ? ` · ${firstVariable?.unit || "단위 미입력"}` : ""}</span><strong>{value}</strong></div>)}
                </div>}
                {!summary && firstVariable && <div className="stat-cards"><div className="stat-card"><span>관측 범주</span><strong>{frequencies.length}</strong></div><div className="stat-card"><span>결측</span><strong>{missingCount}</strong></div><div className="stat-card"><span>유효 응답</span><strong>{frequencies.reduce((sum, item) => sum + item.count, 0)}</strong></div></div>}
                <div className="chart-settings">
                  <label>그래프 제목<input value={chartTitle} onChange={(event) => setChartTitle(event.target.value)} /></label>
                  <label>X축<input value={xLabel} onChange={(event) => setXLabel(event.target.value)} /></label>
                  <label>Y축<input value={yLabel} onChange={(event) => setYLabel(event.target.value)} /></label>
                  <label>범례 / 단위<input value={legend} onChange={(event) => setLegend(event.target.value)} /></label>
                  <div className="chart-export"><button className="button small-button" onClick={() => exportChart("svg")}>SVG 내보내기</button><button className="button small-button" onClick={() => exportChart("png")}>PNG 내보내기</button></div>
                </div>
                {chartError && <p className="analysis-error" role="alert">{chartError}</p>}
                {changes.length > 0 && <div className="table-wrap annual-change-table"><table className="data-table"><thead><tr><th>연도</th><th>평균 · {secondVariable?.unit || "단위 미입력"}</th><th>변화량</th><th>증감률</th></tr></thead><tbody>{changes.map((item) => <tr key={item.year}><td>{item.year}</td><td>{item.value.toLocaleString("ko-KR")}</td><td>{item.difference?.toLocaleString("ko-KR") ?? "기준 연도"}</td><td>{item.percentChange === null ? "—" : `${item.percentChange.toFixed(1)}%`}</td></tr>)}</tbody></table><p className="table-caption">연도 변수 A와 수치 변수 B의 연도별 평균을 비교합니다. 기준값이 0 이하이면 증감률은 표시하지 않습니다.</p></div>}
                {groups.length > 0 && <div className="table-wrap annual-change-table"><table className="data-table"><thead><tr><th>{firstVariable?.name}</th><th>표본</th><th>평균 · {secondVariable?.unit || "단위 미입력"}</th></tr></thead><tbody>{groups.map((item) => <tr key={item.group}><td>{item.group}</td><td>{item.count}</td><td>{item.mean.toLocaleString("ko-KR")}</td></tr>)}</tbody></table><p className="table-caption">집단별 비교는 결측값을 제외한 평균입니다.</p></div>}
                {crosstab && <div className="table-wrap annual-change-table"><table className="data-table"><thead><tr><th>{firstVariable?.name} × {secondVariable?.name}</th>{crosstab.columnLabels.map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{crosstab.rowLabels.map((label, rowIndex) => <tr key={label}><th>{label}</th>{crosstab.counts[rowIndex].map((count, columnIndex) => <td key={crosstab.columnLabels[columnIndex]}>{count}</td>)}</tr>)}</tbody></table><p className="table-caption">교차표는 두 변수 모두 값이 있는 행만 집계합니다.</p></div>}
                {!activeDataset.variables.length || !activeDataset.rows.length ? <div className="small-empty">분석하려면 변수와 데이터 행을 입력해 주세요.</div> : (
                  <div className="chart-frame">
                    <svg ref={chartRef} className="analysis-chart" viewBox={`0 0 ${plotWidth} ${plotHeight}`} role="img" aria-label={chartTitle}>
                      <rect width={plotWidth} height={plotHeight} fill="#fff" />
                      <text x={plotWidth / 2} y="24" textAnchor="middle" className="chart-title">{chartTitle}</text>
                      <line x1={pad.left} y1={pad.top} x2={pad.left} y2={plotHeight - pad.bottom} stroke="#b8c1ba" />
                      <line x1={pad.left} y1={plotHeight - pad.bottom} x2={plotWidth - pad.right} y2={plotHeight - pad.bottom} stroke="#b8c1ba" />
                      <text x={plotWidth / 2} y={plotHeight - 12} textAnchor="middle" className="chart-axis">{xLabel}{firstVariable ? ` · ${firstVariable.name}` : ""}</text>
                      <text transform={`translate(15 ${plotHeight / 2}) rotate(-90)`} textAnchor="middle" className="chart-axis">{yLabel}{legend ? ` · ${legend}` : ""}</text>
                      {chartType === "scatter" && scatterPairs.map((point) => {
                        const x = pad.left + (xExtent[0] === xExtent[1] ? 0.5 : (point.x - xExtent[0]) / (xExtent[1] - xExtent[0])) * innerWidth;
                        const y = pad.top + innerHeight - (yExtent[0] === yExtent[1] ? 0.5 : (point.y - yExtent[0]) / (yExtent[1] - yExtent[0])) * innerHeight;
                        return <circle key={point.id} cx={x} cy={y} r="4" fill={colorAt(0)} opacity=".8" />;
                      })}
                      {chartType === "scatter" && <>
                        <text x={pad.left} y={plotHeight - pad.bottom + 18} className="chart-tick">{xExtent[0]}</text><text x={plotWidth - pad.right} y={plotHeight - pad.bottom + 18} textAnchor="end" className="chart-tick">{xExtent[1]}</text>
                        <text x={pad.left - 7} y={plotHeight - pad.bottom} textAnchor="end" className="chart-tick">{yExtent[0]}</text><text x={pad.left - 7} y={pad.top + 5} textAnchor="end" className="chart-tick">{yExtent[1]}</text>
                      </>}
                      {chartType === "line" && changes.length > 0 && changes.map((item, index) => {
                        const slot = innerWidth / Math.max(1, changes.length);
                        const y = pad.top + innerHeight - (annualExtent[0] === annualExtent[1] ? 0.5 : (item.value - annualExtent[0]) / (annualExtent[1] - annualExtent[0])) * innerHeight;
                        const centerX = pad.left + index * slot + slot / 2;
                        const previous = changes[index - 1];
                        const previousY = previous
                          ? pad.top + innerHeight - (annualExtent[0] === annualExtent[1] ? 0.5 : (previous.value - annualExtent[0]) / (annualExtent[1] - annualExtent[0])) * innerHeight
                          : y;
                        return <g key={item.year}>
                          {index > 0 && <line x1={pad.left + (index - 1) * slot + slot / 2} y1={previousY} x2={centerX} y2={y} stroke={colorAt(0)} strokeWidth="2" />}
                          <circle cx={centerX} cy={y} r="4" fill={colorAt(0)} />
                          <text x={centerX} y={plotHeight - pad.bottom + 16} textAnchor="middle" className="chart-tick">{item.year}</text>
                          <text x={centerX} y={y - 6} textAnchor="middle" className="chart-tick">{item.value.toLocaleString("ko-KR")}</text>
                        </g>;
                      })}
                      {(chartType === "bar" || chartType === "line") && frequencies.map((item, index) => {
                        const slot = innerWidth / Math.max(1, frequencies.length);
                        const barWidth = Math.max(4, slot * 0.62);
                        const barHeight = (item.count / maxFrequency) * innerHeight;
                        const x = pad.left + index * slot + (slot - barWidth) / 2;
                        const y = plotHeight - pad.bottom - barHeight;
                        const centerX = x + barWidth / 2;
                        return <g key={item.value}>
                          {chartType === "bar" && <rect x={x} y={y} width={barWidth} height={barHeight} fill={colorAt(0)} />}
                          {chartType === "line" && index > 0 && <line x1={pad.left + (index - 1) * slot + slot / 2} y1={plotHeight - pad.bottom - (frequencies[index - 1].count / maxFrequency) * innerHeight} x2={centerX} y2={y} stroke={colorAt(0)} strokeWidth="2" />}
                          {chartType === "line" && <circle cx={centerX} cy={y} r="4" fill={colorAt(0)} />}
                          <text x={centerX} y={plotHeight - pad.bottom + 16} textAnchor="middle" className="chart-tick">{item.value.slice(0, 12)}</text>
                          <text x={centerX} y={y - 5} textAnchor="middle" className="chart-tick">{item.count}</text>
                        </g>;
                      })}
                      {chartType === "stacked" && crosstab && crosstab.rowLabels.map((rowLabel, rowIndex) => {
                        const slot = innerWidth / Math.max(1, crosstab.rowLabels.length);
                        const barWidth = Math.max(4, slot * 0.62);
                        let bottom = plotHeight - pad.bottom;
                        return <g key={rowLabel}>
                          {crosstab.counts[rowIndex].map((count, columnIndex) => {
                            const height = (count / crossMax) * innerHeight;
                            bottom -= height;
                            return <rect key={crosstab.columnLabels[columnIndex]} x={pad.left + rowIndex * slot + (slot - barWidth) / 2} y={bottom} width={barWidth} height={height} fill={colorAt(columnIndex)} />;
                          })}
                          <text x={pad.left + rowIndex * slot + slot / 2} y={plotHeight - pad.bottom + 16} textAnchor="middle" className="chart-tick">{rowLabel.slice(0, 12)}</text>
                        </g>;
                      })}
                      {(chartType === "stacked" || chartType === "table") && crosstab && crosstab.columnLabels.map((label, index) => <g key={label}><rect x={pad.left + index * 118} y={pad.top - 7} width="9" height="9" fill={colorAt(index)} /><text x={pad.left + index * 118 + 14} y={pad.top + 1} className="chart-legend">{label.slice(0, 16)}</text></g>)}
                      {chartType === "table" && crosstab && crosstab.rowLabels.map((rowLabel, rowIndex) => <text key={rowLabel} x={pad.left + rowIndex * 95} y={plotHeight - pad.bottom - 12} className="chart-tick">{rowLabel.slice(0, 10)}: {crosstab.counts[rowIndex].join(" / ")}</text>)}
                    </svg>
                  </div>
                )}
                {frequencies.length > 0 && <div className="table-wrap annual-change-table"><table className="data-table"><thead><tr><th>{firstVariable?.name}</th><th>빈도</th><th>구성비</th></tr></thead><tbody>{frequencies.map((item) => {
                  const total = frequencies.reduce((sum, frequencyItem) => sum + frequencyItem.count, 0);
                  return <tr key={item.value}><td>{item.value}</td><td>{item.count}</td><td>{total ? `${((item.count / total) * 100).toFixed(1)}%` : "—"}</td></tr>;
                })}</tbody></table><p className="table-caption">구성비 분모는 해당 변수의 결측값을 제외한 유효 관측치입니다.</p></div>}
                {chartType === "stacked" && (!crosstab || !secondVariable) && <p className="analysis-hint">누적 막대그래프에는 범주형 변수 두 개가 필요합니다. 변수 B를 선택하세요.</p>}
                {chartType === "scatter" && numericVariables.length < 2 && <p className="analysis-hint">산점도에는 숫자형 변수 두 개가 필요합니다.</p>}
                {chartType === "line" && firstVariable?.dataType !== "number" && <p className="analysis-hint">범주 순서대로 빈도를 연결합니다. 연도별 변화 분석에는 숫자형 연도 변수를 선택하세요.</p>}
              </section>
            </>
          )}
        </>
      )}
      {!data.quantitativeDatasets.length && <div className="small-empty">정량 데이터가 없습니다. CSV를 미리 보거나 직접 입력해 데이터셋을 만드세요.</div>}
    </>
  );
}
