import { describe, expect, it } from "vitest";
import { createEntity, defaultWorkspace, removeEvidence, removeSource, validateAndReadBackup, validateWorkspace } from "./domain";
import {
  createProblemDefinitionRevision,
  createReportVersion,
  evaluateDesignStrategy,
  evaluateProblemAlternative,
  evaluateSynthesisCoverage,
  hasReportChanges,
} from "./research";
import { createReportExportBundle, reportToCsv, reportToJson, reportToMarkdown, reportToSvg } from "./reportExport";
import type {
  BriefRequirement,
  DesignStrategy,
  Evidence,
  FinalProblemDefinition,
  ProblemAlternative,
  ProblemComparisonCriterion,
  ResearchReport,
  ResearchReportAttachment,
  ResearchReportSection,
  Source,
  StrategyCriterion,
  StrategyScore,
  SynthesisLink,
} from "./types";

function createSource(overrides: Partial<Omit<Source, "id" | "createdAt" | "updatedAt">> = {}): Source {
  return createEntity({
    title: "출처",
    type: "보고서",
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
    verification: "unchecked",
    limitations: "",
    questionIds: [],
    ...overrides,
  });
}

function createEvidence(sourceId: string, excerpt = "근거"): Evidence {
  return createEntity({
    sourceId,
    excerpt,
    page: "",
    value: "",
    unit: "",
    questionIds: [],
    qualitativeResponseId: null,
  });
}

function createReport(): ResearchReport {
  return createEntity({ title: "연구 보고서", synthesisId: null, sourceIds: [] });
}

