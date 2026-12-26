export const SCHEMA_VERSION = 3;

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
}

export interface BackupFile {
  format: "research-workspace";
  schemaVersion: number;
  exportedAt: string;
  data: WorkspaceData;
}
