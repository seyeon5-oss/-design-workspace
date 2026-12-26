import { describe, expect, it } from "vitest";
import { createEntity, defaultWorkspace, evaluateCandidate, removeCandidate, removeEvidence, removeQuestion, removeSource, validateAndReadBackup, validateWorkspace } from "./domain";
import { SCHEMA_VERSION } from "./types";
import type { Claim, ClaimEvidenceLink, Evidence, ProblemCandidate, ResearchQuestion, Source } from "./types";

describe("research workspace domain", () => {
  it("does not calculate a weighted score while any positive-weight criterion is missing", () => {
    const workspace = defaultWorkspace();
    const candidate = createEntity({
      title: "후보",
      background: "",
      causes: "",
      affectedUsers: "",
      existingSolutions: "",
      limitations: "",
      spatialPotential: "",
      feasibility: "",
      scores: { [workspace.criteria[0].id]: 4 },
      rationales: {},
    }) as ProblemCandidate;

    expect(evaluateCandidate(candidate, workspace.criteria)).toMatchObject({
      score: null,
      completion: 25,
      completed: 1,
      total: 4,
    });
  });

  it("normalizes weights after all weighted criteria have a score", () => {
    const workspace = defaultWorkspace();
    workspace.criteria[0].weight = 1;
    workspace.criteria[1].weight = 3;
    workspace.criteria[2].weight = 0;
    workspace.criteria[3].weight = 0;
    const candidate = createEntity({
      title: "후보",
      background: "",
      causes: "",
      affectedUsers: "",
      existingSolutions: "",
      limitations: "",
      spatialPotential: "",
      feasibility: "",
      scores: { [workspace.criteria[0].id]: 4, [workspace.criteria[1].id]: 2 },
      rationales: {},
    }) as ProblemCandidate;

    expect(evaluateCandidate(candidate, workspace.criteria)).toMatchObject({
      score: 2.5,
      completion: 100,
      completed: 2,
      total: 2,
    });
  });

  it("does not show a completion rate when every criterion has zero weight", () => {
    const workspace = defaultWorkspace();
    workspace.criteria.forEach((criterion) => {
      criterion.weight = 0;
    });
    const candidate = createEntity({
      title: "후보",
      background: "",
      causes: "",
      affectedUsers: "",
      existingSolutions: "",
      limitations: "",
      spatialPotential: "",
      feasibility: "",
      scores: {},
      rationales: {},
    }) as ProblemCandidate;

    expect(evaluateCandidate(candidate, workspace.criteria)).toMatchObject({
      score: null,
      completion: 0,
      completed: 0,
      total: 0,
    });
  });

  it("removes source evidence and its claim links as one cascade", () => {
    const workspace = defaultWorkspace();
    const source = createEntity({ title: "출처" }) as Source;
    const evidence = createEntity({
      sourceId: source.id,
      excerpt: "발췌",
      page: "1",
      value: "",
      unit: "",
      questionIds: [],
      qualitativeResponseId: null,
    }) as Evidence;
    const claim = createEntity({ text: "주장", type: "fact" as const }) as Claim;
    const link = createEntity({
      evidenceId: evidence.id,
      claimId: claim.id,
      relation: "support" as const,
      rationale: "",
    }) as ClaimEvidenceLink;
    workspace.sources.push(source);
    workspace.evidence.push(evidence);
    workspace.claims.push(claim);
    workspace.claimEvidenceLinks.push(link);

    const result = removeSource(workspace, source.id);
    expect(result.sources).toHaveLength(0);
    expect(result.evidence).toHaveLength(0);
    expect(result.claimEvidenceLinks).toHaveLength(0);
    expect(result.claims).toHaveLength(1);
  });

  it("unlinks a deleted candidate without losing evidence linked to its questions", () => {
    const workspace = defaultWorkspace();
    const candidate = createEntity({
      title: "후보",
      background: "",
      causes: "",
      affectedUsers: "",
      existingSolutions: "",
      limitations: "",
      spatialPotential: "",
      feasibility: "",
      scores: {},
      rationales: {},
    }) as ProblemCandidate;
    const question = createEntity({
      title: "질문",
      topicIds: [candidate.id],
      hypothesis: "",
      verify: "",
      requiredMaterials: "",
      methods: "",
      falsificationMaterials: "",
      status: "unverified" as const,
      additionalResearch: "",
    }) as ResearchQuestion;
    question.updatedAt = "2020-01-01T00:00:00.000Z";
    const source = createEntity({ title: "자료", questionIds: [question.id] }) as Source;
    workspace.candidates.push(candidate);
    workspace.questions.push(question);
    workspace.sources.push(source);

    const result = removeCandidate(workspace, candidate.id);
    expect(result.candidates).toHaveLength(0);
    expect(result.questions[0].topicIds).toEqual([]);
    expect(result.sources[0].questionIds).toEqual([question.id]);
    expect(result.questions[0].updatedAt).not.toBe("2020-01-01T00:00:00.000Z");
  });

  it("cleans question links and updates related records when a question is removed", () => {
    const workspace = defaultWorkspace();
    const question = createEntity({
      title: "질문",
      topicIds: [],
      hypothesis: "",
      verify: "",
      requiredMaterials: "",
      methods: "",
      falsificationMaterials: "",
      status: "unverified" as const,
      additionalResearch: "",
    }) as ResearchQuestion;
    const source = createEntity({ title: "자료", questionIds: [question.id] }) as Source;
    source.updatedAt = "2020-01-01T00:00:00.000Z";
    const evidence = createEntity({
      sourceId: source.id,
      excerpt: "발췌",
      page: "",
      value: "",
      unit: "",
      questionIds: [question.id],
      qualitativeResponseId: null,
    }) as Evidence;
    evidence.updatedAt = "2020-01-01T00:00:00.000Z";
    workspace.questions.push(question);
    workspace.sources.push(source);
    workspace.evidence.push(evidence);

    const result = removeQuestion(workspace, question.id);
    expect(result.questions).toHaveLength(0);
    expect(result.sources[0].questionIds).toEqual([]);
    expect(result.evidence[0].questionIds).toEqual([]);
    expect(result.sources[0].updatedAt).not.toBe("2020-01-01T00:00:00.000Z");
    expect(result.evidence[0].updatedAt).not.toBe("2020-01-01T00:00:00.000Z");
  });

  it("rejects a backup with a broken source reference", () => {
    const workspace = defaultWorkspace();
    workspace.evidence.push(
      createEntity({
        sourceId: "missing-source",
        excerpt: "발췌",
        page: "",
        value: "",
        unit: "",
        questionIds: [],
        qualitativeResponseId: null,
      }),
    );

    expect(() =>
      validateAndReadBackup({
        format: "research-workspace",
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        data: workspace,
      }),
    ).toThrow(/참조 무결성/);
  });

  it("migrates a schema-v1 workspace without changing Phase 1 records or relationships", () => {
    const workspace = defaultWorkspace();
    const candidate = createEntity({
      title: "후보", background: "", causes: "", affectedUsers: "", existingSolutions: "", limitations: "",
      spatialPotential: "", feasibility: "", scores: {}, rationales: {},
    }) as ProblemCandidate;
    const question = createEntity({
      title: "질문", topicIds: [candidate.id], hypothesis: "", verify: "", requiredMaterials: "", methods: "",
      falsificationMaterials: "", status: "in-progress" as const, additionalResearch: "",
    }) as ResearchQuestion;
    const source = createEntity({
      title: "원본",
      type: "인터뷰" as const,
      author: "",
      publisher: "",
      publishedAt: "",
      url: "",
      doi: "",
      subject: "",
      region: "",
      studyPeriod: "",
      sampleSize: "",
      method: "",
      summary: "",
      verification: "unchecked" as const,
      limitations: "",
      questionIds: [question.id],
    }) as Source;
    const evidence = createEntity({
      sourceId: source.id, excerpt: "발췌", page: "2", value: "", unit: "", questionIds: [question.id],
    }) as Omit<Evidence, "qualitativeResponseId">;
    const claim = createEntity({ text: "주장", type: "interpretation" as const }) as Claim;
    const link = createEntity({
      evidenceId: evidence.id, claimId: claim.id, relation: "support" as const, rationale: "근거 이유",
    }) as ClaimEvidenceLink;
    workspace.candidates.push(candidate);
    workspace.questions.push(question);
    workspace.sources.push(source);
    workspace.evidence.push(evidence as Evidence);
    workspace.claims.push(claim);
    workspace.claimEvidenceLinks.push(link);
    const { quantitativeDatasets: _quantitativeDatasets, qualitativeStudies: _qualitativeStudies, ...phaseOne } = workspace;
    const legacy = {
      ...phaseOne,
      schemaVersion: 1,
      evidence: phaseOne.evidence.map(({ qualitativeResponseId: _responseId, ...item }) => item),
    };

    const migrated = validateWorkspace(legacy);
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
    expect(migrated.candidates).toEqual(workspace.candidates);
    expect(migrated.questions).toEqual(workspace.questions);
    expect(migrated.sources).toEqual(workspace.sources);
    expect(migrated.evidence[0]).toMatchObject({ id: evidence.id, sourceId: source.id, questionIds: [question.id], qualitativeResponseId: null });
    expect(migrated.claims).toEqual(workspace.claims);
    expect(migrated.claimEvidenceLinks).toEqual(workspace.claimEvidenceLinks);
    expect(migrated.quantitativeDatasets).toEqual([]);
    expect(migrated.qualitativeStudies).toEqual([]);
    expect(migrated.affinityCards).toEqual([]);
    expect(migrated.causeDiagrams).toEqual([]);
    expect(migrated.insights).toEqual([]);
  });

  it("accepts and upgrades a schema-v1 JSON backup", () => {
    const workspace = defaultWorkspace();
    const question = createEntity({
      title: "질문",
      topicIds: [],
      hypothesis: "",
      verify: "",
      requiredMaterials: "",
      methods: "",
      falsificationMaterials: "",
      status: "in-progress" as const,
      additionalResearch: "",
    }) as ResearchQuestion;
    const source = createEntity({
      title: "원본",
      type: "인터뷰" as const,
      author: "",
      publisher: "",
      publishedAt: "",
      url: "",
      doi: "",
      subject: "",
      region: "",
      studyPeriod: "",
      sampleSize: "",
      method: "",
      summary: "",
      verification: "unchecked" as const,
      limitations: "",
      questionIds: [question.id],
    }) as Source;
    const evidence = createEntity({
      sourceId: source.id,
      excerpt: "기존 근거",
      page: "3",
      value: "",
      unit: "",
      questionIds: [question.id],
    }) as Omit<Evidence, "qualitativeResponseId">;
    workspace.questions.push(question);
    workspace.sources.push(source);
    workspace.evidence.push(evidence as Evidence);
    const { quantitativeDatasets: _quantitativeDatasets, qualitativeStudies: _qualitativeStudies, ...phaseOne } = workspace;
    const backup = validateAndReadBackup({
      format: "research-workspace",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: {
        ...phaseOne,
        schemaVersion: 1,
        evidence: phaseOne.evidence.map(({ qualitativeResponseId: _responseId, ...item }) => item),
      },
    });
    expect(backup.schemaVersion).toBe(SCHEMA_VERSION);
    expect(backup.data.schemaVersion).toBe(SCHEMA_VERSION);
    expect(backup.data.criteria).toEqual(workspace.criteria);
    expect(backup.data.questions).toEqual(workspace.questions);
    expect(backup.data.sources).toEqual(workspace.sources);
    expect(backup.data.evidence[0]).toMatchObject({
      id: evidence.id,
      sourceId: source.id,
      questionIds: [question.id],
      qualitativeResponseId: null,
    });
  });

  it("migrates schema-v2 analysis data while preserving existing datasets", () => {
    const workspace = defaultWorkspace();
    const dataset = createEntity({
      name: "기존 정량 데이터",
      sourceId: null,
      origin: "processed" as const,
      year: "2025",
      region: "서울",
      sampleSize: null,
      variables: [],
      rows: [],
    });
    workspace.quantitativeDatasets.push(dataset);
    const schemaV2 = { ...workspace, schemaVersion: 2 };

    const migrated = validateWorkspace(schemaV2);
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
    expect(migrated.quantitativeDatasets).toEqual([dataset]);
    expect(migrated.affinityGroups).toEqual([]);
    expect(migrated.spatialOpportunities).toEqual([]);
  });

  it("rejects orphaned analysis references in a backup", () => {
    const workspace = defaultWorkspace();
    workspace.affinityCards.push(createEntity({
      evidenceId: "missing-evidence",
      groupId: null,
      x: 10,
      y: 20,
      classification: "normal" as const,
    }));

    expect(() => validateAndReadBackup({
      format: "research-workspace",
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: workspace,
    })).toThrow(/참조 무결성/);
  });

  it("removes an evidence source reference from analysis without invalidating the workspace", () => {
    const workspace = defaultWorkspace();
    const source = createEntity({
      title: "자료", type: "보고서" as const, author: "", publisher: "", publishedAt: "", url: "", doi: "",
      subject: "", region: "", studyPeriod: "", sampleSize: "", method: "", summary: "",
      verification: "unchecked" as const, limitations: "", questionIds: [],
    }) as Source;
    const evidence = createEntity({
      sourceId: source.id, excerpt: "근거", page: "", value: "", unit: "", questionIds: [], qualitativeResponseId: null,
    }) as Evidence;
    const group = createEntity({ name: "그룹", parentId: null, x: 0, y: 0, representativeEvidenceId: evidence.id, insight: "" });
    const card = createEntity({ evidenceId: evidence.id, groupId: group.id, x: 0, y: 0, classification: "normal" as const });
    const diagram = createEntity({ title: "문제 트리", type: "problem-tree" as const });
    const node = createEntity({
      diagramId: diagram.id, kind: "cause" as const, title: "원인", description: "", rationale: "",
      confidence: "hypothesis" as const, evidenceIds: [evidence.id], x: 0, y: 0,
    });
    const insight = createEntity({
      title: "인사이트", observation: "", users: "", context: "", repeatedPattern: "", interpretation: "",
      solutionLimits: "", spatialImplication: "", validationNeeded: "", affinityGroupIds: [], causeNodeIds: [],
      quantitativeDatasetIds: [], qualitativeStudyIds: [],
    });
    const evidenceLink = createEntity({ insightId: insight.id, evidenceId: evidence.id, relation: "support" as const });
    workspace.sources.push(source);
    workspace.evidence.push(evidence);
    workspace.affinityGroups.push(group);
    workspace.affinityCards.push(card);
    workspace.causeDiagrams.push(diagram);
    workspace.causeNodes.push(node);
    workspace.insights.push(insight);
    workspace.insightEvidenceLinks.push(evidenceLink);

    const removed = removeEvidence(workspace, evidence.id);
    expect(removed.affinityCards).toEqual([]);
    expect(removed.affinityGroups[0].representativeEvidenceId).toBeNull();
    expect(removed.causeNodes[0].evidenceIds).toEqual([]);
    expect(removed.insightEvidenceLinks).toEqual([]);
    expect(validateWorkspace(removed)).toEqual(removed);
  });
});
