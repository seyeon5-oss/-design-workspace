import { createEntity } from "./domain";
import type {
  CaseComparisonCriterion,
  CaseStudy,
  ClaimRevision,
  ClaimRevisionDisposition,
  LogicReview,
  LogicReviewStage,
  WorkspaceData,
} from "./types";

export interface CaseComparisonEvaluation {
  score: number | null;
  completion: number;
  completed: number;
  total: number;
}

export function evaluateCaseComparison(
  item: CaseStudy,
  criteria: CaseComparisonCriterion[],
): CaseComparisonEvaluation {
  const weighted = criteria.filter((criterion) => criterion.weight > 0);
  const completed = weighted.filter((criterion) => {
    const score = item.comparisonScores[criterion.id];
    return criterion.kind === "numeric"
      ? typeof score === "number" && Number.isFinite(score)
      : typeof score === "string" && score.trim().length > 0;
  });
  const comparable = weighted.length > 0 &&
    completed.length === weighted.length &&
    weighted.every((criterion) => criterion.kind === "numeric");
  const totalWeight = weighted.reduce((sum, criterion) => sum + criterion.weight, 0);
  return {
    score: comparable
      ? weighted.reduce((sum, criterion) => sum + (item.comparisonScores[criterion.id] as number) * criterion.weight, 0) / totalWeight
      : null,
    completion: weighted.length ? Math.round((completed.length / weighted.length) * 100) : 0,
    completed: completed.length,
    total: weighted.length,
  };
}

export type LogicFindingCode =
  | "missing-evidence"
  | "missing-source"
  | "unsupported-causality"
  | "unresolved-reference"
  | "spatial-link-gap";

export interface LogicFinding {
  code: LogicFindingCode;
  message: string;
}

function evidenceHasSource(data: WorkspaceData, evidenceId: string): boolean {
  const evidence = data.evidence.find((item) => item.id === evidenceId);
  return Boolean(evidence && data.sources.some((source) => source.id === evidence.sourceId));
}

