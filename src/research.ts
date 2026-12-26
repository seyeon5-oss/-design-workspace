import { createEntity } from "./domain";
import type {
  BriefRequirement,
  DesignStrategy,
  FinalProblemDefinition,
  ProblemAlternative,
  ProblemComparisonCriterion,
  ProblemDefinitionRevision,
  ResearchReport,
  ResearchReportVersion,
  StrategyCriterion,
  StrategyScore,
  SynthesisNodeKind,
  WorkspaceData,
} from "./types";

export interface WeightedEvaluation {
  score: number | null;
  completion: number;
  completed: number;
  total: number;
}

export function evaluateProblemAlternative(
  alternative: ProblemAlternative,
  criteria: ProblemComparisonCriterion[],
): WeightedEvaluation {
  const weighted = criteria.filter((criterion) => criterion.weight > 0);
  const completed = weighted.filter((criterion) => {
    const score = alternative.comparisonScores[criterion.id];
    return typeof score === "number" && Number.isFinite(score);
  });
  const totalWeight = weighted.reduce((total, criterion) => total + criterion.weight, 0);
  return {
    score: weighted.length && completed.length === weighted.length
      ? weighted.reduce((total, criterion) => total + (alternative.comparisonScores[criterion.id] as number) * criterion.weight, 0) / totalWeight
      : null,
    completion: weighted.length ? Math.round((completed.length / weighted.length) * 100) : 0,
    completed: completed.length,
    total: weighted.length,
  };
}

export interface StrategyEvaluation extends WeightedEvaluation {
  missingEvidenceCriterionIds: string[];
}

export function evaluateDesignStrategy(
  strategy: DesignStrategy,
  criteria: StrategyCriterion[],
  scores: StrategyScore[],
): StrategyEvaluation {
  const weighted = criteria.filter((criterion) => criterion.weight > 0);
  const scoreByCriterion = new Map(
    scores.filter((score) => score.strategyId === strategy.id).map((score) => [score.criterionId, score]),
  );
  const missingEvidenceCriterionIds = weighted
    .filter((criterion) => criterion.requiredEvidence && !(scoreByCriterion.get(criterion.id)?.evidenceIds.length))
    .map((criterion) => criterion.id);
  const completed = weighted.filter((criterion) => {
    const score = scoreByCriterion.get(criterion.id)?.score;
    return typeof score === "number" && Number.isFinite(score) &&
      (!criterion.requiredEvidence || Boolean(scoreByCriterion.get(criterion.id)?.evidenceIds.length));
  });
  const totalWeight = weighted.reduce((total, criterion) => total + criterion.weight, 0);
  return {
    score: weighted.length && completed.length === weighted.length
      ? weighted.reduce((total, criterion) => total + (scoreByCriterion.get(criterion.id)?.score ?? 0) * criterion.weight, 0) / totalWeight
      : null,
    completion: weighted.length ? Math.round((completed.length / weighted.length) * 100) : 0,
    completed: completed.length,
    total: weighted.length,
    missingEvidenceCriterionIds,
  };
}

export function createProblemDefinitionRevision(
  data: WorkspaceData,
  definitionId: string,
  reason: string,
): ProblemDefinitionRevision {
  const definition = data.finalProblemDefinitions.find((item) => item.id === definitionId);
  if (!definition) throw new Error("기록할 최종 문제 정의를 찾을 수 없습니다.");
  const alternatives = data.problemAlternatives
    .filter((item) => item.definitionId === definitionId)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const snapshot = JSON.stringify({
    definition,
    alternatives,
    criteria: data.problemComparisonCriteria,
  });
  const version = data.problemDefinitionRevisions
    .filter((item) => item.definitionId === definitionId)
    .reduce((latest, item) => Math.max(latest, item.version), 0) + 1;
  return createEntity({ definitionId, version, reason: reason.trim(), snapshot });
}

export interface SynthesisCoverage {
  questionCount: number;
  coveredQuestionCount: number;
  uncoveredQuestionIds: string[];
  uncoveredRequirementIds: string[];
  unresolvedCounterargumentIds: string[];
}

export function evaluateSynthesisCoverage(data: WorkspaceData, synthesisId: string): SynthesisCoverage {
  const links = data.synthesisLinks.filter((item) => item.synthesisId === synthesisId);
  const evidenceQuestionIds = new Set(
    links.filter((item) => item.sourceKind === "evidence").flatMap((item) => item.questionIds),
  );
  const uncoveredQuestionIds = data.questions
    .filter((question) => !evidenceQuestionIds.has(question.id))
    .map((question) => question.id);
  const linkedRequirementIds = new Set(links.flatMap((item) => item.requirementIds));
  const uncoveredRequirementIds = data.briefRequirements
    .filter((requirement) => requirement.status === "accepted" && !linkedRequirementIds.has(requirement.id))
    .map((requirement) => requirement.id);
  const unresolvedCounterargumentIds = [...new Set(
    links
      .filter((item) => item.sourceKind === "counterargument")
      .map((item) => data.counterarguments.find((record) => record.id === item.sourceId))
      .filter((record) => record && (record.reviewStatus !== "reviewed" || record.opposingEvidenceIds.length === 0))
      .map((record) => record!.id),
  )];
  return {
    questionCount: data.questions.length,
    coveredQuestionCount: data.questions.length - uncoveredQuestionIds.length,
    uncoveredQuestionIds,
    uncoveredRequirementIds,
    unresolvedCounterargumentIds,
  };
}

