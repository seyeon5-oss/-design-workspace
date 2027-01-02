import {
  SCHEMA_VERSION,
  type BackupFile,
  type CauseDiagramType,
  type CauseNodeKind,
  type CauseRelation,
  type DataType,
  type DatasetOrigin,
  type Entity,
  type ProblemCandidate,
  type QualitativeCodeCategory,
  type QualitativeResponseType,
  type WorkspaceData,
} from "./types";

export function createId(): string {
  return crypto.randomUUID();
}

export function createEntity<T extends object>(values: T): T & Entity {
  const now = new Date().toISOString();
  return { ...values, id: createId(), createdAt: now, updatedAt: now };
}

export function defaultWorkspace(): WorkspaceData {
  return {
    schemaVersion: SCHEMA_VERSION,
    criteria: [
      createEntity({ name: "사회적 영향", weight: 0.3 }),
      createEntity({ name: "시급성", weight: 0.25 }),
      createEntity({ name: "공간 개입 가능성", weight: 0.25 }),
      createEntity({ name: "실현 가능성", weight: 0.2 }),
    ],
    candidates: [],
    questions: [],
    sources: [],
    evidence: [],
    claims: [],
    claimEvidenceLinks: [],
    quantitativeDatasets: [],
    qualitativeStudies: [],
    affinityGroups: [],
    affinityCards: [],
    causeDiagrams: [],
    causeNodes: [],
    causeEdges: [],
    insights: [],
    insightEvidenceLinks: [],
    spatialOpportunities: [],
    caseStudies: [],
    caseStudyAssets: [],
    caseComparisonCriteria: [],
    argumentMaps: [],
    argumentMapNodes: [],
    argumentMapReferences: [],
    argumentMapEdges: [],
    logicReviews: [],
    counterarguments: [],
    claimRevisions: [],
    finalProblemDefinitions: [],
    problemAlternatives: [],
    problemComparisonCriteria: [],
    problemDefinitionRevisions: [],
    designStrategies: [],
    strategyCriteria: [],
    strategyScores: [],
    briefRequirements: [],
    researchSyntheses: [],
    synthesisLinks: [],
    researchReports: [],
    reportSections: [],
    reportAttachments: [],
    reportVersions: [],
    spaceRooms: [],
    designConcepts: [],
    styleReferences: [],
  };
}