export function runStructuralLogicChecks(data: WorkspaceData, review: LogicReview): LogicFinding[] {
  const findings: LogicFinding[] = [];
  const add = (code: LogicFindingCode, message: string) => {
    if (!findings.some((finding) => finding.code === code)) findings.push({ code, message });
  };
  if (!review.targetId) {
    add("unresolved-reference", "검토 대상이 삭제되었거나 연결되지 않았습니다.");
    return findings;
  }

  if (review.stage === "case-study") {
    const item = data.caseStudies.find((caseStudy) => caseStudy.id === review.targetId);
    if (!item) {
      add("unresolved-reference", "연결된 사례를 찾을 수 없습니다.");
      return findings;
    }
    if (!item.evidenceIds.length) add("missing-evidence", "사례에 연결된 근거가 없습니다.");
    if (!item.sourceIds.length || item.sourceIds.some((id) => !data.sources.some((source) => source.id === id))) {
      add("missing-source", "사례 출처가 없거나 연결된 출처를 찾을 수 없습니다.");
    }
    if (item.evidenceIds.some((id) => !evidenceHasSource(data, id))) {
      add("unresolved-reference", "사례 근거 또는 그 근거의 출처를 찾을 수 없습니다.");
    }
    if (!item.spatialAnalysis.trim()) add("spatial-link-gap", "사례의 공간 분석이 비어 있습니다.");
  } else if (review.stage === "argument-map") {
    const map = data.argumentMaps.find((item) => item.id === review.targetId);
    if (!map) {
      add("unresolved-reference", "연결된 논증 맵을 찾을 수 없습니다.");
      return findings;
    }
    const nodes = data.argumentMapNodes.filter((node) => node.mapId === map.id);
    const references = data.argumentMapReferences.filter((reference) => reference.mapId === map.id);
    if (!references.some((reference) => reference.sourceKind === "evidence")) {
      add("missing-evidence", "논증 맵에 연결된 Evidence가 없습니다.");
    }
    if (references.some((reference) =>
      reference.sourceKind === "evidence" && !evidenceHasSource(data, reference.sourceId),
    )) {
      add("missing-source", "논증 맵의 Evidence에 출처가 없거나 출처 참조를 찾을 수 없습니다.");
    }
    if (references.some((reference) =>
      !nodes.some((node) => node.id === reference.nodeId) ||
      (reference.sourceKind === "claim" && !data.claims.some((item) => item.id === reference.sourceId)) ||
      (reference.sourceKind === "insight" && !data.insights.some((item) => item.id === reference.sourceId)) ||
      (reference.sourceKind === "spatial-opportunity" && !data.spatialOpportunities.some((item) => item.id === reference.sourceId)) ||
      (reference.sourceKind === "evidence" && !data.evidence.some((item) => item.id === reference.sourceId))
    )) {
      add("unresolved-reference", "논증 맵의 원본 또는 맵 노드 참조를 찾을 수 없습니다.");
    }
    const nodeIdsWithEvidence = new Set(references.filter((reference) => reference.sourceKind === "evidence").map((reference) => reference.nodeId));
    const claimsCausality = data.argumentMapEdges.some((edge) =>
      edge.mapId === map.id &&
      edge.relation === "leads-to" &&
      !nodeIdsWithEvidence.has(edge.sourceNodeId) &&
      !nodeIdsWithEvidence.has(edge.targetNodeId),
    );
    if (claimsCausality) {
      add("unsupported-causality", "인과 방향 연결에 연결된 Evidence가 없습니다. 구조 누락 알림이며 인과의 진위를 판정하지 않습니다.");
    }
    if (!references.some((reference) => reference.sourceKind === "spatial-opportunity")) {
      add("spatial-link-gap", "논증 맵에 연결된 공간 개입 검토가 없습니다.");
    }
  } else {
    const item = data.counterarguments.find((counterargument) => counterargument.id === review.targetId);
    if (!item) {
      add("unresolved-reference", "연결된 반론 기록을 찾을 수 없습니다.");
      return findings;
    }
    if (!item.opposingEvidenceIds.length) add("missing-evidence", "연결된 반대 근거가 없습니다.");
    if (item.opposingEvidenceIds.some((id) => !evidenceHasSource(data, id))) {
      add("missing-source", "반대 근거에 출처가 없거나 출처 참조를 찾을 수 없습니다.");
    }
    if ((item.claimId && !data.claims.some((claim) => claim.id === item.claimId)) ||
      item.caseStudyIds.some((id) => !data.caseStudies.some((caseStudy) => caseStudy.id === id))) {
      add("unresolved-reference", "반론의 주장 또는 사례 참조를 찾을 수 없습니다.");
    }
    if (!item.nonSpatialSolution.trim()) add("spatial-link-gap", "비공간 해결 가능성이 기록되지 않았습니다.");
  }

  return findings;
}

export function appendClaimRevision(
  data: WorkspaceData,
  counterargumentId: string,
  revision: {
    claimText: string;
    disposition: ClaimRevisionDisposition;
    rationale: string;
  },
): ClaimRevision {
  if (!data.counterarguments.some((item) => item.id === counterargumentId)) {
    throw new Error("주장 개정 이력의 반론 기록을 찾을 수 없습니다.");
  }
  return createEntity({ counterargumentId, ...revision });
}

export function createLogicReview(
  stage: LogicReviewStage,
  targetId: string,
): LogicReview {
  return createEntity({
    stage,
    targetId,
    status: "not-reviewed",
    reviewNotes: "",
    userChecks: {
      evidenceReviewed: false,
      sourceReviewed: false,
      causalityReviewed: false,
      referencesResolved: false,
      spatialRelevanceReviewed: false,
      counterargumentsReviewed: false,
    },
  });
}
