import { describe, expect, it } from "vitest";
import {
  appendClaimRevision,
  createLogicReview,
  evaluateCaseComparison,
  runStructuralLogicChecks,
} from "./phaseThree";
import { createEntity, defaultWorkspace, validateWorkspace } from "./domain";
import { validateAndReadBackup } from "./domain";
import type {
  ArgumentMap,
  ArgumentMapEdge,
  ArgumentMapNode,
  ArgumentMapReference,
  CaseComparisonCriterion,
  CaseStudy,
  Counterargument,
  Evidence,
  Source,
} from "./types";

function createCase(overrides: Partial<Omit<CaseStudy, "id" | "createdAt" | "updatedAt">> = {}): CaseStudy {
  return createEntity({
    title: "사례",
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
    effectVerification: "not-assessed" as const,
    verificationMethod: "",
    evidenceIds: [],
    visualSimilarity: null,
    visualSimilarityRationale: "",
    problemSolutionSimilarity: null,
    problemSolutionSimilarityRationale: "",
    sourceIds: [],
    comparisonScores: {},
    ...overrides,
  });
}

function addEvidence(data: ReturnType<typeof defaultWorkspace>) {
  const source: Source = createEntity({
    title: "출처", type: "보고서" as const, author: "", publisher: "", publishedAt: "", url: "", doi: "",
    subject: "", region: "", studyPeriod: "", sampleSize: "", method: "", summary: "",
    verification: "unchecked" as const, limitations: "", questionIds: [],
  });
  const evidence: Evidence = createEntity({
    sourceId: source.id, excerpt: "원문 근거", page: "", value: "", unit: "", questionIds: [], qualitativeResponseId: null,
  });
  data.sources.push(source);
  data.evidence.push(evidence);
  return { source, evidence };
}

