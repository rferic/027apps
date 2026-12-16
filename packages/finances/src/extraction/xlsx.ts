import { posix } from "node:path";
import { inflateRawSync } from "node:zlib";
import { DomainError } from "@027apps/core/errors.js";
import { cellText, excelSerialToIso, type CellValue } from "./cells";
import { parseMatrix } from "./matrix";
import { locateHeader } from "./profile";
import type { ImportProfile, ParsedStatement } from "./types";

/**
 * A small, dependency-free XLSX reader (spec §6.6).
 *
 * An XLSX is a ZIP of XML parts; Node's own zlib inflates the entries and the
 * few elements this parser needs are read with strict, non-executing linear
 * scans over the XML. No workbook code, macro or external link is evaluated
 * and nothing is written to disk. The first visible worksheet wins; hidden
 * sheets and empty rows are ignored. Date cells stored as Excel serial numbers
 * become ISO calendar days.
 *
 * All attacker-controlled dimensions are bounded: row/column references are
 * rejected outside the supported sheet size, non-empty rows/cells and total
 * cells are budgeted, cell text length is capped, and malformed XML fails
 * closed instead of scanning to the end of the part for every opening tag.
 */

const MAX_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 64 * 1024 * 1024;
const DEFAULT_MAX_TEXT_BYTES = 4 * 1024 * 1024;

export const MAX_XLSX_ROWS = 50_000;
export const MAX_XLSX_COLUMNS = 1_000;
export const MAX_XLSX_CELLS = 200_000;
export const MAX_XLSX_NON_EMPTY_ROWS = 20_000;
export const MAX_XLSX_NON_EMPTY_CELLS = 100_000;
export const MAX_XLSX_CELL_CHARS = 10_000;
export const MAX_XLSX_SHEETS = 64;
const MAX_XLSX_SHARED_STRINGS = 200_000;
const MAX_XLSX_RELATIONSHIPS = 1_000;

export interface XlsxParseOptions {
  profile?: ImportProfile | null;
}

export interface XlsxTextOptions {
  maxTextBytes?: number;
}

function corrupt(message = "The statement file is not a readable XLSX workbook"): DomainError {
  return new DomainError("validation_failed", message, { reason: "file_corrupt" });
}

function parserError(message: string, hint: string): DomainError {
  return new DomainError("validation_failed", message, { reason: "parser_error", hint });
}

function tooLarge(
  message: string,
  details: Record<string, unknown> = {},
): DomainError {
  return new DomainError("payload_too_large", message, {
    reason: "file_too_large",
    ...details,
  });
}

interface CentralEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
}

