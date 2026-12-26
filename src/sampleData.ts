import { createEntity, defaultWorkspace } from "./domain";
import type { ProblemCandidate, WorkspaceData } from "./types";

export function exampleWorkspace(): WorkspaceData {
  const data = defaultWorkspace();
  const candidate: ProblemCandidate = createEntity({
    title: "고령 1인 가구의 일상적 고립",
    background: "고령 1인 가구가 늘면서 생활권 안에서 자연스럽게 관계를 맺을 장소가 부족하다는 문제 제기가 있다.",
    causes: "주거의 분절, 이동 부담, 기존 복지시설의 이용 문턱이 복합적으로 작용할 수 있다.",
    affectedUsers: "지역 내 고령 1인 가구와 돌봄 관계자",
    existingSolutions: "복지관 프로그램, 방문 돌봄, 주민 커뮤니티 공간",
    limitations: "정해진 시간에 참여해야 하거나 복지시설 이용자로 분류되는 부담이 남을 수 있다.",
    spatialPotential: "일상 동선에 놓인 저문턱 공유 공간과 머무름의 장소를 검토할 수 있다.",
    feasibility: "지역 시설·기관과 협력 가능한 대지 및 운영 주체 확인이 필요하다.",
    scores: {},
    rationales: {},
  });
  data.criteria.forEach((criterion, index) => {
    candidate.scores[criterion.id] = [4, 4, 5, 3][index];
    candidate.rationales[criterion.id] = "예시 자료를 검토하기 전의 가설적 평가입니다.";
  });
  const question = createEntity({
    title: "주거지 주변의 어떤 공간 조건이 일상적 만남을 돕는가?",
    topicIds: [candidate.id],
    hypothesis: "목적 방문보다 생활 동선에 자연스럽게 놓인 공간이 반복적인 만남을 촉진할 수 있다.",
    verify: "이용 경험과 공간 조건의 관계를 인터뷰와 관찰로 확인한다.",
    requiredMaterials: "선행 연구, 이용자 인터뷰, 생활권 현장 관찰",
    methods: "문헌 조사, 반구조화 인터뷰, 시간대별 현장 관찰",
    falsificationMaterials: "시설 접근성이 높아도 이용 빈도가 낮다는 이용자 사례",
    status: "more-research" as const,
    additionalResearch: "현장 조사 참여자 모집 및 윤리·동의 절차 확인",
  });
  const source = createEntity({
    title: "생활권 내 커뮤니티 공간 이용에 관한 탐색 자료",
    type: "보고서" as const,
    author: "예시 연구팀",
    publisher: "프로젝트 예시 자료",
    publishedAt: "2026",
    url: "",
    doi: "",
    subject: "지역 커뮤니티 공간 이용자",
    region: "예시 지역",
    studyPeriod: "자료 미확인",
    sampleSize: "자료 미확인",
    method: "연구 방법 미확인",
    summary: "이 항목은 입력 예시이며 실제 출판 자료나 검증된 연구 결과가 아닙니다.",
    verification: "unchecked" as const,
    limitations: "예시 데이터를 실제 근거로 인용하지 마세요.",
    questionIds: [question.id],
  });
  const evidence = createEntity({
    sourceId: source.id,
    excerpt: "원문 발췌를 입력하는 위치입니다. 이 문장은 실제 출처에서 인용한 내용이 아닙니다.",
    page: "",
    value: "",
    unit: "",
    questionIds: [question.id],
    qualitativeResponseId: null,
  });
  const claim = createEntity({
    text: "생활 동선에 열린 공유 공간을 배치하는 설계 가능성을 더 조사한다.",
    type: "design" as const,
  });
  const link = createEntity({
    evidenceId: evidence.id,
    claimId: claim.id,
    relation: "reference" as const,
    rationale: "예시 연결입니다. 실제 자료를 확인한 판단이 아닙니다.",
  });
  const year = createEntity({ name: "조사 연도", dataType: "number" as const, unit: "년" });
  const visits = createEntity({ name: "월간 이용 횟수", dataType: "number" as const, unit: "회" });
  const sampleGroup = createEntity({ name: "이용 경험", dataType: "category" as const, unit: "" });
  const quantitativeDataset = createEntity({
    name: "예시 커뮤니티 공간 이용 설문",
    sourceId: source.id,
    origin: "original" as const,
    year: "2026",
    region: "예시 지역",
    sampleSize: 4,
    variables: [year, visits, sampleGroup],
    rows: [
      { [year.id]: 2024, [visits.id]: 2, [sampleGroup.id]: "월 1회 미만" },
      { [year.id]: 2025, [visits.id]: 3, [sampleGroup.id]: "월 1회 미만" },
      { [year.id]: 2025, [visits.id]: 5, [sampleGroup.id]: "월 1회 이상" },
      { [year.id]: 2026, [visits.id]: null, [sampleGroup.id]: "응답 보류" },
    ].map((values) => createEntity({ values })),
  });
  const participant = createEntity({ anonymousId: "예시 P01", userType: "예시 이용자" });
  const prompt = createEntity({ text: "공간을 이용할 때 불편했던 점은 무엇인가요?" });
  const accessCode = createEntity({
    name: "이동 접근 부담",
    category: "discomfort" as const,
    definition: "공간에 오가는 과정에서 이동이 부담된다고 표현한 경우",
    criteria: "이동 경로 또는 거리에 대한 직접 언급",
    keywords: ["거리", "이동", "계단"],
  });
  const response = createEntity({
    participantId: participant.id,
    promptId: prompt.id,
    text: "집에서 공간까지 가는 길이 멀고 계단이 있어 자주 오기 어렵습니다.",
    responseType: "representative" as const,
  });
  const annotation = createEntity({
    responseId: response.id,
    excerpt: "집에서 공간까지 가는 길이 멀고 계단이 있어 자주 오기 어렵습니다.",
    codeIds: [accessCode.id],
  });
  const qualitativeStudy = createEntity({
    title: "예시 인터뷰 코딩",
    sourceId: source.id,
    participants: [participant],
    prompts: [prompt],
    codes: [accessCode],
    responses: [response],
    annotations: [annotation],
  });
  return {
    ...data,
    candidates: [candidate],
    questions: [question],
    sources: [source],
    evidence: [evidence],
    claims: [claim],
    claimEvidenceLinks: [link],
    quantitativeDatasets: [quantitativeDataset],
    qualitativeStudies: [qualitativeStudy],
  };
}
