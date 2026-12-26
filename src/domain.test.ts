import { describe, expect, it } from "vitest";
import { createEntity, defaultWorkspace, evaluateCandidate, removeCandidate, removeQuestion, removeSource, validateAndReadBackup } from "./domain";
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
      }),
    );

    expect(() =>
      validateAndReadBackup({
        format: "research-workspace",
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        data: workspace,
      }),
    ).toThrow(/참조 무결성/);
  });
});