function readZipEntries(bytes: Uint8Array): Map<string, Uint8Array> {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buffer.length < 22) throw corrupt();

  let eocd = -1;
  const stop = Math.max(0, buffer.length - 65_557);
  for (let index = buffer.length - 22; index >= stop; index -= 1) {
    if (buffer.readUInt32LE(index) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw corrupt();

  const total = buffer.readUInt16LE(eocd + 10);
  const directoryOffset = buffer.readUInt32LE(eocd + 16);
  if (total === 0xffff || directoryOffset === 0xffffffff) {
    throw corrupt("The workbook is too large or uses an unsupported ZIP64 layout");
  }

  const entries: CentralEntry[] = [];
  let pointer = directoryOffset;
  for (let entry = 0; entry < total; entry += 1) {
    if (pointer + 46 > buffer.length || buffer.readUInt32LE(pointer) !== 0x02014b50) {
      throw corrupt();
    }
    const method = buffer.readUInt16LE(pointer + 10);
    const compressedSize = buffer.readUInt32LE(pointer + 20);
    const uncompressedSize = buffer.readUInt32LE(pointer + 24);
    const nameLength = buffer.readUInt16LE(pointer + 28);
    const extraLength = buffer.readUInt16LE(pointer + 30);
    const commentLength = buffer.readUInt16LE(pointer + 32);
    const localOffset = buffer.readUInt32LE(pointer + 42);
    const nameEnd = pointer + 46 + nameLength;
    if (
      nameEnd + extraLength + commentLength > buffer.length ||
      nameEnd > buffer.length
    ) {
      throw corrupt();
    }
    const name = buffer.toString("utf8", pointer + 46, nameEnd);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw corrupt("The workbook uses an unsupported ZIP64 entry");
    }
    entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    pointer = nameEnd + extraLength + commentLength;
  }

  const files = new Map<string, Uint8Array>();
  let totalBytes = 0;
  for (const entry of entries) {
    if (entry.localOffset + 30 > buffer.length) throw corrupt();
    if (buffer.readUInt32LE(entry.localOffset) !== 0x04034b50) throw corrupt();
    const nameLength = buffer.readUInt16LE(entry.localOffset + 26);
    const extraLength = buffer.readUInt16LE(entry.localOffset + 28);
    const start = entry.localOffset + 30 + nameLength + extraLength;
    const end = start + entry.compressedSize;
    if (start > buffer.length || end > buffer.length) throw corrupt();
    const raw = buffer.subarray(start, end);

    if (entry.uncompressedSize > MAX_ENTRY_BYTES) {
      throw tooLarge("The workbook expands beyond the allowed size", {
        max_bytes: MAX_ENTRY_BYTES,
      });
    }
    let data: Uint8Array;
    if (entry.method === 0) {
      data = raw;
    } else if (entry.method === 8) {
      try {
        data = inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_BYTES });
      } catch {
        throw corrupt();
      }
    } else {
      throw corrupt("The workbook uses an unsupported compression method");
    }
    if (data.length > MAX_ENTRY_BYTES) {
      throw tooLarge("The workbook expands beyond the allowed size", {
        max_bytes: MAX_ENTRY_BYTES,
      });
    }
    totalBytes += data.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw tooLarge("The workbook expands beyond the allowed size", {
        max_bytes: MAX_TOTAL_BYTES,
      });
    }
    files.set(entry.name, data);
  }
  return files;
}

function invalidCharacterReference(): DomainError {
  return corrupt("The workbook contains an invalid XML character reference");
}

function decodeXml(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        throw invalidCharacterReference();
      }
      return String.fromCodePoint(code);
    })
    .replace(/&#(\d+);/g, (_, decimal: string) => {
      const code = Number.parseInt(decimal, 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        throw invalidCharacterReference();
      }
      return String.fromCodePoint(code);
    })
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function isXmlSpace(char: string): boolean {
  return char === " " || char === "\t" || char === "\n" || char === "\r";
}

function isNameChar(char: string): boolean {
  return /[A-Za-z0-9_:.\-]/.test(char);
}

function isTagBoundary(char: string | undefined): boolean {
  return char === undefined || char === ">" || char === "/" || isXmlSpace(char);
}

/** Finds the next opening `<name` tag (never its `</name>` closing tag). */
function findTag(xml: string, from: number, name: string): number {
  const token = `<${name}`;
  let index = xml.indexOf(token, from);
  while (index >= 0) {
    if (isTagBoundary(xml[index + token.length])) return index;
    index = xml.indexOf(token, index + token.length);
  }
  return -1;
}

interface XmlTag {
  name: string;
  attrs: Record<string, string>;
  selfClosing: boolean;
  end: number;
}

function parseAttributes(text: string): Record<string, string> {
  const attrs = Object.create(null) as Record<string, string>;
  let index = 0;
  while (index < text.length) {
    while (index < text.length && isXmlSpace(text[index]!)) index += 1;
    if (index >= text.length) break;
    const nameStart = index;
    while (
      index < text.length &&
      text[index] !== "=" &&
      !isXmlSpace(text[index]!)
    ) {
      index += 1;
    }
    const name = text.slice(nameStart, index);
    while (index < text.length && isXmlSpace(text[index]!)) index += 1;
    if (text[index] !== "=") {
      if (name !== "") attrs[name] = "";
      continue;
    }
    index += 1;
    while (index < text.length && isXmlSpace(text[index]!)) index += 1;
    const quote = text[index];
    if (quote !== '"' && quote !== "'") {
      const valueStart = index;
      while (index < text.length && !isXmlSpace(text[index]!)) index += 1;
      if (name !== "") attrs[name] = decodeXml(text.slice(valueStart, index));
      continue;
    }
    index += 1;
    const valueEnd = text.indexOf(quote, index);
    if (valueEnd < 0) throw corrupt("The workbook has malformed XML attributes");
    if (name !== "") attrs[name] = decodeXml(text.slice(index, valueEnd));
    index = valueEnd + 1;
  }
  return attrs;
}

