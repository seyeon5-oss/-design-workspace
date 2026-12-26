import type { QualitativeStudy } from "./types";

export interface CodeCount {
  codeId: string;
  occurrences: number;
  participants: number;
  byUserType: { userType: string; occurrences: number; participants: number }[];
}

export function qualitativeCodeCounts(study: QualitativeStudy): CodeCount[] {
  return study.codes.map((code) => {
    const annotations = study.annotations.filter((annotation) => annotation.codeIds.includes(code.id));
    const participants = new Set(
      annotations.flatMap((annotation) => {
        const response = study.responses.find((item) => item.id === annotation.responseId);
        return response ? [response.participantId] : [];
      }),
    );
    const types = [...new Set(study.participants.map((participant) => participant.userType || "유형 미분류"))];
    return {
      codeId: code.id,
      occurrences: annotations.length,
      participants: participants.size,
      byUserType: types.map((userType) => {
        const participantIds = new Set(
          study.participants.filter((participant) => (participant.userType || "유형 미분류") === userType).map((participant) => participant.id),
        );
        const matchingAnnotations = annotations.filter((annotation) =>
          study.responses.some((response) => response.id === annotation.responseId && participantIds.has(response.participantId)),
        );
        const matchingParticipants = new Set(
          matchingAnnotations.flatMap((annotation) => {
            const response = study.responses.find((item) => item.id === annotation.responseId);
            return response ? [response.participantId] : [];
          }),
        );
        return { userType, occurrences: matchingAnnotations.length, participants: matchingParticipants.size };
      }),
    };
  });
}
