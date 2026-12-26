export type CsvEncoding = "utf-8" | "euc-kr";

export function decodeCsv(buffer: ArrayBuffer, encoding: CsvEncoding): string {
  return new TextDecoder(encoding, { fatal: true }).decode(buffer);
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.length > 1 || row.some((value) => value.trim().length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }

  if (quoted) throw new Error("CSV의 따옴표가 닫히지 않았습니다.");
  row.push(cell);
  if (row.length > 1 || row.some((value) => value.trim().length > 0)) rows.push(row);
  if (!rows.length) throw new Error("CSV 파일에 데이터가 없습니다.");

  const headers = rows[0].map((header) => header.trim());
  if (headers.some((header) => !header)) throw new Error("비어 있는 변수명이 있습니다. CSV 첫 행을 확인해 주세요.");
  if (new Set(headers).size !== headers.length) throw new Error("중복된 변수명이 있습니다. CSV 첫 행을 확인해 주세요.");

  const mismatchedRow = rows.slice(1).findIndex((values) => values.length !== headers.length);
  if (mismatchedRow >= 0) {
    throw new Error(`${mismatchedRow + 2}행의 열 개수가 변수명 행과 다릅니다.`);
  }
  rows[0] = headers;
  return rows;
}