function readTagAt(xml: string, ltIndex: number): XmlTag {
  if (xml[ltIndex] !== "<") throw corrupt("The workbook has malformed XML");
  let index = ltIndex + 1;
  const nameStart = index;
  while (index < xml.length && isNameChar(xml[index]!)) index += 1;
  const name = xml.slice(nameStart, index);
  if (name === "") throw corrupt("The workbook has malformed XML");
  let quote: string | null = null;
  let end = -1;
  for (; index < xml.length; index += 1) {
    const char = xml[index]!;
    if (quote !== null) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      end = index;
      break;
    }
  }
  if (end < 0) throw corrupt("The workbook has malformed XML");
  const raw = xml.slice(nameStart + name.length, end);
  const trimmed = raw.trimEnd();
  const selfClosing = trimmed.endsWith("/");
  const attrText = selfClosing ? trimmed.slice(0, -1) : raw;
  return { name, attrs: parseAttributes(attrText), selfClosing, end: end + 1 };
}

/** Finds the matching `</name>` after `from`; a missing close is malformed, never rescanned. */
function closingTagEnd(xml: string, name: string, from: number): number {
  const close = xml.indexOf(`</${name}>`, from);
  if (close < 0) throw corrupt("The workbook has malformed worksheet XML");
  return close;
}

function tagContent(xml: string, name: string): string | undefined {
  const lt = findTag(xml, 0, name);
  if (lt < 0) return undefined;
  const tag = readTagAt(xml, lt);
  if (tag.selfClosing) return "";
  const close = closingTagEnd(xml, name, tag.end);
  return xml.slice(tag.end, close);
}

function collectText(xml: string, maxChars: number = MAX_XLSX_CELL_CHARS): string {
  const parts: string[] = [];
  let length = 0;
  let index = 0;
  while (index < xml.length) {
    const lt = xml.indexOf("<", index);
    if (lt < 0) break;
    const next = xml[lt + 1];
    if (next === "/") {
      const gt = xml.indexOf(">", lt + 2);
      if (gt < 0) throw corrupt("The workbook has malformed XML");
      index = gt + 1;
      continue;
    }
    if (next === "?" || next === "!") {
      const gt = xml.indexOf(">", lt + 2);
      if (gt < 0) throw corrupt("The workbook has malformed XML");
      index = gt + 1;
      continue;
    }
    const tag = readTagAt(xml, lt);
    if (tag.name === "rPh") {
      if (tag.selfClosing) {
        index = tag.end;
      } else {
        const close = closingTagEnd(xml, "rPh", tag.end);
        index = close + "</rPh>".length;
      }
      continue;
    }
    if (tag.name === "t") {
      if (tag.selfClosing) {
        index = tag.end;
        continue;
      }
      const close = closingTagEnd(xml, "t", tag.end);
      const text = decodeXml(xml.slice(tag.end, close));
      length += text.length;
      if (length > maxChars) {
        throw tooLarge("A workbook cell is larger than the allowed size", {
          max_chars: maxChars,
        });
      }
      parts.push(text);
      index = close + "</t>".length;
      continue;
    }
    index = tag.end;
  }
  return parts.join("");
}

function readSharedStrings(files: Map<string, Uint8Array>, path: string | null): string[] {
  if (!path) return [];
  const data = files.get(path);
  if (!data) return [];
  const xml = new TextDecoder("utf-8").decode(data).replace(/^\uFEFF/, "");
  const strings: string[] = [];
  let index = 0;
  while (index < xml.length) {
    const lt = findTag(xml, index, "si");
    if (lt < 0) break;
    const tag = readTagAt(xml, lt);
    if (tag.selfClosing) {
      strings.push("");
      index = tag.end;
    } else {
      const close = closingTagEnd(xml, "si", tag.end);
      strings.push(collectText(xml.slice(tag.end, close)));
      index = close + "</si>".length;
    }
    if (strings.length > MAX_XLSX_SHARED_STRINGS) {
      throw tooLarge("The workbook has too many shared strings", {
        max_items: MAX_XLSX_SHARED_STRINGS,
      });
    }
  }
  return strings;
}

