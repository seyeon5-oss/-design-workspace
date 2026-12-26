import { describe, expect, it } from "vitest";
import { decodeCsv, parseCsv } from "./csv";

describe("CSV input", () => {
  it("decodes UTF-8 with a BOM and preserves Korean headers", () => {
    const encoded = new TextEncoder().encode("\uFEFF이름,나이\n민수,21");
    expect(decodeCsv(encoded.buffer, "utf-8")).toBe("이름,나이\n민수,21");
  });

  it("decodes CP949/EUC-KR Korean text", () => {
    const cp949 = new Uint8Array([0xc0, 0xcc, 0xb8, 0xa7, 0x2c, 0x31, 0x0a]);
    expect(decodeCsv(cp949.buffer, "euc-kr")).toBe("이름,1\n");
  });

  it("parses quoted delimiters, escaped quotes, multiline cells, and fully empty rows", () => {
    expect(parseCsv('name,note,score\r\n"Lee, Min","said ""hello""",4\r\n,,\r\nKim,"line one\nline two",')).toEqual([
      ["name", "note", "score"],
      ["Lee, Min", 'said "hello"', "4"],
      ["", "", ""],
      ["Kim", "line one\nline two", ""],
    ]);
  });

  it("rejects missing headers, duplicate headers, malformed quotes, and inconsistent row widths", () => {
    expect(() => parseCsv(",value\nx,1")).toThrow(/비어 있는 변수명/);
    expect(() => parseCsv("value,value\nx,1")).toThrow(/중복된 변수명/);
    expect(() => parseCsv('value,note\nx,"unfinished')).toThrow(/따옴표가 닫히지/);
    expect(() => parseCsv("value,note\nx")).toThrow(/열 개수/);
  });
});
