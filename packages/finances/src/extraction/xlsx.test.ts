import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import {
  extractXlsxText,
  MAX_XLSX_CELL_CHARS,
  MAX_XLSX_COLUMNS,
  MAX_XLSX_NON_EMPTY_CELLS,
  MAX_XLSX_NON_EMPTY_ROWS,
  MAX_XLSX_ROWS,
  parseXlsxStatement,
} from "./xlsx";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixture = (name: string): Uint8Array => readFileSync(resolve(FIXTURES, name));

function domainError(run: () => unknown): DomainError {
  try {
    run();
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error("expected a DomainError");
}

interface ZipEntryInput {
  name: string;
  data: Uint8Array;
  method?: number;
  compressedData?: Uint8Array;
  declaredUncompressed?: number;
}

function u16(value: number): Buffer {
  const bytes = Buffer.alloc(2);
  bytes.writeUInt16LE(value, 0);
  return bytes;
}

function u32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value, 0);
  return bytes;
}

function buildZip(entries: ZipEntryInput[]): Uint8Array {
  const chunks: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name, "utf8");
    const method = entry.method ?? 0;
    const payload = Buffer.from(entry.compressedData ?? entry.data);
    const uncompressedSize = entry.declaredUncompressed ?? entry.data.length;
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(method),
      u16(0),
      u16(0),
      u32(0),
      u32(payload.length),
      u32(uncompressedSize),
      u16(nameBytes.length),
      u16(0),
      nameBytes,
      payload,
    ]);
    chunks.push(local);
    central.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0),
        u16(method),
        u16(0),
        u16(0),
        u32(0),
        u32(payload.length),
        u32(uncompressedSize),
        u16(nameBytes.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        nameBytes,
      ]),
    );
    offset += local.length;
  }
  const centralBuffer = Buffer.concat(central);
  const eocd = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralBuffer.length),
    u32(offset),
    u16(0),
  ]);
  return new Uint8Array(Buffer.concat([...chunks, centralBuffer, eocd]));
}