/** Column index from A1 reference; rejects outside the supported sheet width. */
function columnIndex(reference: string): number | null {
  const letters = /^([A-Z]+)/i.exec(reference)?.[1];
  if (!letters) return null;
  let index = 0;
  for (const letter of letters.toUpperCase()) {
    index = index * 26 + (letter.charCodeAt(0) - 64);
    if (index > MAX_XLSX_COLUMNS) {
      throw corrupt("The workbook references a column outside the supported range");
    }
  }
  return index - 1;
}

function cellValue(attrs: Record<string, string>, inner: string, shared: string[]): CellValue {
  const type = attrs.t;
  if (type === "inlineStr") return collectText(inner);
  const raw = tagContent(inner, "v");
  if (raw !== undefined && raw.length > MAX_XLSX_CELL_CHARS) {
    throw tooLarge("A workbook cell is larger than the allowed size", {
      max_chars: MAX_XLSX_CELL_CHARS,
    });
  }
  if (type === "s") {
    if (raw === undefined) return null;
    return shared[Number(raw)] ?? null;
  }
  if (type === "str") return raw === undefined ? null : decodeXml(raw);
  if (type === "d") return raw === undefined ? null : decodeXml(raw);
  if (type === "b") return raw === "1" || raw === "true";
  if (raw === undefined) return null;
  const text = decodeXml(raw).trim();
  if (text === "") return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : text;
}

function isNonEmptyCell(value: CellValue): boolean {
  return cellText(value).trim() !== "";
}

function sheetMatrix(xml: string, shared: string[]): CellValue[][] {
  const matrix: CellValue[][] = [];
  let rowIndexSequential = 0;
  let cellsSeen = 0;
  let nonEmptyRows = 0;
  let nonEmptyCells = 0;
  let index = 0;
  while (index < xml.length) {
    const rowLt = findTag(xml, index, "row");
    if (rowLt < 0) break;
    const rowTag = readTagAt(xml, rowLt);
    let body = "";
    if (rowTag.selfClosing) {
      index = rowTag.end;
    } else {
      const close = closingTagEnd(xml, "row", rowTag.end);
      body = xml.slice(rowTag.end, close);
      index = close + "</row>".length;
    }
    let rowIndex: number;
    if (rowTag.attrs.r !== undefined) {
      const parsedRow = Number(rowTag.attrs.r);
      if (!Number.isInteger(parsedRow) || parsedRow < 1 || parsedRow > MAX_XLSX_ROWS) {
        throw corrupt("The workbook references a row outside the supported range");
      }
      rowIndex = parsedRow - 1;
      rowIndexSequential = rowIndex + 1;
    } else {
      rowIndex = rowIndexSequential;
      rowIndexSequential += 1;
      if (rowIndex >= MAX_XLSX_ROWS) {
        throw corrupt("The workbook references a row outside the supported range");
      }
    }

    const cells: CellValue[] = [];
    let columnSequential = 0;
    let cellIndex = 0;
    let rowHasValue = false;
    while (cellIndex < body.length) {
      const cellLt = findTag(body, cellIndex, "c");
      if (cellLt < 0) break;
      const cellTag = readTagAt(body, cellLt);
      let inner = "";
      if (cellTag.selfClosing) {
        cellIndex = cellTag.end;
      } else {
        const close = closingTagEnd(body, "c", cellTag.end);
        inner = body.slice(cellTag.end, close);
        cellIndex = close + "</c>".length;
      }
      let column: number | null;
      if (cellTag.attrs.r !== undefined) {
        column = columnIndex(cellTag.attrs.r);
        if (column === null) throw corrupt("The workbook has an invalid cell reference");
      } else {
        column = columnSequential;
      }
      if (column < 0 || column >= MAX_XLSX_COLUMNS) {
        throw corrupt("The workbook references a column outside the supported range");
      }
      columnSequential = column + 1;
      cellsSeen += 1;
      if (cellsSeen > MAX_XLSX_CELLS) {
        throw tooLarge("The workbook has too many cells", { max_items: MAX_XLSX_CELLS });
      }
      const value = cellValue(cellTag.attrs, inner, shared);
      cells[column] = value;
      if (isNonEmptyCell(value)) {
        rowHasValue = true;
        nonEmptyCells += 1;
        if (nonEmptyCells > MAX_XLSX_NON_EMPTY_CELLS) {
          throw tooLarge("The workbook has too many non-empty cells", {
            max_items: MAX_XLSX_NON_EMPTY_CELLS,
          });
        }
      }
    }
    if (rowHasValue) {
      nonEmptyRows += 1;
      if (nonEmptyRows > MAX_XLSX_NON_EMPTY_ROWS) {
        throw tooLarge("The workbook has too many non-empty rows", {
          max_items: MAX_XLSX_NON_EMPTY_ROWS,
        });
      }
    }
    matrix[rowIndex] = cells;
  }
  return matrix;
}