export function evaluateCandidate(
  candidate: ProblemCandidate,
  criteria: WorkspaceData["criteria"],
): { score: number | null; completion: number; completed: number; total: number } {
  const weighted = criteria.filter((criterion) => criterion.weight > 0);
  if (!weighted.length) return { score: null, completion: 0, completed: 0, total: 0 };
  const completed = weighted.filter((criterion) => {
    const score = candidate.scores[criterion.id];
    return typeof score === "number" && Number.isFinite(score);
  });
  const allComplete = completed.length === weighted.length;
  const totalWeight = weighted.reduce((sum, criterion) => sum + criterion.weight, 0);
  const score = allComplete
    ? weighted.reduce((sum, criterion) => sum + (candidate.scores[criterion.id] ?? 0) * criterion.weight, 0) /
      totalWeight
    : null;
  return {
    score,
    completion: Math.round((completed.length / weighted.length) * 100),
    completed: completed.length,
    total: weighted.length,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEntity(value: unknown): value is Record<string, unknown> & Entity {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function hasEntities(value: unknown): value is Entity[] {
  return Array.isArray(value) && value.every(isEntity);
}

function hasStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function hasUniqueStrings(value: unknown): value is string[] {
  return hasStrings(value) && new Set(value).size === value.length;
}

function validateCurrentWorkspace(value: unknown): WorkspaceData {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`지원하지 않는 데이터 스키마입니다. 현재 버전: ${SCHEMA_VERSION}`);
  }
  const collections = [
    "criteria",
    "candidates",
    "questions",
    "sources",
    "evidence",
    "claims",
    "claimEvidenceLinks",
    "quantitativeDatasets",
    "qualitativeStudies",
    "affinityGroups",
    "affinityCards",
    "causeDiagrams",
    "causeNodes",
    "causeEdges",
    "insights",
    "insightEvidenceLinks",
    "spatialOpportunities",
    "caseStudies",
    "caseStudyAssets",
    "caseComparisonCriteria",
    "argumentMaps",
    "argumentMapNodes",
    "argumentMapReferences",
    "argumentMapEdges",
    "logicReviews",
    "counterarguments",
    "claimRevisions",
    "finalProblemDefinitions",
    "problemAlternatives",
    "problemComparisonCriteria",
    "problemDefinitionRevisions",
    "designStrategies",
    "strategyCriteria",
    "strategyScores",
    "briefRequirements",
    "researchSyntheses",
    "synthesisLinks",
    "researchReports",
    "reportSections",
    "reportAttachments",
    "reportVersions",
    "spaceRooms",
    "designConcepts",
    "styleReferences",
  ];
  if (!collections.every((key) => hasEntities(value[key]))) {
    throw new Error("데이터 형식이 올바르지 않습니다. 필수 목록 또는 개체 ID를 확인해 주세요.");
  }

  const data = value as unknown as WorkspaceData;
  if (!data.criteria.length) {
    throw new Error("평가 기준은 최소 하나 이상 필요합니다.");
  }
  const all = collections.flatMap((key) => data[key as keyof WorkspaceData] as Entity[]);
  if (new Set(all.map((entity) => entity.id)).size !== all.length) {
    throw new Error("중복된 개체 ID가 있어 데이터를 복원할 수 없습니다.");
  }
  const sourceTypes = ["논문", "기사", "통계", "보고서", "인터뷰", "설문", "현장 조사", "공간 사례"];
  const statuses = ["unverified", "more-research", "in-progress", "organized"];
  const verificationStatuses = ["unchecked", "checked", "limitations"];
  const claimTypes = ["fact", "interpretation", "hypothesis", "design"];
  const relations = ["support", "refute", "reference", "condition", "limitation"];
  const dataTypes: DataType[] = ["number", "text", "date", "category"];
  const datasetOrigins: DatasetOrigin[] = ["original", "processed"];
  const codeCategories: QualitativeCodeCategory[] = ["behavior", "emotion", "need", "discomfort", "environment", "custom"];
  const responseTypes: QualitativeResponseType[] = ["standard", "representative", "contradiction", "exception"];
  const confidenceValues = ["documented", "interpretation", "hypothesis"];
  const diagramTypes: CauseDiagramType[] = ["problem-tree", "cause-effect", "stakeholder", "user-space"];
  const nodeKinds: CauseNodeKind[] = ["problem", "cause", "effect", "stakeholder", "user", "space", "environment", "need", "other"];
  const causeRelations: CauseRelation[] = ["causes", "contributes", "influences", "supports", "conflicts", "depends-on", "interacts-with"];
  const caseEffectStatuses = ["not-assessed", "reported", "partially-verified", "verified", "disputed"];
  const argumentNodeKinds = ["claim", "evidence", "insight", "spatial-opportunity", "counterargument", "other"];
  const argumentSourceKinds = ["claim", "evidence", "insight", "spatial-opportunity"];
  const argumentReferenceRelations = ["supports", "opposes", "qualifies", "contextualizes", "questions", "derives-from"];
  const argumentRelations = ["supports", "rebuts", "qualifies", "depends-on", "leads-to", "contradicts", "responds-to"];
  const logicReviewStages = ["case-study", "argument-map", "counterargument"];
  const logicReviewStatuses = ["not-reviewed", "in-review", "reviewed", "needs-revision"];
  const counterargumentStatuses = ["unreviewed", "in-review", "reviewed", "needs-verification"];
  const counterargumentImpacts = ["unknown", "low", "moderate", "high"];
  const revisionDispositions = ["maintained", "modified", "suspended", "withdrawn"];
  const finalProblemStatuses = ["draft", "under-review", "selected", "revisit"];
  const alternativeStatuses = ["proposed", "selected", "rejected"];
  const strategyStatuses = ["proposed", "selected", "rejected"];
  const requirementPriorities = ["must", "should", "could"];
  const requirementStatuses = ["draft", "accepted", "deferred"];
  const synthesisKinds = ["claim", "evidence", "insight", "spatial-opportunity", "problem-alternative", "design-strategy", "counterargument"];
  const synthesisRelations = ["supports", "contradicts", "qualifies", "derives-from", "addresses"];
  if (
    !data.criteria.every((criterion) => typeof criterion.name === "string" && Number.isFinite(criterion.weight) && criterion.weight >= 0) ||
    !data.candidates.every(
      (candidate) =>
        typeof candidate.title === "string" &&
        ["background", "causes", "affectedUsers", "existingSolutions", "limitations", "spatialPotential", "feasibility"].every(
          (key) => typeof candidate[key as keyof ProblemCandidate] === "string",
        ) &&
        isRecord(candidate.scores) &&
        Object.values(candidate.scores).every((score) => score === null || (typeof score === "number" && score >= 1 && score <= 5)) &&
        isRecord(candidate.rationales) &&
        Object.values(candidate.rationales).every((rationale) => typeof rationale === "string"),
    ) ||
    !data.questions.every(
      (question) =>
        typeof question.title === "string" &&
        hasStrings(question.topicIds) &&
        ["hypothesis", "verify", "requiredMaterials", "methods", "falsificationMaterials", "additionalResearch"].every(
          (key) => typeof question[key as keyof typeof question] === "string",
        ) &&
        statuses.includes(question.status),
    ) ||
    !data.sources.every(
      (source) =>
        typeof source.title === "string" &&
        sourceTypes.includes(source.type) &&
        verificationStatuses.includes(source.verification) &&
        hasStrings(source.questionIds) &&
        ["author", "publisher", "publishedAt", "url", "doi", "subject", "region", "studyPeriod", "sampleSize", "method", "summary", "limitations"].every(
          (key) => typeof source[key as keyof typeof source] === "string",
        ),
    ) ||
    !data.evidence.every(
      (evidence) =>
        typeof evidence.sourceId === "string" &&
        ["excerpt", "page", "value", "unit"].every((key) => typeof evidence[key as keyof typeof evidence] === "string") &&
        hasStrings(evidence.questionIds) &&
        (evidence.qualitativeResponseId === null || typeof evidence.qualitativeResponseId === "string"),
    ) ||
    !data.claims.every((claim) => typeof claim.text === "string" && claimTypes.includes(claim.type)) ||
    !data.claimEvidenceLinks.every(
      (link) =>
        typeof link.evidenceId === "string" &&
        typeof link.claimId === "string" &&
        relations.includes(link.relation) &&
        typeof link.rationale === "string",
    ) ||
    !data.quantitativeDatasets.every(
      (dataset) =>
        typeof dataset.name === "string" &&
        (dataset.sourceId === null || typeof dataset.sourceId === "string") &&
        datasetOrigins.includes(dataset.origin) &&
        typeof dataset.year === "string" &&
        typeof dataset.region === "string" &&
        (dataset.sampleSize === null || (typeof dataset.sampleSize === "number" && Number.isFinite(dataset.sampleSize) && dataset.sampleSize >= 0)) &&
        Array.isArray(dataset.variables) &&
        dataset.variables.every(
          (variable) =>
            isEntity(variable) &&
            typeof variable.name === "string" &&
            dataTypes.includes(variable.dataType) &&
            typeof variable.unit === "string",
        ) &&
        Array.isArray(dataset.rows) &&
        dataset.rows.every((row) => isEntity(row) && isRecord(row.values)),
    ) ||
    !data.quantitativeDatasets.every((dataset) => {
      const variableById = new Map(dataset.variables.map((variable) => [variable.id, variable]));
      return dataset.rows.every((row) =>
        Object.entries(row.values).every(([variableId, cell]) => {
          const variable = variableById.get(variableId);
          if (!variable || !(cell === null || typeof cell === "string" || (typeof cell === "number" && Number.isFinite(cell)))) return false;
          return variable.dataType !== "number" || cell === null || typeof cell === "number";
        }),
      );
    }) ||
    !data.qualitativeStudies.every(
      (study) =>
        typeof study.title === "string" &&
        (study.sourceId === null || typeof study.sourceId === "string") &&
        Array.isArray(study.participants) &&
        study.participants.every(
          (participant) => isEntity(participant) && typeof participant.anonymousId === "string" && typeof participant.userType === "string",
        ) &&
        Array.isArray(study.prompts) &&
        study.prompts.every((prompt) => isEntity(prompt) && typeof prompt.text === "string") &&
        Array.isArray(study.codes) &&
        study.codes.every(
          (code) =>
            isEntity(code) &&
            typeof code.name === "string" &&
            codeCategories.includes(code.category) &&
            typeof code.definition === "string" &&
            typeof code.criteria === "string" &&
            hasStrings(code.keywords),
        ) &&
        Array.isArray(study.responses) &&
        study.responses.every(
          (response) =>
            isEntity(response) &&
            typeof response.participantId === "string" &&
            typeof response.promptId === "string" &&
            typeof response.text === "string" &&
            responseTypes.includes(response.responseType),
        ) &&
        Array.isArray(study.annotations) &&
        study.annotations.every(
          (annotation) =>
            isEntity(annotation) &&
            typeof annotation.responseId === "string" &&
            typeof annotation.excerpt === "string" &&
            hasStrings(annotation.codeIds),
        ),
    )
    ||
    !data.affinityGroups.every(
      (group) =>
        typeof group.name === "string" &&
        (group.parentId === null || typeof group.parentId === "string") &&
        Number.isFinite(group.x) &&
        Number.isFinite(group.y) &&
        (group.representativeEvidenceId === null || typeof group.representativeEvidenceId === "string") &&
        typeof group.insight === "string",
    ) ||
    !data.affinityCards.every(
      (card) =>
        typeof card.evidenceId === "string" &&
        (card.groupId === null || typeof card.groupId === "string") &&
        Number.isFinite(card.x) &&
        Number.isFinite(card.y) &&
        ["normal", "contradiction", "exception"].includes(card.classification),
    ) ||
    !data.causeDiagrams.every(
      (diagram) => typeof diagram.title === "string" && diagramTypes.includes(diagram.type),
    ) ||
    !data.causeNodes.every(
      (node) =>
        typeof node.diagramId === "string" &&
        nodeKinds.includes(node.kind) &&
        typeof node.title === "string" &&
        typeof node.description === "string" &&
        typeof node.rationale === "string" &&
        confidenceValues.includes(node.confidence) &&
        hasStrings(node.evidenceIds) &&
        Number.isFinite(node.x) &&
        Number.isFinite(node.y),
    ) ||
    !data.causeEdges.every(
      (edge) =>
        typeof edge.diagramId === "string" &&
        typeof edge.sourceNodeId === "string" &&
        typeof edge.targetNodeId === "string" &&
        causeRelations.includes(edge.relation) &&
        typeof edge.rationale === "string" &&
        confidenceValues.includes(edge.confidence) &&
        hasStrings(edge.evidenceIds),
    ) ||
    !data.insights.every(
      (insight) =>
        ["title", "observation", "users", "context", "repeatedPattern", "interpretation", "solutionLimits", "spatialImplication", "validationNeeded"]
          .every((key) => typeof insight[key as keyof typeof insight] === "string") &&
        hasStrings(insight.affinityGroupIds) &&
        hasStrings(insight.causeNodeIds) &&
        hasStrings(insight.quantitativeDatasetIds) &&
        hasStrings(insight.qualitativeStudyIds),
    ) ||
    !data.insightEvidenceLinks.every(
      (link) =>
        typeof link.insightId === "string" &&
        typeof link.evidenceId === "string" &&
        ["support", "contradiction", "exception"].includes(link.relation),
    ) ||
    !data.spatialOpportunities.every(
      (opportunity) =>
        typeof opportunity.insightId === "string" &&
        ["problemSpace", "affectedBehavior", "unmetNeed", "changeableConditions", "nonSpatialNeeds", "potentialPrograms", "expectedEffects", "validationMethod", "limitations"]
          .every((key) => typeof opportunity[key as keyof typeof opportunity] === "string"),
    )
    ||
    !data.caseStudies.every(
      (item) =>
        ["title", "location", "country", "year", "designer", "projectType", "description", "context", "users", "problem", "intervention",
          "siteConditions", "spatialProgram", "spatialOrganization", "accessAndCirculation", "environmentalDesign", "spatialAnalysis",
          "policyContext", "operationModel", "fundingModel", "managementMaintenance", "nonSpatialConstraints", "nonSpatialAnalysis",
          "reportedEffects", "verifiedEffects", "verificationMethod", "visualSimilarityRationale",
          "problemSolutionSimilarityRationale"].every((key) => typeof item[key as keyof typeof item] === "string") &&
        caseEffectStatuses.includes(item.effectVerification) &&
        (item.visualSimilarity === null || (Number.isFinite(item.visualSimilarity) && item.visualSimilarity >= 1 && item.visualSimilarity <= 5)) &&
        (item.problemSolutionSimilarity === null || (Number.isFinite(item.problemSolutionSimilarity) && item.problemSolutionSimilarity >= 1 && item.problemSolutionSimilarity <= 5)) &&
        hasStrings(item.sourceIds) &&
        hasStrings(item.evidenceIds) &&
        isRecord(item.comparisonScores) &&
        Object.values(item.comparisonScores).every((score) => score === null || typeof score === "string" || (typeof score === "number" && Number.isFinite(score))),
    ) ||
    !data.caseStudyAssets.every(
      (asset) =>
        typeof asset.caseStudyId === "string" &&
        typeof asset.fileName === "string" &&
        typeof asset.mediaType === "string" &&
        asset.mediaType.startsWith("image/") &&
        Number.isSafeInteger(asset.sizeBytes) &&
        asset.sizeBytes >= 0 &&
        typeof asset.dataUrl === "string" &&
        asset.dataUrl.startsWith(`data:${asset.mediaType};base64,`) &&
        ["image", "drawing"].includes(asset.kind),
    ) ||
    !data.caseComparisonCriteria.every(
      (criterion) =>
        typeof criterion.name === "string" &&
        ["numeric", "qualitative"].includes(criterion.kind) &&
        Number.isFinite(criterion.weight) &&
        criterion.weight >= 0,
    ) ||
    !data.argumentMaps.every((map) => typeof map.title === "string") ||
    !data.argumentMapNodes.every(
      (node) =>
        typeof node.mapId === "string" &&
        argumentNodeKinds.includes(node.kind) &&
        typeof node.text === "string" &&
        Number.isFinite(node.x) &&
        Number.isFinite(node.y),
    ) ||
    !data.argumentMapReferences.every(
      (reference) =>
        typeof reference.mapId === "string" &&
        typeof reference.nodeId === "string" &&
        argumentSourceKinds.includes(reference.sourceKind) &&
        typeof reference.sourceId === "string" &&
        argumentReferenceRelations.includes(reference.relation),
    ) ||
    !data.argumentMapEdges.every(
      (edge) =>
        typeof edge.mapId === "string" &&
        typeof edge.sourceNodeId === "string" &&
        typeof edge.targetNodeId === "string" &&
        argumentRelations.includes(edge.relation) &&
        typeof edge.rationale === "string",
    ) ||
    !data.logicReviews.every(
      (review) =>
        logicReviewStages.includes(review.stage) &&
        (review.targetId === null || typeof review.targetId === "string") &&
        logicReviewStatuses.includes(review.status) &&
        typeof review.reviewNotes === "string" &&
        isRecord(review.userChecks) &&
        ["evidenceReviewed", "sourceReviewed", "causalityReviewed", "referencesResolved", "spatialRelevanceReviewed", "counterargumentsReviewed"]
          .every((key) => typeof review.userChecks[key as keyof typeof review.userChecks] === "boolean"),
    ) ||
    !data.counterarguments.every(
      (item) =>
        (item.claimId === null || typeof item.claimId === "string") &&
        ["targetClaim", "designProposal", "stakeholderPerspective", "alternativeCause", "nonSpatialSolution", "applicableConditions", "verificationNeeds"]
          .every((key) => typeof item[key as keyof typeof item] === "string") &&
        hasStrings(item.opposingEvidenceIds) &&
        hasStrings(item.caseStudyIds) &&
        counterargumentStatuses.includes(item.reviewStatus) &&
        counterargumentImpacts.includes(item.impact),
    ) ||
    !data.claimRevisions.every(
      (revision) =>
        typeof revision.counterargumentId === "string" &&
        typeof revision.claimText === "string" &&
        revisionDispositions.includes(revision.disposition) &&
        typeof revision.rationale === "string",
    ) ||
    !data.finalProblemDefinitions.every(
      (item) =>
        typeof item.title === "string" &&
        typeof item.statement === "string" &&
        typeof item.scope === "string" &&
        finalProblemStatuses.includes(item.status) &&
        (item.selectedAlternativeId === null || typeof item.selectedAlternativeId === "string"),
    ) ||
    !data.problemAlternatives.every(
      (item) =>
        typeof item.definitionId === "string" &&
        typeof item.title === "string" &&
        typeof item.statement === "string" &&
        typeof item.rationale === "string" &&
        alternativeStatuses.includes(item.status) &&
        hasUniqueStrings(item.candidateIds) &&
        hasUniqueStrings(item.evidenceIds) &&
        hasUniqueStrings(item.counterargumentIds) &&
        isRecord(item.comparisonScores) &&
        Object.values(item.comparisonScores).every((score) =>
          score === null || (typeof score === "number" && Number.isFinite(score) && score >= 1 && score <= 5),
        ),
    ) ||
    !data.problemComparisonCriteria.every(
      (item) => typeof item.name === "string" && Number.isFinite(item.weight) && item.weight >= 0,
    ) ||
    !data.problemDefinitionRevisions.every(
      (item) =>
        typeof item.definitionId === "string" &&
        Number.isSafeInteger(item.version) &&
        item.version > 0 &&
        typeof item.reason === "string" &&
        typeof item.snapshot === "string",
    ) ||
    !data.designStrategies.every(
      (item) =>
        typeof item.title === "string" &&
        typeof item.statement === "string" &&
        strategyStatuses.includes(item.status) &&
        (item.problemAlternativeId === null || typeof item.problemAlternativeId === "string") &&
        hasUniqueStrings(item.evidenceIds) &&
        hasUniqueStrings(item.counterargumentIds),
    ) ||
    !data.strategyCriteria.every(
      (item) =>
        typeof item.name === "string" &&
        Number.isFinite(item.weight) &&
        item.weight >= 0 &&
        typeof item.requiredEvidence === "boolean",
    ) ||
    !data.strategyScores.every(
      (item) =>
        typeof item.strategyId === "string" &&
        typeof item.criterionId === "string" &&
        (item.score === null || (typeof item.score === "number" && Number.isFinite(item.score) && item.score >= 1 && item.score <= 5)) &&
        typeof item.rationale === "string" &&
        hasUniqueStrings(item.evidenceIds),
    ) ||
    !data.briefRequirements.every(
      (item) =>
        typeof item.code === "string" &&
        typeof item.title === "string" &&
        typeof item.description === "string" &&
        requirementPriorities.includes(item.priority) &&
        requirementStatuses.includes(item.status) &&
        hasUniqueStrings(item.strategyIds) &&
        hasUniqueStrings(item.insightIds) &&
        hasUniqueStrings(item.evidenceIds) &&
        hasUniqueStrings(item.questionIds) &&
        hasUniqueStrings(item.counterargumentIds),
    ) ||
    !data.researchSyntheses.every((item) => typeof item.title === "string") ||
    !data.synthesisLinks.every(
      (item) =>
        typeof item.synthesisId === "string" &&
        synthesisKinds.includes(item.sourceKind) &&
        typeof item.sourceId === "string" &&
        synthesisRelations.includes(item.relation) &&
        hasUniqueStrings(item.questionIds) &&
        hasUniqueStrings(item.requirementIds) &&
        typeof item.rationale === "string",
    ) ||
    !data.researchReports.every(
      (item) =>
        typeof item.title === "string" &&
        (item.synthesisId === null || typeof item.synthesisId === "string") &&
        hasUniqueStrings(item.sourceIds),
    ) ||
    !data.reportSections.every(
      (item) =>
        typeof item.reportId === "string" &&
        typeof item.title === "string" &&
        typeof item.body === "string" &&
        Number.isSafeInteger(item.order) &&
        item.order >= 0 &&
        hasUniqueStrings(item.sourceIds) &&
        hasUniqueStrings(item.requirementIds) &&
        hasUniqueStrings(item.synthesisLinkIds) &&
        hasUniqueStrings(item.attachmentIds),
    ) ||
    !data.reportAttachments.every(
      (item) =>
        typeof item.reportId === "string" &&
        typeof item.fileName === "string" &&
        typeof item.mediaType === "string" &&
        Number.isSafeInteger(item.sizeBytes) &&
        item.sizeBytes >= 0 &&
        typeof item.dataUrl === "string" &&
        item.dataUrl.startsWith(`data:${item.mediaType};base64,`),
    ) ||
    !data.reportVersions.every(
      (item) =>
        typeof item.reportId === "string" &&
        Number.isSafeInteger(item.version) &&
        item.version > 0 &&
        typeof item.snapshot === "string",
    )
  ) {
    throw new Error("일부 필드의 데이터 형식이 올바르지 않습니다.");
  }

  const criterionIds = new Set(data.criteria.map((criterion) => criterion.id));
  const candidateIds = new Set(data.candidates.map((candidate) => candidate.id));
  const questionIds = new Set(data.questions.map((question) => question.id));
  const sourceIds = new Set(data.sources.map((source) => source.id));
  const evidenceIds = new Set(data.evidence.map((evidence) => evidence.id));
  const affinityGroupIds = new Set(data.affinityGroups.map((group) => group.id));
  const diagramIds = new Set(data.causeDiagrams.map((diagram) => diagram.id));
  const causeNodeIds = new Set(data.causeNodes.map((node) => node.id));
  const insightIds = new Set(data.insights.map((insight) => insight.id));
  const quantitativeDatasetIds = new Set(data.quantitativeDatasets.map((dataset) => dataset.id));
  const qualitativeStudyIds = new Set(data.qualitativeStudies.map((study) => study.id));
  const caseStudyIds = new Set(data.caseStudies.map((item) => item.id));
  const comparisonCriterionIds = new Set(data.caseComparisonCriteria.map((item) => item.id));
  const argumentMapIds = new Set(data.argumentMaps.map((item) => item.id));
  const argumentMapNodeIds = new Set(data.argumentMapNodes.map((item) => item.id));
  const counterargumentIds = new Set(data.counterarguments.map((item) => item.id));
  const finalProblemIds = new Set(data.finalProblemDefinitions.map((item) => item.id));
  const problemAlternativeIds = new Set(data.problemAlternatives.map((item) => item.id));
  const problemCriterionIds = new Set(data.problemComparisonCriteria.map((item) => item.id));
  const designStrategyIds = new Set(data.designStrategies.map((item) => item.id));
  const strategyCriterionIds = new Set(data.strategyCriteria.map((item) => item.id));
  const requirementIds = new Set(data.briefRequirements.map((item) => item.id));
  const synthesisIds = new Set(data.researchSyntheses.map((item) => item.id));
  const synthesisLinkIds = new Set(data.synthesisLinks.map((item) => item.id));
  const reportIds = new Set(data.researchReports.map((item) => item.id));
  const reportAttachmentIds = new Set(data.reportAttachments.map((item) => item.id));
  const qualitativeResponses = new Map(
    data.qualitativeStudies.flatMap((study) => study.responses.map((response) => [response.id, study] as const)),
  );
  const claimEvidencePairs = data.claimEvidenceLinks.map((link) => `${link.evidenceId}:${link.claimId}`);
  const nestedEntities = [
    ...data.quantitativeDatasets.flatMap((dataset) => [...dataset.variables, ...dataset.rows]),
    ...data.qualitativeStudies.flatMap((study) => [
      ...study.participants,
      ...study.prompts,
      ...study.codes,
      ...study.responses,
      ...study.annotations,
    ]),
  ];
  const affinityGroupsById = new Map(data.affinityGroups.map((group) => [group.id, group]));
  const hasAffinityHierarchyCycle = data.affinityGroups.some((group) => {
    const visited = new Set<string>();
    let current: typeof group | undefined = group;
    while (current) {
      if (visited.has(current.id)) return true;
      visited.add(current.id);
      current = current.parentId ? affinityGroupsById.get(current.parentId) : undefined;
    }
    return false;
  });
  if (
    new Set([...all, ...nestedEntities].map((entity) => entity.id)).size !== all.length + nestedEntities.length ||
    data.candidates.some((candidate) => Object.keys(candidate.scores).some((id) => !criterionIds.has(id))) ||
    data.candidates.some((candidate) => Object.keys(candidate.rationales).some((id) => !criterionIds.has(id))) ||
    data.questions.some((question) => question.topicIds.some((id) => !candidateIds.has(id))) ||
    data.sources.some((source) => source.questionIds.some((id) => !questionIds.has(id))) ||
    data.quantitativeDatasets.some((dataset) => dataset.sourceId !== null && !sourceIds.has(dataset.sourceId)) ||
    data.qualitativeStudies.some(
      (study) =>
        (study.sourceId !== null && !sourceIds.has(study.sourceId)) ||
        new Set(study.participants.map((participant) => participant.anonymousId)).size !== study.participants.length ||
        study.responses.some(
          (response) =>
            !study.participants.some((participant) => participant.id === response.participantId) ||
            !study.prompts.some((prompt) => prompt.id === response.promptId),
        ) ||
        study.annotations.some(
          (annotation) =>
            !study.responses.some((response) => response.id === annotation.responseId) ||
            annotation.codeIds.some((id) => !study.codes.some((code) => code.id === id)) ||
            new Set(annotation.codeIds).size !== annotation.codeIds.length,
        ),
    ) ||
    data.evidence.some(
      (evidence) =>
        !data.sources.some((source) => source.id === evidence.sourceId) ||
        evidence.questionIds.some((id) => !questionIds.has(id)) ||
        (evidence.qualitativeResponseId !== null &&
          (qualitativeResponses.get(evidence.qualitativeResponseId)?.sourceId !== evidence.sourceId ||
            !qualitativeResponses.has(evidence.qualitativeResponseId))),
    ) ||
    data.quantitativeDatasets.some((dataset) => {
      const variableIds = new Set(dataset.variables.map((variable) => variable.id));
      return new Set(dataset.variables.map((variable) => variable.id)).size !== dataset.variables.length ||
        dataset.rows.some((row) => Object.keys(row.values).some((id) => !variableIds.has(id)));
    }) ||
    data.qualitativeStudies.some(
      (study) =>
        new Set(study.codes.map((code) => code.id)).size !== study.codes.length ||
        new Set(study.prompts.map((prompt) => prompt.id)).size !== study.prompts.length ||
        new Set(study.responses.map((response) => response.id)).size !== study.responses.length ||
        new Set(study.annotations.map((annotation) => annotation.id)).size !== study.annotations.length,
    ) ||
    data.affinityGroups.some(
      (group) =>
        (group.parentId !== null && (!affinityGroupIds.has(group.parentId) || group.parentId === group.id)) ||
        (group.representativeEvidenceId !== null && !evidenceIds.has(group.representativeEvidenceId)),
    ) ||
    hasAffinityHierarchyCycle ||
    new Set(data.affinityCards.map((card) => card.evidenceId)).size !== data.affinityCards.length ||
    data.affinityCards.some(
      (card) =>
        !evidenceIds.has(card.evidenceId) ||
        (card.groupId !== null && !affinityGroupIds.has(card.groupId)),
    ) ||
    data.causeNodes.some(
      (node) => !diagramIds.has(node.diagramId) || node.evidenceIds.some((id) => !evidenceIds.has(id)),
    ) ||
    data.causeEdges.some(
      (edge) =>
        !diagramIds.has(edge.diagramId) ||
        !causeNodeIds.has(edge.sourceNodeId) ||
        !causeNodeIds.has(edge.targetNodeId) ||
        edge.sourceNodeId === edge.targetNodeId ||
        data.causeNodes.some(
          (node) => (node.id === edge.sourceNodeId || node.id === edge.targetNodeId) && node.diagramId !== edge.diagramId,
        ) ||
        edge.evidenceIds.some((id) => !evidenceIds.has(id)),
    ) ||
    data.insights.some(
      (insight) =>
        insight.affinityGroupIds.some((id) => !affinityGroupIds.has(id)) ||
        insight.causeNodeIds.some((id) => !causeNodeIds.has(id)) ||
        insight.quantitativeDatasetIds.some((id) => !quantitativeDatasetIds.has(id)) ||
        insight.qualitativeStudyIds.some((id) => !qualitativeStudyIds.has(id)) ||
        [insight.affinityGroupIds, insight.causeNodeIds, insight.quantitativeDatasetIds, insight.qualitativeStudyIds]
          .some((ids) => new Set(ids).size !== ids.length),
    ) ||
    data.insightEvidenceLinks.some(
      (link) => !insightIds.has(link.insightId) || !evidenceIds.has(link.evidenceId),
    ) ||
    new Set(data.insightEvidenceLinks.map((link) => `${link.insightId}:${link.evidenceId}`)).size !== data.insightEvidenceLinks.length ||
    new Set(data.spatialOpportunities.map((opportunity) => opportunity.insightId)).size !== data.spatialOpportunities.length ||
    data.spatialOpportunities.some((opportunity) => !insightIds.has(opportunity.insightId)) ||
    data.caseStudies.some(
      (item) =>
        item.sourceIds.some((id) => !sourceIds.has(id)) ||
        item.evidenceIds.some((id) => !evidenceIds.has(id)) ||
        Object.keys(item.comparisonScores).some((id) => !comparisonCriterionIds.has(id)),
    ) ||
    data.caseStudyAssets.some((asset) => !caseStudyIds.has(asset.caseStudyId)) ||
    data.caseStudies.some((item) => new Set(item.sourceIds).size !== item.sourceIds.length) ||
    data.caseStudies.some((item) =>
      Object.entries(item.comparisonScores).some(([id, score]) => {
        const criterion = data.caseComparisonCriteria.find((entry) => entry.id === id);
        return !criterion || (score !== null && (criterion.kind === "numeric"
          ? typeof score !== "number" || score < 1 || score > 5
          : typeof score !== "string"));
      }),
    ) ||
    data.argumentMapNodes.some((node) => !argumentMapIds.has(node.mapId)) ||
    data.argumentMapReferences.some(
      (reference) =>
        !argumentMapIds.has(reference.mapId) ||
        !argumentMapNodeIds.has(reference.nodeId) ||
        data.argumentMapNodes.some((node) => node.id === reference.nodeId && node.mapId !== reference.mapId) ||
        (reference.sourceKind === "evidence" && !evidenceIds.has(reference.sourceId)) ||
        (reference.sourceKind === "claim" && !data.claims.some((claim) => claim.id === reference.sourceId)) ||
        (reference.sourceKind === "insight" && !insightIds.has(reference.sourceId)) ||
        (reference.sourceKind === "spatial-opportunity" && !data.spatialOpportunities.some((item) => item.id === reference.sourceId)),
    ) ||
    new Set(data.argumentMapReferences.map((item) => `${item.mapId}:${item.nodeId}:${item.sourceKind}:${item.sourceId}:${item.relation}`)).size !== data.argumentMapReferences.length ||
    data.argumentMapEdges.some(
      (edge) =>
        !argumentMapIds.has(edge.mapId) ||
        !argumentMapNodeIds.has(edge.sourceNodeId) ||
        !argumentMapNodeIds.has(edge.targetNodeId) ||
        edge.sourceNodeId === edge.targetNodeId ||
        data.argumentMapNodes.some((node) => (node.id === edge.sourceNodeId || node.id === edge.targetNodeId) && node.mapId !== edge.mapId),
    ) ||
    new Set(data.argumentMapEdges.map((item) => `${item.mapId}:${item.sourceNodeId}:${item.targetNodeId}:${item.relation}`)).size !== data.argumentMapEdges.length ||
    data.logicReviews.some(
      (review) =>
        (review.stage === "case-study" && review.targetId !== null && !caseStudyIds.has(review.targetId)) ||
        (review.stage === "argument-map" && review.targetId !== null && !argumentMapIds.has(review.targetId)) ||
        (review.stage === "counterargument" && review.targetId !== null && !counterargumentIds.has(review.targetId)),
    ) ||
    new Set(data.logicReviews.filter((item) => item.targetId !== null).map((item) => `${item.stage}:${item.targetId}`)).size !==
      data.logicReviews.filter((item) => item.targetId !== null).length ||
    data.counterarguments.some(
      (item) =>
        (item.claimId !== null && !data.claims.some((claim) => claim.id === item.claimId)) ||
        item.opposingEvidenceIds.some((id) => !evidenceIds.has(id)) ||
        item.caseStudyIds.some((id) => !caseStudyIds.has(id)) ||
        new Set(item.opposingEvidenceIds).size !== item.opposingEvidenceIds.length ||
        new Set(item.caseStudyIds).size !== item.caseStudyIds.length,
    ) ||
    data.claimRevisions.some((revision) => !counterargumentIds.has(revision.counterargumentId)) ||
    new Set(data.caseComparisonCriteria.map((criterion) => criterion.name.trim().toLocaleLowerCase())).size !== data.caseComparisonCriteria.length ||
    data.claimEvidenceLinks.some(
      (link) => !data.evidence.some((evidence) => evidence.id === link.evidenceId) || !data.claims.some((claim) => claim.id === link.claimId),
    ) ||
    new Set(claimEvidencePairs).size !== claimEvidencePairs.length ||
    data.finalProblemDefinitions.some((item) =>
      (item.selectedAlternativeId !== null &&
        (!problemAlternativeIds.has(item.selectedAlternativeId) ||
          !data.problemAlternatives.some((alternative) => alternative.id === item.selectedAlternativeId && alternative.definitionId === item.id))) ||
      data.problemAlternatives.filter((alternative) => alternative.definitionId === item.id && alternative.status === "selected").length > 1 ||
      (item.selectedAlternativeId !== null &&
        !data.problemAlternatives.some((alternative) => alternative.id === item.selectedAlternativeId && alternative.status === "selected")),
    ) ||
    data.problemAlternatives.some(
      (item) =>
        !finalProblemIds.has(item.definitionId) ||
        item.candidateIds.some((id) => !candidateIds.has(id)) ||
        item.evidenceIds.some((id) => !evidenceIds.has(id)) ||
        item.counterargumentIds.some((id) => !counterargumentIds.has(id)) ||
        Object.keys(item.comparisonScores).some((id) => !problemCriterionIds.has(id)) ||
        Object.values(item.comparisonScores).some((score) => score !== null && (score < 1 || score > 5)),
    ) ||
    new Set(data.problemComparisonCriteria.map((item) => item.name.trim().toLocaleLowerCase())).size !== data.problemComparisonCriteria.length ||
    data.problemDefinitionRevisions.some((item) => !finalProblemIds.has(item.definitionId)) ||
    new Set(data.problemDefinitionRevisions.map((item) => `${item.definitionId}:${item.version}`)).size !== data.problemDefinitionRevisions.length ||
    data.designStrategies.some(
      (item) =>
        (item.problemAlternativeId !== null && !problemAlternativeIds.has(item.problemAlternativeId)) ||
        item.evidenceIds.some((id) => !evidenceIds.has(id)) ||
        item.counterargumentIds.some((id) => !counterargumentIds.has(id)),
    ) ||
    new Set(data.strategyCriteria.map((item) => item.name.trim().toLocaleLowerCase())).size !== data.strategyCriteria.length ||
    data.strategyScores.some(
      (item) =>
        !designStrategyIds.has(item.strategyId) ||
        !strategyCriterionIds.has(item.criterionId) ||
        item.evidenceIds.some((id) => !evidenceIds.has(id)),
    ) ||
    new Set(data.strategyScores.map((item) => `${item.strategyId}:${item.criterionId}`)).size !== data.strategyScores.length ||
    new Set(data.briefRequirements.map((item) => item.code.trim().toLocaleLowerCase())).size !== data.briefRequirements.length ||
    data.briefRequirements.some(
      (item) =>
        !item.code.trim() ||
        item.strategyIds.some((id) => !designStrategyIds.has(id)) ||
        item.insightIds.some((id) => !insightIds.has(id)) ||
        item.evidenceIds.some((id) => !evidenceIds.has(id)) ||
        item.questionIds.some((id) => !questionIds.has(id)) ||
        item.counterargumentIds.some((id) => !counterargumentIds.has(id)),
    ) ||
    data.synthesisLinks.some(
      (item) =>
        !synthesisIds.has(item.synthesisId) ||
        item.questionIds.some((id) => !questionIds.has(id)) ||
        item.requirementIds.some((id) => !requirementIds.has(id)) ||
        (item.sourceKind === "claim" && !data.claims.some((source) => source.id === item.sourceId)) ||
        (item.sourceKind === "evidence" && !evidenceIds.has(item.sourceId)) ||
        (item.sourceKind === "insight" && !insightIds.has(item.sourceId)) ||
        (item.sourceKind === "spatial-opportunity" && !data.spatialOpportunities.some((source) => source.id === item.sourceId)) ||
        (item.sourceKind === "problem-alternative" && !problemAlternativeIds.has(item.sourceId)) ||
        (item.sourceKind === "design-strategy" && !designStrategyIds.has(item.sourceId)) ||
        (item.sourceKind === "counterargument" && !counterargumentIds.has(item.sourceId)),
    ) ||
    data.researchReports.some(
      (item) =>
        (item.synthesisId !== null && !synthesisIds.has(item.synthesisId)) ||
        item.sourceIds.some((id) => !sourceIds.has(id)),
    ) ||
    data.reportSections.some(
      (item) =>
        !reportIds.has(item.reportId) ||
        item.sourceIds.some((id) => !sourceIds.has(id)) ||
        item.requirementIds.some((id) => !requirementIds.has(id)) ||
        item.synthesisLinkIds.some((id) => !synthesisLinkIds.has(id)) ||
        item.attachmentIds.some((id) => !reportAttachmentIds.has(id)) ||
        data.reportAttachments.some((attachment) => item.attachmentIds.includes(attachment.id) && attachment.reportId !== item.reportId),
    ) ||
    new Set(data.reportSections.map((item) => `${item.reportId}:${item.order}`)).size !== data.reportSections.length ||
    data.reportAttachments.some((item) => !reportIds.has(item.reportId)) ||
    data.reportVersions.some((item) => !reportIds.has(item.reportId)) ||
    new Set(data.reportVersions.map((item) => `${item.reportId}:${item.version}`)).size !== data.reportVersions.length
  ) {
    throw new Error("연결된 자료를 찾을 수 없어 참조 무결성 검증에 실패했습니다.");
  }
  return data;
}

export function migrateWorkspace(value: unknown): WorkspaceData {
  if (!isRecord(value)) throw new Error("데이터 형식이 올바르지 않습니다.");
  if (value.schemaVersion === 1) {
    if (!Array.isArray(value.evidence)) {
      throw new Error("데이터 형식이 올바르지 않습니다. 근거 목록을 확인해 주세요.");
    }
    value = {
      ...value,
      evidence: value.evidence.map((evidence) =>
        isRecord(evidence) ? { ...evidence, qualitativeResponseId: null } : evidence,
      ),
      quantitativeDatasets: [],
      qualitativeStudies: [],
    };
  }
  if (!isRecord(value) || ![1, 2, 3, 4, SCHEMA_VERSION].includes(value.schemaVersion as number)) {
    throw new Error(`지원하지 않는 데이터 스키마입니다. 현재 버전: ${SCHEMA_VERSION}`);
  }
  const analysisCollections = [
    "affinityGroups",
    "affinityCards",
    "causeDiagrams",
    "causeNodes",
    "causeEdges",
    "insights",
    "insightEvidenceLinks",
    "spatialOpportunities",
    "caseStudies",
    "caseStudyAssets",
    "caseComparisonCriteria",
    "argumentMaps",
    "argumentMapNodes",
    "argumentMapReferences",
    "argumentMapEdges",
    "logicReviews",
    "counterarguments",
    "claimRevisions",
    "finalProblemDefinitions",
    "problemAlternatives",
    "problemComparisonCriteria",
    "problemDefinitionRevisions",
    "designStrategies",
    "strategyCriteria",
    "strategyScores",
    "briefRequirements",
    "researchSyntheses",
    "synthesisLinks",
    "researchReports",
    "reportSections",
    "reportAttachments",
    "reportVersions",
    "spaceRooms",
    "designConcepts",
    "styleReferences",
  ];
  const migrated = {
    ...value,
    schemaVersion: SCHEMA_VERSION,
    ...Object.fromEntries(analysisCollections.map((key) => [key, value[key] === undefined ? [] : value[key]])),
  };
  return validateCurrentWorkspace(migrated);
}

export function validateWorkspace(value: unknown): WorkspaceData {
  return migrateWorkspace(value);
}

export function validateBackup(value: unknown): BackupFile {
  if (
    !isRecord(value) ||
    value.format !== "research-workspace" ||
    ![1, 2, 3, 4, SCHEMA_VERSION].includes(value.schemaVersion as number) ||
    typeof value.exportedAt !== "string" ||
    !isRecord(value.data) ||
    value.data.schemaVersion !== value.schemaVersion
  ) {
    throw new Error(`백업 파일 형식 또는 스키마 버전이 올바르지 않습니다. 지원 버전: ${SCHEMA_VERSION}`);
  }
  return value as unknown as BackupFile;
}

export function validateAndReadBackup(value: unknown): BackupFile {
  const backup = validateBackup(value);
  return { ...backup, schemaVersion: SCHEMA_VERSION, data: migrateWorkspace(backup.data) };
}

export function removeQualitativeStudy(data: WorkspaceData, studyId: string): WorkspaceData {
  const study = data.qualitativeStudies.find((item) => item.id === studyId);
  if (!study) return data;
  const responseIds = new Set(study.responses.map((response) => response.id));
  const now = new Date().toISOString();
  return {
    ...data,
    qualitativeStudies: data.qualitativeStudies.filter((item) => item.id !== studyId),
    evidence: data.evidence.map((evidence) =>
      evidence.qualitativeResponseId && responseIds.has(evidence.qualitativeResponseId)
        ? { ...evidence, qualitativeResponseId: null, updatedAt: now }
        : evidence,
    ),
  };
}

export function removeSource(data: WorkspaceData, sourceId: string): WorkspaceData {
  const removedEvidenceIds = new Set(data.evidence.filter((evidence) => evidence.sourceId === sourceId).map((item) => item.id));
  const now = new Date().toISOString();
  return {
    ...data,
    sources: data.sources.filter((source) => source.id !== sourceId),
    evidence: data.evidence.filter((evidence) => evidence.sourceId !== sourceId),
    claimEvidenceLinks: data.claimEvidenceLinks.filter((link) => !removedEvidenceIds.has(link.evidenceId)),
    quantitativeDatasets: data.quantitativeDatasets.map((dataset) =>
      dataset.sourceId === sourceId ? { ...dataset, sourceId: null, updatedAt: now } : dataset,
    ),
    qualitativeStudies: data.qualitativeStudies.map((study) =>
      study.sourceId === sourceId ? { ...study, sourceId: null, updatedAt: now } : study,
    ),
    affinityCards: data.affinityCards.filter((card) => !removedEvidenceIds.has(card.evidenceId)),
    argumentMapReferences: data.argumentMapReferences.filter(
      (reference) => reference.sourceKind !== "evidence" || !removedEvidenceIds.has(reference.sourceId),
    ),
    counterarguments: data.counterarguments.map((item) => {
      const opposingEvidenceIds = item.opposingEvidenceIds.filter((id) => !removedEvidenceIds.has(id));
      return opposingEvidenceIds.length === item.opposingEvidenceIds.length ? item : { ...item, opposingEvidenceIds, updatedAt: now };
    }),
    problemAlternatives: data.problemAlternatives.map((item) => {
      const evidenceIds = item.evidenceIds.filter((id) => !removedEvidenceIds.has(id));
      return evidenceIds.length === item.evidenceIds.length ? item : { ...item, evidenceIds, updatedAt: now };
    }),
    designStrategies: data.designStrategies.map((item) => {
      const evidenceIds = item.evidenceIds.filter((id) => !removedEvidenceIds.has(id));
      return evidenceIds.length === item.evidenceIds.length ? item : { ...item, evidenceIds, updatedAt: now };
    }),
    strategyScores: data.strategyScores.map((item) => {
      const evidenceIds = item.evidenceIds.filter((id) => !removedEvidenceIds.has(id));
      return evidenceIds.length === item.evidenceIds.length ? item : { ...item, evidenceIds, updatedAt: now };
    }),
    briefRequirements: data.briefRequirements.map((item) => {
      const evidenceIds = item.evidenceIds.filter((id) => !removedEvidenceIds.has(id));
      return evidenceIds.length === item.evidenceIds.length ? item : { ...item, evidenceIds, updatedAt: now };
    }),
    synthesisLinks: data.synthesisLinks.filter((item) =>
      item.sourceKind !== "evidence" || !removedEvidenceIds.has(item.sourceId),
    ),
    researchReports: data.researchReports.map((item) => {
      const sourceIds = item.sourceIds.filter((id) => id !== sourceId);
      return sourceIds.length === item.sourceIds.length ? item : { ...item, sourceIds, updatedAt: now };
    }),
    reportSections: data.reportSections.map((item) => {
      const sourceIds = item.sourceIds.filter((id) => id !== sourceId);
      const synthesisLinkIds = item.synthesisLinkIds.filter((id) =>
        !data.synthesisLinks.some((link) => link.id === id && link.sourceKind === "evidence" && removedEvidenceIds.has(link.sourceId)),
      );
      return sourceIds.length === item.sourceIds.length && synthesisLinkIds.length === item.synthesisLinkIds.length
        ? item
        : { ...item, sourceIds, synthesisLinkIds, updatedAt: now };
    }),
    caseStudies: data.caseStudies.map((item) => {
      const sourceIds = item.sourceIds.filter((id) => id !== sourceId);
      const evidenceIds = item.evidenceIds.filter((id) => !removedEvidenceIds.has(id));
      return sourceIds.length === item.sourceIds.length && evidenceIds.length === item.evidenceIds.length
        ? item
        : { ...item, sourceIds, evidenceIds, updatedAt: now };
    }),
    affinityGroups: data.affinityGroups.map((group) =>
      group.representativeEvidenceId && removedEvidenceIds.has(group.representativeEvidenceId)
        ? { ...group, representativeEvidenceId: null, updatedAt: now }
        : group,
    ),
    causeNodes: data.causeNodes.map((node) => {
      const evidenceIds = node.evidenceIds.filter((id) => !removedEvidenceIds.has(id));
      return evidenceIds.length === node.evidenceIds.length ? node : { ...node, evidenceIds, updatedAt: now };
    }),
    causeEdges: data.causeEdges.map((edge) => {
      const evidenceIds = edge.evidenceIds.filter((id) => !removedEvidenceIds.has(id));
      return evidenceIds.length === edge.evidenceIds.length ? edge : { ...edge, evidenceIds, updatedAt: now };
    }),
    insightEvidenceLinks: data.insightEvidenceLinks.filter((link) => !removedEvidenceIds.has(link.evidenceId)),
  };
}

export function removeEvidence(data: WorkspaceData, evidenceId: string): WorkspaceData {
  const now = new Date().toISOString();
  const removedSynthesisLinkIds = new Set(
    data.synthesisLinks.filter((item) => item.sourceKind === "evidence" && item.sourceId === evidenceId).map((item) => item.id),
  );
  return {
    ...data,
    evidence: data.evidence.filter((evidence) => evidence.id !== evidenceId),
    claimEvidenceLinks: data.claimEvidenceLinks.filter((link) => link.evidenceId !== evidenceId),
    affinityCards: data.affinityCards.filter((card) => card.evidenceId !== evidenceId),
    affinityGroups: data.affinityGroups.map((group) =>
      group.representativeEvidenceId === evidenceId
        ? { ...group, representativeEvidenceId: null, updatedAt: now }
        : group,
    ),
    causeNodes: data.causeNodes.map((node) =>
      node.evidenceIds.includes(evidenceId)
        ? { ...node, evidenceIds: node.evidenceIds.filter((id) => id !== evidenceId), updatedAt: now }
        : node,
    ),
    causeEdges: data.causeEdges.map((edge) =>
      edge.evidenceIds.includes(evidenceId)
        ? { ...edge, evidenceIds: edge.evidenceIds.filter((id) => id !== evidenceId), updatedAt: now }
        : edge,
    ),
    insightEvidenceLinks: data.insightEvidenceLinks.filter((link) => link.evidenceId !== evidenceId),
    caseStudies: data.caseStudies.map((item) =>
      item.evidenceIds.includes(evidenceId)
        ? { ...item, evidenceIds: item.evidenceIds.filter((id) => id !== evidenceId), updatedAt: now }
        : item,
    ),
    argumentMapReferences: data.argumentMapReferences.filter(
      (reference) => reference.sourceKind !== "evidence" || reference.sourceId !== evidenceId,
    ),
    counterarguments: data.counterarguments.map((item) =>
      item.opposingEvidenceIds.includes(evidenceId)
        ? { ...item, opposingEvidenceIds: item.opposingEvidenceIds.filter((id) => id !== evidenceId), updatedAt: now }
        : item,
    ),
    problemAlternatives: data.problemAlternatives.map((item) =>
      item.evidenceIds.includes(evidenceId)
        ? { ...item, evidenceIds: item.evidenceIds.filter((id) => id !== evidenceId), updatedAt: now }
        : item,
    ),
    designStrategies: data.designStrategies.map((item) =>
      item.evidenceIds.includes(evidenceId)
        ? { ...item, evidenceIds: item.evidenceIds.filter((id) => id !== evidenceId), updatedAt: now }
        : item,
    ),
    strategyScores: data.strategyScores.map((item) =>
      item.evidenceIds.includes(evidenceId)
        ? { ...item, evidenceIds: item.evidenceIds.filter((id) => id !== evidenceId), updatedAt: now }
        : item,
    ),
    briefRequirements: data.briefRequirements.map((item) =>
      item.evidenceIds.includes(evidenceId)
        ? { ...item, evidenceIds: item.evidenceIds.filter((id) => id !== evidenceId), updatedAt: now }
        : item,
    ),
    synthesisLinks: data.synthesisLinks.filter((item) => !removedSynthesisLinkIds.has(item.id)),
    reportSections: data.reportSections.map((item) =>
      item.synthesisLinkIds.some((id) => removedSynthesisLinkIds.has(id))
        ? { ...item, synthesisLinkIds: item.synthesisLinkIds.filter((id) => !removedSynthesisLinkIds.has(id)), updatedAt: now }
        : item,
    ),
  };
}

export function removeCaseStudy(data: WorkspaceData, caseStudyId: string): WorkspaceData {
  const now = new Date().toISOString();
  return {
    ...data,
    caseStudies: data.caseStudies.filter((item) => item.id !== caseStudyId),
    caseStudyAssets: data.caseStudyAssets.filter((asset) => asset.caseStudyId !== caseStudyId),
    logicReviews: data.logicReviews.map((review) =>
      review.stage === "case-study" && review.targetId === caseStudyId
        ? { ...review, targetId: null, updatedAt: now }
        : review,
    ),
    counterarguments: data.counterarguments.map((item) =>
      item.caseStudyIds.includes(caseStudyId)
        ? { ...item, caseStudyIds: item.caseStudyIds.filter((id) => id !== caseStudyId), updatedAt: now }
        : item,
    ),
  };
}

export function removeArgumentMap(data: WorkspaceData, mapId: string): WorkspaceData {
  const now = new Date().toISOString();
  const nodeIds = new Set(data.argumentMapNodes.filter((node) => node.mapId === mapId).map((node) => node.id));
  return {
    ...data,
    argumentMaps: data.argumentMaps.filter((map) => map.id !== mapId),
    argumentMapNodes: data.argumentMapNodes.filter((node) => node.mapId !== mapId),
    argumentMapReferences: data.argumentMapReferences.filter((reference) => reference.mapId !== mapId),
    argumentMapEdges: data.argumentMapEdges.filter((edge) => edge.mapId !== mapId && !nodeIds.has(edge.sourceNodeId) && !nodeIds.has(edge.targetNodeId)),
    logicReviews: data.logicReviews.map((review) =>
      review.stage === "argument-map" && review.targetId === mapId
        ? { ...review, targetId: null, updatedAt: now }
        : review,
    ),
  };
}

export function removeCandidate(data: WorkspaceData, candidateId: string): WorkspaceData {
  const now = new Date().toISOString();
  return {
    ...data,
    candidates: data.candidates.filter((candidate) => candidate.id !== candidateId),
    questions: data.questions.map((question) => {
      if (!question.topicIds.includes(candidateId)) return question;
      return {
        ...question,
        topicIds: question.topicIds.filter((id) => id !== candidateId),
        updatedAt: now,
      };
    }),
    problemAlternatives: data.problemAlternatives.map((item) =>
      item.candidateIds.includes(candidateId)
        ? { ...item, candidateIds: item.candidateIds.filter((id) => id !== candidateId), updatedAt: now }
        : item,
    ),
  };
}

export function removeQuestion(data: WorkspaceData, questionId: string): WorkspaceData {
  const now = new Date().toISOString();
  return {
    ...data,
    questions: data.questions.filter((question) => question.id !== questionId),
    sources: data.sources.map((source) =>
      source.questionIds.includes(questionId)
        ? { ...source, questionIds: source.questionIds.filter((id) => id !== questionId), updatedAt: now }
        : source,
    ),
    evidence: data.evidence.map((evidence) =>
      evidence.questionIds.includes(questionId)
        ? { ...evidence, questionIds: evidence.questionIds.filter((id) => id !== questionId), updatedAt: now }
        : evidence,
    ),
    briefRequirements: data.briefRequirements.map((item) =>
      item.questionIds.includes(questionId)
        ? { ...item, questionIds: item.questionIds.filter((id) => id !== questionId), updatedAt: now }
        : item,
    ),
    synthesisLinks: data.synthesisLinks.map((item) =>
      item.questionIds.includes(questionId)
        ? { ...item, questionIds: item.questionIds.filter((id) => id !== questionId), updatedAt: now }
        : item,
    ),
  };
}