describe("Phase 3-2 research domain", () => {
  it("does not complete a strategy when required evidence is missing", () => {
    const strategy: DesignStrategy = createEntity({
      title: "전략",
      statement: "",
      status: "proposed",
      problemAlternativeId: null,
      evidenceIds: [],
      counterargumentIds: [],
    });
    const required: StrategyCriterion = createEntity({ name: "사용자 요구", weight: 2, requiredEvidence: true });
    const optional: StrategyCriterion = createEntity({ name: "운영 가능성", weight: 1, requiredEvidence: false });
    const scores: StrategyScore[] = [
      createEntity({ strategyId: strategy.id, criterionId: required.id, score: 5, rationale: "", evidenceIds: [] }),
      createEntity({ strategyId: strategy.id, criterionId: optional.id, score: 4, rationale: "", evidenceIds: [] }),
    ];

    expect(evaluateDesignStrategy(strategy, [required, optional], scores)).toEqual({
      score: null,
      completion: 50,
      completed: 1,
      total: 2,
      missingEvidenceCriterionIds: [required.id],
    });
    expect(evaluateDesignStrategy(strategy, [required, optional], [
      { ...scores[0], evidenceIds: ["evidence-1"] },
      scores[1],
    ])).toMatchObject({ score: 14 / 3, completion: 100, completed: 2, missingEvidenceCriterionIds: [] });
  });

  it("keeps problem-alternative comparisons incomplete until all weighted criteria have scores", () => {
    const criteria: ProblemComparisonCriterion[] = [
      createEntity({ name: "영향", weight: 2 }),
      createEntity({ name: "실행", weight: 1 }),
    ];
    const alternative: ProblemAlternative = createEntity({
      definitionId: "definition-1",
      title: "대안",
      statement: "",
      rationale: "",
      status: "proposed",
      candidateIds: [],
      evidenceIds: [],
      counterargumentIds: [],
      comparisonScores: { [criteria[0].id]: 4 },
    });
    expect(evaluateProblemAlternative(alternative, criteria)).toMatchObject({
      score: null,
      completion: 50,
      completed: 1,
      total: 2,
    });
  });

  it("records immutable problem-definition snapshots with increasing versions", () => {
    const data = defaultWorkspace();
    const definition: FinalProblemDefinition = createEntity({
      title: "문제",
      statement: "초기 문장",
      scope: "",
      status: "draft",
      selectedAlternativeId: null,
    });
    data.finalProblemDefinitions.push(definition);
    const first = createProblemDefinitionRevision(data, definition.id, "초안");
    data.problemDefinitionRevisions.push(first);
    data.finalProblemDefinitions[0] = { ...definition, statement: "수정 문장" };
    const second = createProblemDefinitionRevision(data, definition.id, "근거 추가");

    expect(first.version).toBe(1);
    expect(second.version).toBe(2);
    expect(JSON.parse(first.snapshot).definition.statement).toBe("초기 문장");
    expect(JSON.parse(second.snapshot).definition.statement).toBe("수정 문장");
  });

  it("reports uncovered questions, accepted requirements, and unresolved rebuttals", () => {
    const data = defaultWorkspace();
    const questionOne = createEntity({ title: "질문 1", topicIds: [], hypothesis: "", verify: "", requiredMaterials: "", methods: "", falsificationMaterials: "", status: "unverified" as const, additionalResearch: "" });
    const questionTwo = createEntity({ title: "질문 2", topicIds: [], hypothesis: "", verify: "", requiredMaterials: "", methods: "", falsificationMaterials: "", status: "unverified" as const, additionalResearch: "" });
    const requirement: BriefRequirement = createEntity({
      code: "REQ-001",
      title: "필수 요구",
      description: "",
      priority: "must",
      status: "accepted",
      strategyIds: [],
      insightIds: [],
      evidenceIds: [],
      questionIds: [],
      counterargumentIds: [],
    });
    const source = createSource();
    const evidence = createEvidence(source.id);
    const counterargument = createEntity({
      claimId: null,
      targetClaim: "주장",
      designProposal: "",
      opposingEvidenceIds: [],
      stakeholderPerspective: "",
      alternativeCause: "",
      nonSpatialSolution: "",
      caseStudyIds: [],
      applicableConditions: "",
      reviewStatus: "in-review" as const,
      verificationNeeds: "",
      impact: "unknown" as const,
    });
    const synthesis = createEntity({ title: "종합" });
    const evidenceLink: SynthesisLink = createEntity({
      synthesisId: synthesis.id,
      sourceKind: "evidence",
      sourceId: evidence.id,
      relation: "supports",
      questionIds: [questionOne.id],
      requirementIds: [],
      rationale: "",
    });
    const rebuttalLink: SynthesisLink = createEntity({
      synthesisId: synthesis.id,
      sourceKind: "counterargument",
      sourceId: counterargument.id,
      relation: "contradicts",
      questionIds: [],
      requirementIds: [],
      rationale: "",
    });
    data.questions.push(questionOne, questionTwo);
    data.briefRequirements.push(requirement);
    data.sources.push(source);
    data.evidence.push(evidence);
    data.counterarguments.push(counterargument);
    data.researchSyntheses.push(synthesis);
    data.synthesisLinks.push(evidenceLink, rebuttalLink);

    expect(evaluateSynthesisCoverage(data, synthesis.id)).toEqual({
      questionCount: 2,
      coveredQuestionCount: 1,
      uncoveredQuestionIds: [questionTwo.id],
      uncoveredRequirementIds: [requirement.id],
      unresolvedCounterargumentIds: [counterargument.id],
    });
  });

  it("validates typed links across definitions, strategies, briefs, synthesis, and reports", () => {
    const data = defaultWorkspace();
    const question = createEntity({ title: "질문", topicIds: [], hypothesis: "", verify: "", requiredMaterials: "", methods: "", falsificationMaterials: "", status: "unverified" as const, additionalResearch: "" });
    const source = createSource({ questionIds: [question.id] });
    const evidence = createEvidence(source.id);
    data.questions.push(question);
    data.sources.push(source);
    data.evidence.push(evidence);

    const definition: FinalProblemDefinition = createEntity({
      title: "문제 정의",
      statement: "문제",
      scope: "",
      status: "selected",
      selectedAlternativeId: null,
    });
    const problemCriterion: ProblemComparisonCriterion = createEntity({ name: "영향", weight: 1 });
    const alternative: ProblemAlternative = createEntity({
      definitionId: definition.id,
      title: "대안",
      statement: "",
      rationale: "",
      status: "selected",
      candidateIds: [],
      evidenceIds: [evidence.id],
      counterargumentIds: [],
      comparisonScores: { [problemCriterion.id]: 4 },
    });
    data.finalProblemDefinitions.push({ ...definition, selectedAlternativeId: alternative.id });
    data.problemComparisonCriteria.push(problemCriterion);
    data.problemAlternatives.push(alternative);

    const strategy: DesignStrategy = createEntity({
      title: "전략",
      statement: "",
      status: "selected",
      problemAlternativeId: alternative.id,
      evidenceIds: [evidence.id],
      counterargumentIds: [],
    });
    const strategyCriterion: StrategyCriterion = createEntity({ name: "근거", weight: 1, requiredEvidence: true });
    const strategyScore: StrategyScore = createEntity({
      strategyId: strategy.id,
      criterionId: strategyCriterion.id,
      score: 4,
      rationale: "",
      evidenceIds: [evidence.id],
    });
    const requirement: BriefRequirement = createEntity({
      code: "REQ-001",
      title: "요구사항",
      description: "",
      priority: "must",
      status: "accepted",
      strategyIds: [strategy.id],
      insightIds: [],
      evidenceIds: [evidence.id],
      questionIds: [question.id],
      counterargumentIds: [],
    });
    const synthesis = createEntity({ title: "종합" });
    const synthesisLink: SynthesisLink = createEntity({
      synthesisId: synthesis.id,
      sourceKind: "evidence",
      sourceId: evidence.id,
      relation: "supports",
      questionIds: [question.id],
      requirementIds: [requirement.id],
      rationale: "",
    });
    const report = createReport();
    const section: ResearchReportSection = createEntity({
      reportId: report.id,
      title: "결과",
      body: "",
      order: 0,
      sourceIds: [source.id],
      requirementIds: [requirement.id],
      synthesisLinkIds: [synthesisLink.id],
      attachmentIds: [],
    });
    data.designStrategies.push(strategy);
    data.strategyCriteria.push(strategyCriterion);
    data.strategyScores.push(strategyScore);
    data.briefRequirements.push(requirement);
    data.researchSyntheses.push(synthesis);
    data.synthesisLinks.push(synthesisLink);
    data.researchReports.push({ ...report, synthesisId: synthesis.id, sourceIds: [source.id] });
    data.reportSections.push(section);

    expect(validateWorkspace(data)).toEqual(data);
    expect(() => validateWorkspace({
      ...data,
      synthesisLinks: [{ ...synthesisLink, sourceId: "missing-node" }],
    })).toThrow(/참조 무결성/);
  });

  it("cascades source removal through report sources and reused graph evidence", () => {
    const data = defaultWorkspace();
    const source = createSource();
    const evidence = createEvidence(source.id);
    const synthesis = createEntity({ title: "종합" });
    const link: SynthesisLink = createEntity({
      synthesisId: synthesis.id,
      sourceKind: "evidence",
      sourceId: evidence.id,
      relation: "supports",
      questionIds: [],
      requirementIds: [],
      rationale: "",
    });
    const report = createReport();
    const section: ResearchReportSection = createEntity({
      reportId: report.id,
      title: "근거",
      body: "",
      order: 0,
      sourceIds: [source.id],
      requirementIds: [],
      synthesisLinkIds: [link.id],
      attachmentIds: [],
    });
    data.sources.push(source);
    data.evidence.push(evidence);
    data.researchSyntheses.push(synthesis);
    data.synthesisLinks.push(link);
    data.researchReports.push({ ...report, sourceIds: [source.id] });
    data.reportSections.push(section);

    const cleaned = removeSource(data, source.id);
    expect(cleaned.researchReports[0].sourceIds).toEqual([]);
    expect(cleaned.reportSections[0].synthesisLinkIds).toEqual([]);
    expect(cleaned.synthesisLinks).toEqual([]);
    expect(validateWorkspace(cleaned)).toEqual(cleaned);
  });

  it("detects report changes after snapshot and preserves source and attachment data in exports", () => {
    const data = defaultWorkspace();
    const source = createSource({ title: "조사, 보고서", url: "https://example.org/source" });
    const report = createReport();
    const attachment: ResearchReportAttachment = createEntity({
      reportId: report.id,
      fileName: "site.png",
      mediaType: "image/png",
      sizeBytes: 3,
      dataUrl: "data:image/png;base64,YWJj",
    });
    const section: ResearchReportSection = createEntity({
      reportId: report.id,
      title: "문제 정의",
      body: "Evidence > claim",
      order: 0,
      sourceIds: [source.id],
      requirementIds: [],
      synthesisLinkIds: [],
      attachmentIds: [attachment.id],
    });
    data.sources.push(source);
    data.researchReports.push({ ...report, sourceIds: [source.id] });
    data.reportSections.push(section);
    data.reportAttachments.push(attachment);

    expect(hasReportChanges(data, report.id)).toBe(true);
    const version = createReportVersion(data, report.id);
    data.reportVersions.push(version);
    expect(hasReportChanges(data, report.id)).toBe(false);
    data.sources[0] = { ...source, summary: "원본 출처 변경" };
    expect(hasReportChanges(data, report.id)).toBe(true);

    const bundle = createReportExportBundle(data, report.id);
    expect(reportToMarkdown(bundle)).toContain("[조사, 보고서](https://example.org/source)");
    expect(reportToCsv(bundle)).toContain('"Evidence > claim"');
    expect(reportToJson(bundle)).toContain("data:image/png;base64,YWJj");
    expect(reportToSvg(bundle)).toContain("Evidence &gt; claim");
    data.reportAttachments[0] = { ...attachment, dataUrl: "data:image/png;base64,ZGVm" };
    expect(hasReportChanges(data, report.id)).toBe(true);
  });

  it("migrates schema v4 and round-trips report attachments in backups", () => {
    const current = defaultWorkspace();
    const { finalProblemDefinitions: _definitions, problemAlternatives: _alternatives,
      problemComparisonCriteria: _problemCriteria, problemDefinitionRevisions: _revisions,
      designStrategies: _strategies, strategyCriteria: _strategyCriteria, strategyScores: _scores,
      briefRequirements: _requirements, researchSyntheses: _syntheses, synthesisLinks: _links,
      researchReports: _reports, reportSections: _sections, reportAttachments: _attachments,
      reportVersions: _versions, ...schemaFour } = current;
    const migrated = validateWorkspace({ ...schemaFour, schemaVersion: 4 });
    expect(migrated.schemaVersion).toBe(5);
    expect(migrated.researchReports).toEqual([]);

    const report = createReport();
    const attachment: ResearchReportAttachment = createEntity({
      reportId: report.id,
      fileName: "chart.png",
      mediaType: "image/png",
      sizeBytes: 3,
      dataUrl: "data:image/png;base64,YWJj",
    });
    const section = createEntity({
      reportId: report.id,
      title: "결과",
      body: "",
      order: 0,
      sourceIds: [],
      requirementIds: [],
      synthesisLinkIds: [],
      attachmentIds: [attachment.id],
    });
    const withAttachment = { ...current, researchReports: [report], reportSections: [section], reportAttachments: [attachment] };
    const backup = validateAndReadBackup({
      format: "research-workspace",
      schemaVersion: 5,
      exportedAt: new Date().toISOString(),
      data: withAttachment,
    });
    expect(backup.data.reportAttachments).toEqual([attachment]);
    expect(validateWorkspace(removeEvidence(backup.data, "not-present"))).toEqual(backup.data);
  });
});