function resolvePart(target: string): string {
  const raw = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const normalized = posix.normalize(raw);
  if (normalized.startsWith("../") || normalized.includes("/../")) throw corrupt();
  return normalized;
}

function workbookParts(files: Map<string, Uint8Array>): {
  sheetPaths: string[];
  sharedPath: string | null;
  date1904: boolean;
} {
  const workbookData = files.get("xl/workbook.xml");
  const relsData = files.get("xl/_rels/workbook.xml.rels");
  if (!workbookData || !relsData) throw corrupt("The workbook is missing its main parts");
  const workbook = new TextDecoder("utf-8").decode(workbookData).replace(/^\uFEFF/, "");
  const rels = new TextDecoder("utf-8").decode(relsData).replace(/^\uFEFF/, "");

  const relationships = new Map<string, { target: string; type: string }>();
  let relIndex = 0;
  while (relIndex < rels.length) {
    const lt = findTag(rels, relIndex, "Relationship");
    if (lt < 0) break;
    const tag = readTagAt(rels, lt);
    if (tag.attrs.Id && tag.attrs.Target) {
      relationships.set(tag.attrs.Id, {
        target: tag.attrs.Target,
        type: tag.attrs.Type ?? "",
      });
      if (relationships.size > MAX_XLSX_RELATIONSHIPS) {
        throw tooLarge("The workbook has too many relationships", {
          max_items: MAX_XLSX_RELATIONSHIPS,
        });
      }
    }
    relIndex = tag.end;
  }

  const sheetPaths: string[] = [];
  let sheetIndex = 0;
  while (sheetIndex < workbook.length) {
    const lt = findTag(workbook, sheetIndex, "sheet");
    if (lt < 0) break;
    const tag = readTagAt(workbook, lt);
    sheetIndex = tag.end;
    if (tag.attrs.state === "hidden" || tag.attrs.state === "veryHidden") continue;
    const id = tag.attrs["r:id"];
    const relationship = id ? relationships.get(id) : undefined;
    if (!relationship || !relationship.type.endsWith("/worksheet")) continue;
    sheetPaths.push(resolvePart(relationship.target));
    if (sheetPaths.length > MAX_XLSX_SHEETS) {
      throw tooLarge("The workbook has too many visible worksheets", {
        max_items: MAX_XLSX_SHEETS,
      });
    }
  }
  if (sheetPaths.length === 0) {
    throw parserError(
      "The workbook has no visible worksheet",
      "The XLSX file has no visible worksheet with movements. Unhide the sheet that holds the " +
        "statement and upload it again.",
    );
  }

  let sharedPath: string | null = null;
  for (const relationship of relationships.values()) {
    if (relationship.type.endsWith("/sharedStrings")) {
      sharedPath = resolvePart(relationship.target);
      break;
    }
  }

  let date1904 = false;
  const workbookPrLt = findTag(workbook, 0, "workbookPr");
  if (workbookPrLt >= 0) {
    const workbookPr = readTagAt(workbook, workbookPrLt);
    const flag = workbookPr.attrs.date1904;
    date1904 = flag === "1" || flag?.toLowerCase() === "true";
  }
  return { sheetPaths, sharedPath, date1904 };
}

