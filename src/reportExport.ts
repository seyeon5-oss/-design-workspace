import type { ResearchReport, ResearchReportSection, WorkspaceData } from "./types";

export interface ReportExportBundle {
  report: ResearchReport;
  synthesis: WorkspaceData["researchSyntheses"][number] | null;
  sections: ResearchReportSection[];
  sources: WorkspaceData["sources"];
  attachments: WorkspaceData["reportAttachments"];
}

export function createReportExportBundle(data: WorkspaceData, reportId: string): ReportExportBundle {
  const report = data.researchReports.find((item) => item.id === reportId);
  if (!report) throw new Error("내보낼 보고서를 찾을 수 없습니다.");
  const sections = data.reportSections
    .filter((item) => item.reportId === reportId)
    .sort((left, right) => left.order - right.order);
  const sourceIds = new Set([...report.sourceIds, ...sections.flatMap((item) => item.sourceIds)]);
  const attachmentIds = new Set(sections.flatMap((item) => item.attachmentIds));
  return {
    report,
    synthesis: report.synthesisId
      ? data.researchSyntheses.find((item) => item.id === report.synthesisId) ?? null
      : null,
    sections,
    sources: data.sources.filter((item) => sourceIds.has(item.id)),
    attachments: data.reportAttachments.filter((item) => attachmentIds.has(item.id)),
  };
}

function safeUrl(value: string): string {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

export function reportToMarkdown(bundle: ReportExportBundle): string {
  const sources = new Map(bundle.sources.map((source) => [source.id, source]));
  const lines = [`# ${bundle.report.title}`, ""];
  if (bundle.synthesis) lines.push(`Research synthesis: ${bundle.synthesis.title}`, "");
  for (const section of bundle.sections) {
    lines.push(`## ${section.title}`, "", section.body, "");
    if (section.sourceIds.length) {
      lines.push("### Sources");
      for (const id of section.sourceIds) {
        const source = sources.get(id);
        if (source) {
          const url = safeUrl(source.url);
          lines.push(url ? `- [${source.title}](${url})` : `- ${source.title}`);
        }
      }
      lines.push("");
    }
    if (section.requirementIds.length) lines.push(`Requirements: ${section.requirementIds.join(", ")}`, "");
    const files = bundle.attachments.filter((item) => section.attachmentIds.includes(item.id));
    if (files.length) lines.push(`Attachments (included in JSON export): ${files.map((item) => item.fileName).join(", ")}`, "");
  }
  if (bundle.report.sourceIds.length) {
    lines.push("## Report sources", "");
    for (const id of bundle.report.sourceIds) {
      const source = sources.get(id);
      if (!source) continue;
      const url = safeUrl(source.url);
      lines.push(url ? `- [${source.title}](${url})` : `- ${source.title}`);
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function reportToCsv(bundle: ReportExportBundle): string {
  const sourceNames = new Map(bundle.sources.map((source) => [source.id, source.title]));
  const rows = [
    ["report", "section_order", "section", "content", "sources", "requirements", "attachments"],
    ...bundle.sections.map((section) => [
      bundle.report.title,
      String(section.order + 1),
      section.title,
      section.body,
      section.sourceIds.map((id) => sourceNames.get(id) ?? id).join("; "),
      section.requirementIds.join("; "),
      bundle.attachments.filter((item) => section.attachmentIds.includes(item.id)).map((item) => item.fileName).join("; "),
    ]),
  ];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function reportToJson(bundle: ReportExportBundle): string {
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    '"': "&quot;",
    "'": "&apos;",
  })[character] ?? character);
}

export function reportToSvg(bundle: ReportExportBundle): string {
  const lines = [bundle.report.title, ...(bundle.synthesis ? [`Synthesis: ${bundle.synthesis.title}`] : []), ""];
  for (const section of bundle.sections) {
    lines.push(section.title, ...section.body.split(/\r?\n/), "");
    const sourceNames = section.sourceIds
      .map((id) => bundle.sources.find((source) => source.id === id)?.title ?? id);
    if (sourceNames.length) lines.push(`Sources: ${sourceNames.join(", ")}`);
    if (section.requirementIds.length) lines.push(`Requirements: ${section.requirementIds.join(", ")}`);
    const attachments = bundle.attachments.filter((item) => section.attachmentIds.includes(item.id));
    if (attachments.length) lines.push(`Attachments: ${attachments.map((item) => item.fileName).join(", ")}`);
    lines.push("");
  }
  const lineHeight = 24;
  const height = Math.max(300, 48 + lines.length * lineHeight);
  const text = lines.map((line, index) =>
    `<text x="36" y="${42 + index * lineHeight}" class="${index === 0 ? "title" : "body"}">${escapeXml(line)}</text>`,
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}"><style>text{font-family:Arial,sans-serif;fill:#252d2c;white-space:pre-wrap}.title{font-size:24px;font-weight:700}.body{font-size:16px}</style><rect width="100%" height="100%" fill="#fbfbf8"/>${text}</svg>`;
}

export async function svgToPngBlob(svg: string, width = 1200): Promise<Blob> {
  const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const imageUrl = URL.createObjectURL(svgBlob);
  try {
    const image = new Image();
    image.src = imageUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("보고서 미리보기를 PNG 이미지로 변환하지 못했습니다."));
    });
    const height = Math.ceil(image.height * (width / image.width));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("이 브라우저에서는 PNG 내보내기를 사용할 수 없습니다.");
    context.fillStyle = "#fbfbf8";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG 파일을 생성하지 못했습니다.")), "image/png");
    });
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}
