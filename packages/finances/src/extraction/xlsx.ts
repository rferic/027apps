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
 * few elements this parser needs are read with strict, non-executing scans.
 * No workbook code, macro or external link is evaluated and nothing is written
 * to disk. The first visible worksheet wins; hidden sheets and empty rows are
 * ignored. Date cells stored as Excel serial numbers become ISO calendar days.
 */

const MAX_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 64 * 1024 * 1024;
const DEFAULT_MAX_TEXT_BYTES = 4 * 1024 * 1024;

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
    const name = buffer.toString("utf8", pointer + 46, pointer + 46 + nameLength);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw corrupt("The workbook uses an unsupported ZIP64 entry");
    }
    entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    pointer += 46 + nameLength + extraLength + commentLength;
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
    if (end > buffer.length) throw corrupt();
    const raw = buffer.subarray(start, end);

    if (entry.uncompressedSize > MAX_ENTRY_BYTES) {
      throw corrupt("The workbook expands beyond the allowed size");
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
      throw corrupt("The workbook expands beyond the allowed size");
    }
    totalBytes += data.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw corrupt("The workbook expands beyond the allowed size");
    }
    files.set(entry.name, data);
  }
  return files;
}

function decodeXml(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  const pattern = /([A-Za-z_:][\w:.-]*)="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(tag)) !== null) result[match[1]!] = decodeXml(match[2]!);
  return result;
}

function collectText(xml: string): string {
  const withoutPhonetics = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/gi, "");
  const parts: string[] = [];
  const pattern = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(withoutPhonetics)) !== null) parts.push(decodeXml(match[1]!));
  return parts.join("");
}

function readSharedStrings(files: Map<string, Uint8Array>, path: string | null): string[] {
  if (!path) return [];
  const data = files.get(path);
  if (!data) return [];
  const xml = new TextDecoder("utf-8").decode(data).replace(/^\uFEFF/, "");
  const strings: string[] = [];
  const pattern = /<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    strings.push(match[1] ? collectText(match[1]) : "");
  }
  return strings;
}

function columnIndex(reference: string): number | null {
  const letters = /^([A-Z]+)/i.exec(reference)?.[1];
  if (!letters) return null;
  let index = 0;
  for (const letter of letters.toUpperCase()) {
    index = index * 26 + (letter.charCodeAt(0) - 64);
  }
  return index - 1;
}

function cellValue(attrs: Record<string, string>, inner: string, shared: string[]): CellValue {
  const type = attrs.t;
  const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
  if (type === "inlineStr") return collectText(inner);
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

function sheetMatrix(xml: string, shared: string[]): CellValue[][] {
  const matrix: CellValue[][] = [];
  const rowPattern = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  let rowMatch: RegExpExecArray | null;
  let sequential = 0;
  while ((rowMatch = rowPattern.exec(xml)) !== null) {
    const rowAttrs = attributes(rowMatch[1] ?? "");
    const rowIndex = rowAttrs.r ? Number(rowAttrs.r) - 1 : sequential;
    sequential = Number.isFinite(rowIndex) ? rowIndex + 1 : sequential + 1;
    if (!Number.isInteger(rowIndex) || rowIndex < 0) continue;
    const cells: CellValue[] = [];
    const body = rowMatch[2] ?? "";
    const cellPattern = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    let sequentialColumn = 0;
    while ((cellMatch = cellPattern.exec(body)) !== null) {
      const cellAttrs = attributes(cellMatch[1] ?? "");
      const column = cellAttrs.r ? columnIndex(cellAttrs.r) : sequentialColumn;
      if (column === null) continue;
      sequentialColumn = column + 1;
      cells[column] = cellValue(cellAttrs, cellMatch[2] ?? "", shared);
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
  const relationshipPattern = /<Relationship\b([^>]*?)\/?>/g;
  let relationshipMatch: RegExpExecArray | null;
  while ((relationshipMatch = relationshipPattern.exec(rels)) !== null) {
    const attrs = attributes(relationshipMatch[1] ?? "");
    if (attrs.Id && attrs.Target) {
      relationships.set(attrs.Id, { target: attrs.Target, type: attrs.Type ?? "" });
    }
  }

  const sheetPaths: string[] = [];
  const sheetPattern = /<sheet\b([^>]*?)\/?>/g;
  let sheetMatch: RegExpExecArray | null;
  while ((sheetMatch = sheetPattern.exec(workbook)) !== null) {
    const attrs = attributes(sheetMatch[1] ?? "");
    if (attrs.state === "hidden" || attrs.state === "veryHidden") continue;
    const id = attrs["r:id"];
    const relationship = id ? relationships.get(id) : undefined;
    if (!relationship || !relationship.type.endsWith("/worksheet")) continue;
    sheetPaths.push(resolvePart(relationship.target));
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

  const date1904 = /<workbookPr\b[^>]*\bdate1904="(?:1|true)"/i.test(workbook);
  return { sheetPaths, sharedPath, date1904 };
}

/**
 * Converts the visible worksheets into tabular text (TSV) for the AI fallback.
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
        cells.push(text.replace(/[\t\r\n]+/g, " ").trim());
      }
      while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
      if (cells.length === 0) continue;
      const line = cells.join("\t");
      totalBytes += Buffer.byteLength(line, "utf8") + 1;
      if (totalBytes > maxTextBytes) {
        throw new DomainError("payload_too_large", "The statement is larger than the allowed size", {
          reason: "file_too_large",
          max_bytes: maxTextBytes,
        });
      }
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
