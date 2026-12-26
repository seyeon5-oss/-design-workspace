import {
  SCHEMA_VERSION,
  type BackupFile,
  type Entity,
  type ProblemCandidate,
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

export function validateWorkspace(value: unknown): WorkspaceData {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`지원하지 않는 데이터 스키마입니다. 현재 버전: ${SCHEMA_VERSION}`);
  }
  const collections = ["criteria", "candidates", "questions", "sources", "evidence", "claims", "claimEvidenceLinks"];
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
        hasStrings(evidence.questionIds),
    ) ||
    !data.claims.every((claim) => typeof claim.text === "string" && claimTypes.includes(claim.type)) ||
    !data.claimEvidenceLinks.every(
      (link) =>
        typeof link.evidenceId === "string" &&
        typeof link.claimId === "string" &&
        relations.includes(link.relation) &&
        typeof link.rationale === "string",
    )
  ) {
    throw new Error("일부 필드의 데이터 형식이 올바르지 않습니다.");
  }

  const criterionIds = new Set(data.criteria.map((criterion) => criterion.id));
  const candidateIds = new Set(data.candidates.map((candidate) => candidate.id));
  const questionIds = new Set(data.questions.map((question) => question.id));
  const claimEvidencePairs = data.claimEvidenceLinks.map((link) => `${link.evidenceId}:${link.claimId}`);
  if (
    data.candidates.some((candidate) => Object.keys(candidate.scores).some((id) => !criterionIds.has(id))) ||
    data.candidates.some((candidate) => Object.keys(candidate.rationales).some((id) => !criterionIds.has(id))) ||
    data.questions.some((question) => question.topicIds.some((id) => !candidateIds.has(id))) ||
    data.sources.some((source) => source.questionIds.some((id) => !questionIds.has(id))) ||
    data.evidence.some(
      (evidence) =>
        !data.sources.some((source) => source.id === evidence.sourceId) ||
        evidence.questionIds.some((id) => !questionIds.has(id)),
    ) ||
    data.claimEvidenceLinks.some(
      (link) => !data.evidence.some((evidence) => evidence.id === link.evidenceId) || !data.claims.some((claim) => claim.id === link.claimId),
    ) ||
    new Set(claimEvidencePairs).size !== claimEvidencePairs.length
  ) {
    throw new Error("연결된 자료를 찾을 수 없어 참조 무결성 검증에 실패했습니다.");
  }
  return data;
}

export function validateBackup(value: unknown): BackupFile {
  if (
    !isRecord(value) ||
    value.format !== "research-workspace" ||
    value.schemaVersion !== SCHEMA_VERSION ||
    typeof value.exportedAt !== "string" ||
    !isRecord(value.data)
  ) {
    throw new Error(`백업 파일 형식 또는 스키마 버전이 올바르지 않습니다. 지원 버전: ${SCHEMA_VERSION}`);
  }
  return value as unknown as BackupFile;
}

export function validateAndReadBackup(value: unknown): BackupFile {
  const backup = validateBackup(value);
  return { ...backup, data: validateWorkspace(backup.data) };
}

export function removeSource(data: WorkspaceData, sourceId: string): WorkspaceData {
  const removedEvidenceIds = new Set(data.evidence.filter((evidence) => evidence.sourceId === sourceId).map((item) => item.id));
  return {
    ...data,
    sources: data.sources.filter((source) => source.id !== sourceId),
    evidence: data.evidence.filter((evidence) => evidence.sourceId !== sourceId),
    claimEvidenceLinks: data.claimEvidenceLinks.filter((link) => !removedEvidenceIds.has(link.evidenceId)),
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
  };
}
