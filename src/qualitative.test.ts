import { describe, expect, it } from "vitest";
import { qualitativeCodeCounts } from "./qualitative";
import type { QualitativeStudy } from "./types";

const study: QualitativeStudy = {
  id: "study",
  createdAt: "",
  updatedAt: "",
  title: "인터뷰",
  sourceId: null,
  participants: [
    { id: "p1", createdAt: "", updatedAt: "", anonymousId: "P01", userType: "거주자" },
    { id: "p2", createdAt: "", updatedAt: "", anonymousId: "P02", userType: "운영자" },
  ],
  prompts: [{ id: "q", createdAt: "", updatedAt: "", text: "질문" }],
  codes: [
    { id: "c1", createdAt: "", updatedAt: "", name: "접근 어려움", category: "discomfort", definition: "", criteria: "", keywords: [] },
    { id: "c2", createdAt: "", updatedAt: "", name: "안전 요구", category: "need", definition: "", criteria: "", keywords: [] },
  ],
  responses: [
    { id: "r1", createdAt: "", updatedAt: "", participantId: "p1", promptId: "q", text: "첫 응답", responseType: "representative" },
    { id: "r2", createdAt: "", updatedAt: "", participantId: "p1", promptId: "q", text: "두 번째 응답", responseType: "standard" },
    { id: "r3", createdAt: "", updatedAt: "", participantId: "p2", promptId: "q", text: "반대 의견", responseType: "contradiction" },
  ],
  annotations: [
    { id: "a1", createdAt: "", updatedAt: "", responseId: "r1", excerpt: "계단이 힘들다", codeIds: ["c1", "c2"] },
    { id: "a2", createdAt: "", updatedAt: "", responseId: "r2", excerpt: "이동이 어렵다", codeIds: ["c1"] },
    { id: "a3", createdAt: "", updatedAt: "", responseId: "r3", excerpt: "접근은 괜찮다", codeIds: ["c1"] },
  ],
};

describe("qualitative code counts", () => {
  it("separates coded excerpt frequency from distinct participant counts", () => {
    expect(qualitativeCodeCounts(study)).toEqual([
      {
        codeId: "c1",
        occurrences: 3,
        participants: 2,
        byUserType: [
          { userType: "거주자", occurrences: 2, participants: 1 },
          { userType: "운영자", occurrences: 1, participants: 1 },
        ],
      },
      {
        codeId: "c2",
        occurrences: 1,
        participants: 1,
        byUserType: [
          { userType: "거주자", occurrences: 1, participants: 1 },
          { userType: "운영자", occurrences: 0, participants: 0 },
        ],
      },
    ]);
  });
});