export interface SynthesisNodeOption {
  kind: SynthesisNodeKind;
  id: string;
  label: string;
}

export function listSynthesisNodes(data: WorkspaceData): SynthesisNodeOption[] {
  return [
    ...data.claims.map((item) => ({ kind: "claim" as const, id: item.id, label: item.text })),
    ...data.evidence.map((item) => ({ kind: "evidence" as const, id: item.id, label: item.excerpt || "근거 발췌 미입력" })),
    ...data.insights.map((item) => ({ kind: "insight" as const, id: item.id, label: item.title })),
    ...data.spatialOpportunities.map((item) => ({ kind: "spatial-opportunity" as const, id: item.id, label: item.problemSpace || "공간 개입 검토" })),
    ...data.problemAlternatives.map((item) => ({ kind: "problem-alternative" as const, id: item.id, label: item.title })),
    ...data.designStrategies.map((item) => ({ kind: "design-strategy" as const, id: item.id, label: item.title })),
    ...data.counterarguments.map((item) => ({ kind: "counterargument" as const, id: item.id, label: item.targetClaim || item.designProposal || "반론" })),
  ];
}

function reportSnapshotData(data: WorkspaceData, report: ResearchReport) {
  const sections = data.reportSections
    .filter((item) => item.reportId === report.id)
    .sort((left, right) => left.order - right.order);
  const sourceIds = new Set([...report.sourceIds, ...sections.flatMap((item) => item.sourceIds)]);
  const attachmentIds = new Set(sections.flatMap((item) => item.attachmentIds));
  const synthesisLinkIds = new Set(sections.flatMap((item) => item.synthesisLinkIds));
  return {
    report,
    synthesis: report.synthesisId
      ? data.researchSyntheses.find((item) => item.id === report.synthesisId) ?? null
      : null,
    sections,
    sources: data.sources.filter((item) => sourceIds.has(item.id)).sort((left, right) => left.id.localeCompare(right.id)),
    synthesisLinks: data.synthesisLinks.filter((item) => synthesisLinkIds.has(item.id)).sort((left, right) => left.id.localeCompare(right.id)),
    attachments: data.reportAttachments.filter((item) => attachmentIds.has(item.id)).sort((left, right) => left.id.localeCompare(right.id)),
  };
}

export function createReportSnapshot(data: WorkspaceData, reportId: string): string {
  const report = data.researchReports.find((item) => item.id === reportId);
  if (!report) throw new Error("버전으로 저장할 연구 보고서를 찾을 수 없습니다.");
  return JSON.stringify(reportSnapshotData(data, report));
}

export function hasReportChanges(data: WorkspaceData, reportId: string): boolean {
  const latest = data.reportVersions
    .filter((item) => item.reportId === reportId)
    .reduce<ResearchReportVersion | null>((current, item) =>
      !current || item.version > current.version ? item : current, null);
  return !latest || latest.snapshot !== createReportSnapshot(data, reportId);
}

export function createReportVersion(data: WorkspaceData, reportId: string): ResearchReportVersion {
  const version = data.reportVersions
    .filter((item) => item.reportId === reportId)
    .reduce((latest, item) => Math.max(latest, item.version), 0) + 1;
  return createEntity({ reportId, version, snapshot: createReportSnapshot(data, reportId) });
}

export function nextRequirementCode(requirements: BriefRequirement[]): string {
  const existing = new Set(requirements.map((item) => item.code));
  let number = requirements.length + 1;
  while (existing.has(`REQ-${String(number).padStart(3, "0")}`)) number += 1;
  return `REQ-${String(number).padStart(3, "0")}`;
}

export function findUnresolvedCounterarguments(data: WorkspaceData, alternative: ProblemAlternative): string[] {
  return alternative.counterargumentIds.filter((id) => {
    const counterargument = data.counterarguments.find((item) => item.id === id);
    return !counterargument || counterargument.reviewStatus !== "reviewed" || counterargument.opposingEvidenceIds.length === 0;
  });
}

export function selectProblemAlternative(
  definition: FinalProblemDefinition,
  alternatives: ProblemAlternative[],
  alternativeId: string,
): { definition: FinalProblemDefinition; alternatives: ProblemAlternative[] } {
  if (!alternatives.some((item) => item.id === alternativeId && item.definitionId === definition.id)) {
    throw new Error("선택할 문제 정의 대안을 찾을 수 없습니다.");
  }
  const now = new Date().toISOString();
  return {
    definition: { ...definition, selectedAlternativeId: alternativeId, updatedAt: now },
    alternatives: alternatives.map((item) => item.definitionId !== definition.id ? item : {
      ...item,
      status: item.id === alternativeId ? "selected" : item.status === "selected" ? "proposed" : item.status,
      updatedAt: item.definitionId === definition.id ? now : item.updatedAt,
    }),
  };
}