/**
 * Converts the visible worksheets into tabular text (TSV) for AI extraction.
 * Cells are flattened to one line per row, empty rows and sheets are skipped,
 * and a statement larger than the allowed text size fails closed instead of
 * being truncated.
 */
export function extractXlsxText(bytes: Uint8Array, options: XlsxTextOptions = {}): string {
  const maxTextBytes = options.maxTextBytes ?? DEFAULT_MAX_TEXT_BYTES;
  const files = readZipEntries(bytes);
  const parts = workbookParts(files);
  const shared = readSharedStrings(files, parts.sharedPath);
  const sections: string[] = [];
  let totalBytes = 0;

  for (const sheetPath of parts.sheetPaths) {
    const sheetData = files.get(sheetPath);
    if (!sheetData) continue;
    const sheetXml = new TextDecoder("utf-8").decode(sheetData).replace(/^\uFEFF/, "");
    const matrix = sheetMatrix(sheetXml, shared);
    // When the date column is recognisable, render Excel serial dates as ISO
    // days; an unknown header keeps the raw cell values untouched.
    const located = locateHeader(matrix, null);
    const lines: string[] = [];
    for (let rowIndex = 0; rowIndex < matrix.length; rowIndex += 1) {
      const row = matrix[rowIndex];
      if (!row || row.length === 0) continue;
      const cells: string[] = [];
      for (let column = 0; column < row.length; column += 1) {
        const value = row[column] ?? null;
        const isDate =
          located !== null &&
          located.map.date === column &&
          rowIndex > located.index &&
          typeof value === "number";
        const text =
          isDate && typeof value === "number"
            ? (excelSerialToIso(value, parts.date1904) ?? cellText(value))
            : cellText(value);
        const flat = text.replace(/[\t\r\n]+/g, " ").trim();
        if (flat.length > MAX_XLSX_CELL_CHARS) {
          throw tooLarge("A workbook cell is larger than the allowed size", {
            max_chars: MAX_XLSX_CELL_CHARS,
          });
        }
        cells.push(flat);
      }
      while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
      if (cells.length === 0) continue;
      let lineBytes = cells.length - 1;
      for (const cell of cells) lineBytes += Buffer.byteLength(cell, "utf8");
      if (totalBytes + lineBytes + 1 > maxTextBytes) {
        throw tooLarge("The statement is larger than the allowed size", {
          max_bytes: maxTextBytes,
        });
      }
      const line = cells.join("\t");
      totalBytes += Buffer.byteLength(line, "utf8") + 1;
      lines.push(line);
    }
    if (lines.length > 0) sections.push(lines.join("\n"));
  }

  return sections.join("\n\n");
}

export function parseXlsxStatement(
  bytes: Uint8Array,
  options: XlsxParseOptions = {},
): ParsedStatement {
  const files = readZipEntries(bytes);
  const parts = workbookParts(files);
  const shared = readSharedStrings(files, parts.sharedPath);
  const storedProfile = options.profile ?? null;
  let lastError: DomainError | null = null;

  // "The first sheet with a header" (spec §6.6): a visible summary sheet before
  // the movements is skipped, while hidden sheets are never read at all.
  for (const sheetPath of parts.sheetPaths) {
    const sheetData = files.get(sheetPath);
    if (!sheetData) continue;
    const sheetXml = new TextDecoder("utf-8").decode(sheetData).replace(/^\uFEFF/, "");
    const matrix = sheetMatrix(sheetXml, shared);
    try {
      if (!locateHeader(matrix, storedProfile)) continue;
    } catch (error) {
      if (error instanceof DomainError) {
        lastError = error;
        continue;
      }
      throw error;
    }
    return parseMatrix({
      matrix,
      format: "xlsx",
      delimiter: null,
      encoding: null,
      storedProfile,
      date1904: parts.date1904,
    });
  }

  if (lastError) throw lastError;
  throw parserError(
    "The workbook has no worksheet with a statement header",
    "No visible worksheet has a header row with a date, a concept and an amount (or debit and " +
      "credit columns). Add the header row or upload a CSV with the columns mapped.",
  );
}
