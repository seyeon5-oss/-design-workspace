export const SCHEMA_VERSION = 1;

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

export interface WorkspaceData {
  schemaVersion: number;
  criteria: EvaluationCriterion[];
  candidates: ProblemCandidate[];
  questions: ResearchQuestion[];
  sources: Source[];
  evidence: Evidence[];
  claims: Claim[];
  claimEvidenceLinks: ClaimEvidenceLink[];
}

export interface BackupFile {
  format: "research-workspace";
  schemaVersion: number;
  exportedAt: string;
  data: WorkspaceData;
}