function workbook(sheetXml: string, sharedStringsXml?: string): Uint8Array {
  const enc = (text: string) => new Uint8Array(Buffer.from(text, "utf8"));
  const entries: ZipEntryInput[] = [
    {
      name: "xl/workbook.xml",
      data: enc(`<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: enc(
        `<Relationships><Relationship Id="rId1" Type="http://x/worksheet" Target="worksheets/sheet1.xml"/>` +
          (sharedStringsXml
            ? `<Relationship Id="rId2" Type="http://x/sharedStrings" Target="sharedStrings.xml"/>`
            : "") +
          `</Relationships>`,
      ),
    },
    { name: "xl/worksheets/sheet1.xml", data: enc(sheetXml) },
  ];
  if (sharedStringsXml) {
    entries.push({ name: "xl/sharedStrings.xml", data: enc(sharedStringsXml) });
  }
  return buildZip(entries);
}

const HEADER =
  `<row r="1"><c r="A1" t="inlineStr"><is><t>Fecha</t></is></c>` +
  `<c r="B1" t="inlineStr"><is><t>Concepto</t></is></c>` +
  `<c r="C1" t="inlineStr"><is><t>Importe</t></is></c></row>`;

function sheetWith(rows: string): string {
  return `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
}

describe("XLSX statement parser", () => {
  it("reads the first visible sheet with a header, skipping hidden and summary sheets, and converts serial dates", () => {
    const parsed = parseXlsxStatement(fixture("statement.xlsx"));

    expect(parsed.format).toBe("xlsx");
    expect(parsed.profile).toMatchObject({
      date_column: "Fecha",
      concept_column: "Concepto",
      amount_sign: "signed",
      amount_column: "Importe",
      balance_column: "Saldo",
    });
    expect(parsed.rows).toEqual([
      {
        source_row: 2,
        occurred_on: "2026-11-03",
        concept: "COMPRA TARJETA MERCADONA 03/11/2026",
        amount_minor: -3510,
        balance_after_minor: 96490,
        currency: null,
      },
      {
        source_row: 3,
        occurred_on: "2026-11-05",
        concept: "BIZUM RECIBIDO",
        amount_minor: 5000,
        balance_after_minor: 101490,
        currency: null,
      },
    ]);
    expect(parsed.row_errors).toEqual([]);
  });

  it("fails a file that is not a spreadsheet", () => {
    const error = domainError(() => parseXlsxStatement(Buffer.from("not a zip", "utf8")));
    expect(error.details).toMatchObject({ reason: "file_corrupt" });
  });

  it("rejects row references outside the supported range instead of allocating sparse rows", () => {
    for (const rowNumber of [MAX_XLSX_ROWS + 1, 20_000_000, 4_294_967_295]) {
      const bytes = workbook(
        sheetWith(`${HEADER}<row r="${rowNumber}"><c r="A${rowNumber}"><v>2026-11-03</v></c></row>`),
      );
      expect(domainError(() => parseXlsxStatement(bytes)).details).toMatchObject({
        reason: "file_corrupt",
      });
      expect(domainError(() => extractXlsxText(bytes)).details).toMatchObject({
        reason: "file_corrupt",
      });
    }
  });

  it("rejects columns outside the supported width (ZZZZZ)", () => {
    const header = workbook(
      sheetWith(
        `<row r="1"><c r="A1" t="inlineStr"><is><t>Fecha</t></is></c>` +
          `<c r="B1" t="inlineStr"><is><t>Concepto</t></is></c>` +
          `<c r="C1" t="inlineStr"><is><t>Importe</t></is></c>` +
          `<c r="ZZZZZ1" t="inlineStr"><is><t>x</t></is></c></row>` +
          `<row r="2"><c r="A2"><v>2026-11-03</v></c><c r="B2" t="inlineStr"><is><t>MERCADONA</t></is></c><c r="C2"><v>-1</v></c></row>`,
      ),
    );
    expect(domainError(() => parseXlsxStatement(header)).details).toMatchObject({
      reason: "file_corrupt",
    });
    const data = workbook(
      sheetWith(
        `${HEADER}<row r="2"><c r="A2"><v>2026-11-03</v></c><c r="B2" t="inlineStr"><is><t>MERCADONA</t></is></c><c r="C2"><v>-1</v></c><c r="ZZZZZ2"><v>5</v></c></row>`,
      ),
    );
    expect(domainError(() => extractXlsxText(data)).details).toMatchObject({
      reason: "file_corrupt",
    });
  });

  it("rejects 50k unclosed row/cell tags quickly instead of backtracking quadratically", () => {
    const unclosedRows = workbook(
      sheetWith("<row>".repeat(50_000)),
    );
    const startedRows = performance.now();
    expect(domainError(() => parseXlsxStatement(unclosedRows)).details).toMatchObject({
      reason: "file_corrupt",
    });
    expect(performance.now() - startedRows).toBeLessThan(2000);

    const unclosedCells = workbook(
      sheetWith(`<row r="1">${"<c>".repeat(50_000)}</row>`),
    );
    const startedCells = performance.now();
    expect(domainError(() => extractXlsxText(unclosedCells)).details).toMatchObject({
      reason: "file_corrupt",
    });
    expect(performance.now() - startedCells).toBeLessThan(2000);
  });

  it("caps giant cells and extractXlsxText total bytes", () => {
    const giant = "A".repeat(MAX_XLSX_CELL_CHARS + 1);
    const bytes = workbook(
      sheetWith(
        `${HEADER}<row r="2"><c r="A2"><v>2026-11-03</v></c><c r="B2" t="inlineStr"><is><t>${giant}</t></is></c><c r="C2"><v>-1</v></c></row>`,
      ),
    );
    const cellError = domainError(() => parseXlsxStatement(bytes));
    expect(cellError.code).toBe("payload_too_large");
    expect(cellError.details).toMatchObject({ reason: "file_too_large" });

    const shared = workbook(
      sheetWith(
        `${HEADER}<row r="2"><c r="A2"><v>2026-11-03</v></c><c r="B2" t="s"><v>0</v></c><c r="C2"><v>-1</v></c></row>`,
      ),
      `<sst><si><t>${giant}</t></si></sst>`,
    );
    expect(domainError(() => parseXlsxStatement(shared)).details).toMatchObject({
      reason: "file_too_large",
    });

    const smallText = workbook(
      sheetWith(
        `${HEADER}<row r="2"><c r="A2"><v>2026-11-03</v></c><c r="B2" t="inlineStr"><is><t>MERCADONA</t></is></c><c r="C2"><v>-1234</v></c></row>`,
      ),
    );
    const textError = domainError(() => extractXlsxText(smallText, { maxTextBytes: 10 }));
    expect(textError.code).toBe("payload_too_large");
    expect(textError.details).toMatchObject({ reason: "file_too_large", max_bytes: 10 });
  });

  it("rejects workbooks over the non-empty row and cell budgets", () => {
    const manyRows = workbook(
      sheetWith("<row><c><v>1</v></c></row>".repeat(MAX_XLSX_NON_EMPTY_ROWS + 1)),
    );
    const rowError = domainError(() => extractXlsxText(manyRows));
    expect(rowError.code).toBe("payload_too_large");
    expect(rowError.details).toMatchObject({ reason: "file_too_large" });

    const cellsPerRow = "<c><v>1</v></c>".repeat(MAX_XLSX_COLUMNS);
    const manyCells = workbook(
      sheetWith(`<row>${cellsPerRow}</row>`.repeat(Math.ceil(MAX_XLSX_NON_EMPTY_CELLS / MAX_XLSX_COLUMNS) + 1)),
    );
    const cellError = domainError(() => extractXlsxText(manyCells));
    expect(cellError.code).toBe("payload_too_large");
    expect(cellError.details).toMatchObject({ reason: "file_too_large" });
  });

  it("rejects ZIP entries that expand over the entry/total caps", () => {
    const zeros = new Uint8Array(33 * 1024 * 1024);
    const compressed = new Uint8Array(deflateRawSync(Buffer.from(zeros)));
    const overCap = buildZip([
      {
        name: "xl/worksheets/sheet1.xml",
        data: compressed,
        method: 8,
        compressedData: compressed,
        declaredUncompressed: zeros.length,
      },
    ]);
    expect(domainError(() => parseXlsxStatement(overCap)).details).toMatchObject({
      reason: "file_too_large",
    });

    const lyingHeader = buildZip([
      {
        name: "xl/worksheets/sheet1.xml",
        data: compressed,
        method: 8,
        compressedData: compressed,
        // A small declared size cannot hide a 33 MB expansion.
        declaredUncompressed: 10,
      },
    ]);
    expect(domainError(() => parseXlsxStatement(lyingHeader)).details).toMatchObject({
      reason: "file_corrupt",
    });
  });

  it("turns an invalid XML numeric entity into a DomainError, not a RangeError", () => {
    const bytes = workbook(
      sheetWith(
        `${HEADER}<row r="2"><c r="A2"><v>2026-11-03</v></c><c r="B2" t="inlineStr"><is><t>MERCADONA &#x110000;</t></is></c><c r="C2"><v>-1234</v></c></row>`,
      ),
    );
    const error = domainError(() => parseXlsxStatement(bytes));
    expect(error).toBeInstanceOf(DomainError);
    expect(error.details).toMatchObject({ reason: "file_corrupt" });
  });
});