describe("Phase 3-1 domain", () => {
  it("keeps missing weighted case scores missing instead of treating them as zero", () => {
    const criteria: CaseComparisonCriterion[] = [
      createEntity({ name: "접근성", kind: "numeric" as const, weight: 2 }),
      createEntity({ name: "이용 평가", kind: "qualitative" as const, weight: 1 }),
    ];
    const item = createCase({ comparisonScores: { [criteria[0].id]: 4 } });
    expect(evaluateCaseComparison(item, criteria)).toEqual({
      score: null,
      completion: 50,
      completed: 1,
      total: 2,
    });
    expect(item.comparisonScores[criteria[1].id]).toBeUndefined();
  });

  it("calculates a weighted numeric comparison only when every weighted score exists", () => {
    const criteria = [
      createEntity< Omit<CaseComparisonCriterion, "id" | "createdAt" | "updatedAt"> >({ name: "접근성", kind: "numeric", weight: 2 }),
      createEntity({ name: "유지관리", kind: "numeric" as const, weight: 1 }),
    ];
    const item = createCase({ comparisonScores: { [criteria[0].id]: 4, [criteria[1].id]: 1 } });
    expect(evaluateCaseComparison(item, criteria)).toMatchObject({ score: 3, completion: 100, completed: 2, total: 2 });
  });

  it("accepts N:N typed evidence mappings without copying source records", () => {
    const data = defaultWorkspace();
    const { evidence } = addEvidence(data);
    const map: ArgumentMap = createEntity({ title: "논증 맵" });
    const first: ArgumentMapNode = createEntity({ mapId: map.id, kind: "claim" as const, text: "주장", x: 0, y: 0 });
    const second: ArgumentMapNode = createEntity({ mapId: map.id, kind: "other" as const, text: "다른 노드", x: 1, y: 1 });
    data.argumentMaps.push(map);
    data.argumentMapNodes.push(first, second);
    data.argumentMapReferences.push(
      createEntity< Omit<ArgumentMapReference, "id" | "createdAt" | "updatedAt"> >({
        mapId: map.id, nodeId: first.id, sourceKind: "evidence", sourceId: evidence.id, relation: "supports",
      }),
      createEntity({
        mapId: map.id, nodeId: second.id, sourceKind: "evidence", sourceId: evidence.id, relation: "contextualizes" as const,
      }),
    );
    const validated = validateWorkspace(data);
    expect(validated.argumentMapReferences).toHaveLength(2);
    expect(validated.evidence).toEqual([evidence]);
  });

  it("rejects unresolved typed argument references", () => {
    const data = defaultWorkspace();
    const map = createEntity({ title: "논증 맵" });
    const node = createEntity({ mapId: map.id, kind: "evidence" as const, text: "근거", x: 0, y: 0 });
    data.argumentMaps.push(map);
    data.argumentMapNodes.push(node);
    data.argumentMapReferences.push(createEntity({
      mapId: map.id, nodeId: node.id, sourceKind: "evidence" as const, sourceId: "missing-evidence", relation: "supports" as const,
    }));
    expect(() => validateWorkspace(data)).toThrow(/참조 무결성/);
  });

  it("appends claim revisions without changing earlier revision content", () => {
    const data = defaultWorkspace();
    const counterargument: Counterargument = createEntity({
      claimId: null, targetClaim: "기존 주장", designProposal: "", opposingEvidenceIds: [], stakeholderPerspective: "",
      alternativeCause: "", nonSpatialSolution: "", caseStudyIds: [], applicableConditions: "",
      reviewStatus: "unreviewed" as const, verificationNeeds: "", impact: "unknown" as const,
    });
    data.counterarguments.push(counterargument);
    const first = appendClaimRevision(data, counterargument.id, {
      claimText: "기존 주장 유지", disposition: "maintained", rationale: "추가 검증 전 보류하지 않음",
    });
    data.claimRevisions.push(first);
    const second = appendClaimRevision(data, counterargument.id, {
      claimText: "조건을 한정한 주장", disposition: "modified", rationale: "적용 범위를 좁힘",
    });
    data.claimRevisions.push(second);
    expect(data.claimRevisions.map((item) => item.claimText)).toEqual(["기존 주장 유지", "조건을 한정한 주장"]);
    expect(data.claimRevisions[0]).toEqual(first);
  });

  it("reports structural case gaps without marking user review checks complete", () => {
    const data = defaultWorkspace();
    const item = createCase();
    data.caseStudies.push(item);
    const review = createLogicReview("case-study", item.id);
    const findings = runStructuralLogicChecks(data, review);
    expect(findings.map((finding) => finding.code)).toEqual(expect.arrayContaining([
      "missing-evidence", "missing-source", "spatial-link-gap",
    ]));
    expect(Object.values(review.userChecks).every((checked) => !checked)).toBe(true);
  });

  it("migrates schema-v3 records and backups while preserving existing analysis data", () => {
    const current = defaultWorkspace();
    const { source, evidence } = addEvidence(current);
    const { caseStudies: _caseStudies, caseStudyAssets: _assets, caseComparisonCriteria: _criteria,
      argumentMaps: _maps, argumentMapNodes: _nodes, argumentMapReferences: _references, argumentMapEdges: _edges,
      logicReviews: _reviews, counterarguments: _counterarguments, claimRevisions: _revisions, ...phaseTwo } = current;
    const schemaV3 = { ...phaseTwo, schemaVersion: 3 };
    const migrated = validateWorkspace(schemaV3);
    expect(migrated.schemaVersion).toBe(5);
    expect(migrated.sources).toEqual([source]);
    expect(migrated.evidence).toEqual([evidence]);
    expect(migrated.argumentMaps).toEqual([]);
    const restored = validateAndReadBackup({
      format: "research-workspace",
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      data: schemaV3,
    });
    expect(restored.schemaVersion).toBe(5);
    expect(restored.data.evidence).toEqual([evidence]);
  });

  it("round-trips local case image data and its metadata in a full backup", () => {
    const data = defaultWorkspace();
    const item = createCase();
    data.caseStudies.push(item);
    data.caseStudyAssets.push(createEntity({
      caseStudyId: item.id,
      fileName: "site-plan.png",
      mediaType: "image/png",
      sizeBytes: 5,
      dataUrl: "data:image/png;base64,YWJjZA==",
      kind: "drawing" as const,
    }));
    const backup = validateAndReadBackup({
      format: "research-workspace",
      schemaVersion: 5,
      exportedAt: new Date().toISOString(),
      data,
    });
    expect(backup.data.caseStudies).toEqual([item]);
    expect(backup.data.caseStudyAssets[0]).toMatchObject({
      caseStudyId: item.id,
      fileName: "site-plan.png",
      mediaType: "image/png",
      dataUrl: "data:image/png;base64,YWJjZA==",
      kind: "drawing",
    });
  });

  it("flags unreferenced causal edges and missing spatial links as structural gaps", () => {
    const data = defaultWorkspace();
    const map = createEntity({ title: "논증 맵" });
    const first = createEntity({ mapId: map.id, kind: "claim" as const, text: "원인 주장", x: 0, y: 0 });
    const second = createEntity({ mapId: map.id, kind: "claim" as const, text: "결과 주장", x: 1, y: 1 });
    const edge: ArgumentMapEdge = createEntity({
      mapId: map.id, sourceNodeId: first.id, targetNodeId: second.id, relation: "leads-to" as const, rationale: "",
    });
    data.argumentMaps.push(map);
    data.argumentMapNodes.push(first, second);
    data.argumentMapEdges.push(edge);
    const findings = runStructuralLogicChecks(data, createLogicReview("argument-map", map.id));
    expect(findings.map((finding) => finding.code)).toEqual(expect.arrayContaining([
      "missing-evidence", "unsupported-causality", "spatial-link-gap",
    ]));
  });
});
