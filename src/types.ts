export const SCHEMA_VERSION = 5;

export interface Entity {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationCriterion extends Entity {
  name: string;
  weight: number;
}

export interface ProblemCandidate extends Entity {
  title: string;
  background: string;
  causes: string;
  affectedUsers: string;
  existingSolutions: string;
  limitations: string;
  spatialPotential: string;
  feasibility: string;
  scores: Record<string, number | null>;
  rationales: Record<string, string>;
}

export type ResearchStatus = "unverified" | "more-research" | "in-progress" | "organized";

export interface ResearchQuestion extends Entity {
  title: string;
  topicIds: string[];
  hypothesis: string;
  verify: string;
  requiredMaterials: string;
  methods: string;
  falsificationMaterials: string;
  status: ResearchStatus;
  additionalResearch: string;
}

export type SourceType =
  | "논문"
  | "기사"
  | "통계"
  | "보고서"
  | "인터뷰"
  | "설문"
  | "현장 조사"
  | "공간 사례";

export type VerificationStatus = "unchecked" | "checked" | "limitations";

export interface Source extends Entity {
  title: string;
  type: SourceType;
  author: string;
  publisher: string;
  publishedAt: string;
  url: string;
  doi: string;
  subject: string;
  region: string;
  studyPeriod: string;
  sampleSize: string;
  method: string;
  summary: string;
  verification: VerificationStatus;
  limitations: string;
  questionIds: string[];
}

export interface Evidence extends Entity {
  sourceId: string;
  excerpt: string;
  page: string;
  value: string;
  unit: string;
  questionIds: string[];
  qualitativeResponseId: string | null;
}

export type ClaimType = "fact" | "interpretation" | "hypothesis" | "design";
export type EvidenceRelation = "support" | "refute" | "reference" | "condition" | "limitation";

export interface Claim extends Entity {
  text: string;
  type: ClaimType;
}

export interface ClaimEvidenceLink extends Entity {
  evidenceId: string;
  claimId: string;
  relation: EvidenceRelation;
  rationale: string;
}

export type DatasetOrigin = "original" | "processed";
export type DataType = "number" | "text" | "date" | "category";

export interface DatasetVariable extends Entity {
  name: string;
  dataType: DataType;
  unit: string;
}

export interface QuantitativeRow extends Entity {
  values: Record<string, string | number | null>;
}

export interface QuantitativeDataset extends Entity {
  name: string;
  sourceId: string | null;
  origin: DatasetOrigin;
  year: string;
  region: string;
  sampleSize: number | null;
  variables: DatasetVariable[];
  rows: QuantitativeRow[];
}

export type QualitativeCodeCategory =
  | "behavior"
  | "emotion"
  | "need"
  | "discomfort"
  | "environment"
  | "custom";

export type QualitativeResponseType = "standard" | "representative" | "contradiction" | "exception";

export interface QualitativeParticipant extends Entity {
  anonymousId: string;
  userType: string;
}

export interface QualitativePrompt extends Entity {
  text: string;
}

export interface QualitativeCode extends Entity {
  name: string;
  category: QualitativeCodeCategory;
  definition: string;
  criteria: string;
  keywords: string[];
}

export interface QualitativeResponse extends Entity {
  participantId: string;
  promptId: string;
  text: string;
  responseType: QualitativeResponseType;
}

export interface QualitativeAnnotation extends Entity {
  responseId: string;
  excerpt: string;
  codeIds: string[];
}

export interface QualitativeStudy extends Entity {
  title: string;
  sourceId: string | null;
  participants: QualitativeParticipant[];
  prompts: QualitativePrompt[];
  codes: QualitativeCode[];
  responses: QualitativeResponse[];
  annotations: QualitativeAnnotation[];
}

export type AnalysisConfidence = "documented" | "interpretation" | "hypothesis";
export type CauseDiagramType = "problem-tree" | "cause-effect" | "stakeholder" | "user-space";
export type CauseNodeKind = "problem" | "cause" | "effect" | "stakeholder" | "user" | "space" | "environment" | "need" | "other";
export type CauseRelation = "causes" | "contributes" | "influences" | "supports" | "conflicts" | "depends-on" | "interacts-with";

export interface AffinityGroup extends Entity {
  name: string;
  parentId: string | null;
  x: number;
  y: number;
  representativeEvidenceId: string | null;
  insight: string;
}

export interface AffinityCard extends Entity {
  evidenceId: string;
  groupId: string | null;
  x: number;
  y: number;
  classification: "normal" | "contradiction" | "exception";
}

export interface CauseDiagram extends Entity {
  title: string;
  type: CauseDiagramType;
}

export interface CauseNode extends Entity {
  diagramId: string;
  kind: CauseNodeKind;
  title: string;
  description: string;
  rationale: string;
  confidence: AnalysisConfidence;
  evidenceIds: string[];
  x: number;
  y: number;
}

export interface CauseEdge extends Entity {
  diagramId: string;
  sourceNodeId: string;
  targetNodeId: string;
  relation: CauseRelation;
  rationale: string;
  confidence: AnalysisConfidence;
  evidenceIds: string[];
}

export interface Insight extends Entity {
  title: string;
  observation: string;
  users: string;
  context: string;
  repeatedPattern: string;
  interpretation: string;
  solutionLimits: string;
  spatialImplication: string;
  validationNeeded: string;
  affinityGroupIds: string[];
  causeNodeIds: string[];
  quantitativeDatasetIds: string[];
  qualitativeStudyIds: string[];
}

export interface InsightEvidenceLink extends Entity {
  insightId: string;
  evidenceId: string;
  relation: "support" | "contradiction" | "exception";
}

export interface SpatialOpportunity extends Entity {
  insightId: string;
  problemSpace: string;
  affectedBehavior: string;
  unmetNeed: string;
  changeableConditions: string;
  nonSpatialNeeds: string;
  potentialPrograms: string;
  expectedEffects: string;
  validationMethod: string;
  limitations: string;
}

export type CaseEffectVerification = "not-assessed" | "reported" | "partially-verified" | "verified" | "disputed";
export type CaseComparisonKind = "numeric" | "qualitative";

export interface CaseStudy extends Entity {
  title: string;
  location: string;
  country: string;
  year: string;
  designer: string;
  projectType: string;
  description: string;
  context: string;
  users: string;
  problem: string;
  intervention: string;
  siteConditions: string;
  spatialProgram: string;
  spatialOrganization: string;
  accessAndCirculation: string;
  environmentalDesign: string;
  spatialAnalysis: string;
  policyContext: string;
  operationModel: string;
  fundingModel: string;
  managementMaintenance: string;
  nonSpatialConstraints: string;
  nonSpatialAnalysis: string;
  reportedEffects: string;
  verifiedEffects: string;
  effectVerification: CaseEffectVerification;
  verificationMethod: string;
  evidenceIds: string[];
  visualSimilarity: number | null;
  visualSimilarityRationale: string;
  problemSolutionSimilarity: number | null;
  problemSolutionSimilarityRationale: string;
  sourceIds: string[];
  comparisonScores: Record<string, number | string | null>;
}

export interface CaseStudyAsset extends Entity {
  caseStudyId: string;
  fileName: string;
  mediaType: string;
  sizeBytes: number;
  dataUrl: string;
  kind: "image" | "drawing";
}

export interface CaseComparisonCriterion extends Entity {
  name: string;
  kind: CaseComparisonKind;
  weight: number;
}

export type ArgumentNodeKind = "claim" | "evidence" | "insight" | "spatial-opportunity" | "counterargument" | "other";
export type ArgumentSourceKind = "claim" | "evidence" | "insight" | "spatial-opportunity";
export type ArgumentReferenceRelation = "supports" | "opposes" | "qualifies" | "contextualizes" | "questions" | "derives-from";
export type ArgumentRelation = "supports" | "rebuts" | "qualifies" | "depends-on" | "leads-to" | "contradicts" | "responds-to";

export interface ArgumentMap extends Entity {
  title: string;
}

export interface ArgumentMapNode extends Entity {
  mapId: string;
  kind: ArgumentNodeKind;
  text: string;
  x: number;
  y: number;
}

export interface ArgumentMapReference extends Entity {
  mapId: string;
  nodeId: string;
  sourceKind: ArgumentSourceKind;
  sourceId: string;
  relation: ArgumentReferenceRelation;
}

export interface ArgumentMapEdge extends Entity {
  mapId: string;
  sourceNodeId: string;
  targetNodeId: string;
  relation: ArgumentRelation;
  rationale: string;
}

export type LogicReviewStage = "case-study" | "argument-map" | "counterargument";
export type LogicReviewStatus = "not-reviewed" | "in-review" | "reviewed" | "needs-revision";

export interface LogicReview extends Entity {
  stage: LogicReviewStage;
  targetId: string | null;
  status: LogicReviewStatus;
  reviewNotes: string;
  userChecks: {
    evidenceReviewed: boolean;
    sourceReviewed: boolean;
    causalityReviewed: boolean;
    referencesResolved: boolean;
    spatialRelevanceReviewed: boolean;
    counterargumentsReviewed: boolean;
  };
}

export type ClaimRevisionDisposition = "maintained" | "modified" | "suspended" | "withdrawn";
export type CounterargumentReviewStatus = "unreviewed" | "in-review" | "reviewed" | "needs-verification";
export type CounterargumentImpact = "unknown" | "low" | "moderate" | "high";

export interface Counterargument extends Entity {
  claimId: string | null;
  targetClaim: string;
  designProposal: string;
  opposingEvidenceIds: string[];
  stakeholderPerspective: string;
  alternativeCause: string;
  nonSpatialSolution: string;
  caseStudyIds: string[];
  applicableConditions: string;
  reviewStatus: CounterargumentReviewStatus;
  verificationNeeds: string;
  impact: CounterargumentImpact;
}

export interface ClaimRevision extends Entity {
  counterargumentId: string;
  claimText: string;
  disposition: ClaimRevisionDisposition;
  rationale: string;
}

export type FinalProblemStatus = "draft" | "under-review" | "selected" | "revisit";
export type ProblemAlternativeStatus = "proposed" | "selected" | "rejected";

export interface FinalProblemDefinition extends Entity {
  title: string;
  statement: string;
  scope: string;
  status: FinalProblemStatus;
  selectedAlternativeId: string | null;
}

export interface ProblemAlternative extends Entity {
  definitionId: string;
  title: string;
  statement: string;
  rationale: string;
  status: ProblemAlternativeStatus;
  candidateIds: string[];
  evidenceIds: string[];
  counterargumentIds: string[];
  comparisonScores: Record<string, number | null>;
}

export interface ProblemComparisonCriterion extends Entity {
  name: string;
  weight: number;
}

export interface ProblemDefinitionRevision extends Entity {
  definitionId: string;
  version: number;
  reason: string;
  snapshot: string;
}

export type DesignStrategyStatus = "proposed" | "selected" | "rejected";

export interface DesignStrategy extends Entity {
  title: string;
  statement: string;
  status: DesignStrategyStatus;
  problemAlternativeId: string | null;
  evidenceIds: string[];
  counterargumentIds: string[];
}

export interface StrategyCriterion extends Entity {
  name: string;
  weight: number;
  requiredEvidence: boolean;
}

export interface StrategyScore extends Entity {
  strategyId: string;
  criterionId: string;
  score: number | null;
  rationale: string;
  evidenceIds: string[];
}

export type RequirementPriority = "must" | "should" | "could";
export type RequirementStatus = "draft" | "accepted" | "deferred";

export interface BriefRequirement extends Entity {
  code: string;
  title: string;
  description: string;
  priority: RequirementPriority;
  status: RequirementStatus;
  strategyIds: string[];
  insightIds: string[];
  evidenceIds: string[];
  questionIds: string[];
  counterargumentIds: string[];
}

export interface ResearchSynthesis extends Entity {
  title: string;
}

export type SynthesisNodeKind =
  | "claim"
  | "evidence"
  | "insight"
  | "spatial-opportunity"
  | "problem-alternative"
  | "design-strategy"
  | "counterargument";
export type SynthesisRelation = "supports" | "contradicts" | "qualifies" | "derives-from" | "addresses";

export interface SynthesisLink extends Entity {
  synthesisId: string;
  sourceKind: SynthesisNodeKind;
  sourceId: string;
  relation: SynthesisRelation;
  questionIds: string[];
  requirementIds: string[];
  rationale: string;
}

export interface ResearchReport extends Entity {
  title: string;
  synthesisId: string | null;
  sourceIds: string[];
}

export interface ResearchReportSection extends Entity {
  reportId: string;
  title: string;
  body: string;
  order: number;
  sourceIds: string[];
  requirementIds: string[];
  synthesisLinkIds: string[];
  attachmentIds: string[];
}

export interface ResearchReportAttachment extends Entity {
  reportId: string;
  fileName: string;
  mediaType: string;
  sizeBytes: number;
  dataUrl: string;
}

export interface ResearchReportVersion extends Entity {
  reportId: string;
  version: number;
  snapshot: string;
}

export type SpaceZone = "public" | "semi" | "private" | "service";

export interface SpaceRoom extends Entity {
  name: string;
  zone: SpaceZone;
  area: number | null;
  capacity: string;
  activities: string;
  rationale: string;
  requirementIds: string[];
  insightIds: string[];
  adjacentIds: string[];
}

export interface DesignConcept extends Entity {
  title: string;
  statement: string;
  insightIds: string[];
  form: string;
  material: string;
  light: string;
  color: string;
  critique: string;
}

export interface PaletteColor {
  name: string;
  hex: string;
}

export interface StyleReference extends Entity {
  conceptId: string | null;
  title: string;
  designer: string;
  location: string;
  year: string;
  url: string;
  verified: boolean;
  whyRelevant: string;
  differences: string;
  materials: string[];
  palette: PaletteColor[];
}

export interface WorkspaceData {
  schemaVersion: number;
  criteria: EvaluationCriterion[];
  candidates: ProblemCandidate[];
  questions: ResearchQuestion[];
  sources: Source[];
  evidence: Evidence[];
  claims: Claim[];
  claimEvidenceLinks: ClaimEvidenceLink[];
  quantitativeDatasets: QuantitativeDataset[];
  qualitativeStudies: QualitativeStudy[];
  affinityGroups: AffinityGroup[];
  affinityCards: AffinityCard[];
  causeDiagrams: CauseDiagram[];
  causeNodes: CauseNode[];
  causeEdges: CauseEdge[];
  insights: Insight[];
  insightEvidenceLinks: InsightEvidenceLink[];
  spatialOpportunities: SpatialOpportunity[];
  caseStudies: CaseStudy[];
  caseStudyAssets: CaseStudyAsset[];
  caseComparisonCriteria: CaseComparisonCriterion[];
  argumentMaps: ArgumentMap[];
  argumentMapNodes: ArgumentMapNode[];
  argumentMapReferences: ArgumentMapReference[];
  argumentMapEdges: ArgumentMapEdge[];
  logicReviews: LogicReview[];
  counterarguments: Counterargument[];
  claimRevisions: ClaimRevision[];
  finalProblemDefinitions: FinalProblemDefinition[];
  problemAlternatives: ProblemAlternative[];
  problemComparisonCriteria: ProblemComparisonCriterion[];
  problemDefinitionRevisions: ProblemDefinitionRevision[];
  designStrategies: DesignStrategy[];
  strategyCriteria: StrategyCriterion[];
  strategyScores: StrategyScore[];
  briefRequirements: BriefRequirement[];
  researchSyntheses: ResearchSynthesis[];
  synthesisLinks: SynthesisLink[];
  researchReports: ResearchReport[];
  reportSections: ResearchReportSection[];
  reportAttachments: ResearchReportAttachment[];
  reportVersions: ResearchReportVersion[];
  spaceRooms: SpaceRoom[];
  designConcepts: DesignConcept[];
  styleReferences: StyleReference[];
}

export interface BackupFile {
  format: "research-workspace";
  schemaVersion: number;
  exportedAt: string;
  data: WorkspaceData;
}
