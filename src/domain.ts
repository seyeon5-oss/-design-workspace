import {
  SCHEMA_VERSION,
  type BackupFile,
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
  ) {
    throw new Error("일부 필드의 데이터 형식이 올바르지 않습니다.");
  }

  const criterionIds = new Set(data.criteria.map((criterion) => criterion.id));
  const candidateIds = new Set(data.candidates.map((candidate) => candidate.id));
  const questionIds = new Set(data.questions.map((question) => question.id));
  const sourceIds = new Set(data.sources.map((source) => source.id));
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
    data.claimEvidenceLinks.some(
      (link) => !data.evidence.some((evidence) => evidence.id === link.evidenceId) || !data.claims.some((claim) => claim.id === link.claimId),
    ) ||
    new Set(claimEvidencePairs).size !== claimEvidencePairs.length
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
    const migrated = {
      ...value,
      schemaVersion: SCHEMA_VERSION,
      evidence: value.evidence.map((evidence) =>
        isRecord(evidence) ? { ...evidence, qualitativeResponseId: null } : evidence,
      ),
      quantitativeDatasets: [],
      qualitativeStudies: [],
    };
    return validateCurrentWorkspace(migrated);
  }
  return validateCurrentWorkspace(value);
}

export function validateWorkspace(value: unknown): WorkspaceData {
  return migrateWorkspace(value);
}

export function validateBackup(value: unknown): BackupFile {
  if (
    !isRecord(value) ||
    value.format !== "research-workspace" ||
    ![1, SCHEMA_VERSION].includes(value.schemaVersion as number) ||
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
