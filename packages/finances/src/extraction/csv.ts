import { DomainError } from "@027apps/core/errors.js";
import type { CellValue } from "./cells";
import { parseMatrix } from "./matrix";
import { locateHeader, type HeaderLocation } from "./profile";
import type { ImportProfile, ParsedStatement } from "./types";

const DELIMITERS = [";", ",", "\t"] as const;
type CsvDelimiter = (typeof DELIMITERS)[number];

export const MAX_CSV_ROWS = 50_000;
export const MAX_CSV_COLUMNS = 1_000;
export const MAX_CSV_CELL_CHARS = 10_000;
export const MAX_CSV_TOTAL_CELLS = 200_000;
const DELIMITER_SAMPLE_CHARS = 64 * 1024;

export interface CsvParseLimits {
  maxRows?: number;
  maxColumns?: number;
  maxCellChars?: number;
  maxTotalCells?: number;
}

export interface CsvParseOptions {
  profile?: ImportProfile | null;
}

export interface DecodedCsvText {
  text: string;
  encoding: "utf-8" | "utf-8-bom" | "windows-1252";
}

function corrupt(): DomainError {
  return new DomainError("validation_failed", "The statement file is not a readable text file", {
    reason: "file_corrupt",
  });
}

function tooLarge(limit: string, max: number): DomainError {
  return new DomainError("payload_too_large", "The statement is larger than the allowed size", {
    reason: "file_too_large",
    limit,
    max,
  });
}

/**
 * Decodes a CSV byte stream: UTF-8 with or without BOM, otherwise Windows-1252
 * (the encoding Spanish bank exports still use). NUL bytes mean binary content.
 */
export function decodeCsvText(bytes: Uint8Array): DecodedCsvText {
  for (const byte of bytes) {
    if (byte === 0) throw corrupt();
  }
  const hasBom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const body = hasBom ? bytes.subarray(3) : bytes;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(body);
    return { text, encoding: hasBom ? "utf-8-bom" : "utf-8" };
  } catch {
    const text = new TextDecoder("windows-1252").decode(body);
    return { text, encoding: "windows-1252" };
  }
}

/** RFC 4180-style reader: quoted cells, doubled quotes and embedded newlines. */
export function splitCsvRows(
  text: string,
  delimiter: CsvDelimiter,
  limits: CsvParseLimits = {},
): string[][] {
  const maxRows = limits.maxRows ?? MAX_CSV_ROWS;
  const maxColumns = limits.maxColumns ?? MAX_CSV_COLUMNS;
  const maxCellChars = limits.maxCellChars ?? MAX_CSV_CELL_CHARS;
  const maxTotalCells = limits.maxTotalCells ?? MAX_CSV_TOTAL_CELLS;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let cellWasQuoted = false;
  let totalCells = 0;

  const appendChar = (char: string) => {
    cell += char;
    if (cell.length > maxCellChars) throw tooLarge("cell_chars", maxCellChars);
  };
  const pushCell = () => {
    if (row.length + 1 > maxColumns) throw tooLarge("columns", maxColumns);
    totalCells += 1;
    if (totalCells > maxTotalCells) throw tooLarge("total_cells", maxTotalCells);
    row.push(cell.trim());
    cell = "";
    cellWasQuoted = false;
  };
  const pushRow = () => {
    pushCell();
    rows.push(row);
    row = [];
    if (rows.length > maxRows) throw tooLarge("rows", maxRows);
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          appendChar('"');
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        appendChar(char);
      }
      continue;
    }
    if (char === '"' && cell.trim() === "") {
      quoted = true;
      cellWasQuoted = true;
      cell = "";
    } else if (char === delimiter) {
      pushCell();
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      if (cell !== "" || row.length > 0 || cellWasQuoted) pushRow();
    } else {
      appendChar(char);
    }
  }
  if (cell !== "" || row.length > 0 || cellWasQuoted) pushRow();
  return rows;
}

function columnScore(location: HeaderLocation): number {
  const map = location.map;
  let score = 3;
  if (map.balance !== undefined) score += 1;
  if (map.currency !== undefined) score += 1;
  return score;
}

/** Delimiter choice only needs a bounded prefix: headers live before the data. */
function delimiterSample(text: string): string {
  if (text.length <= DELIMITER_SAMPLE_CHARS) return text;
  const slice = text.slice(0, DELIMITER_SAMPLE_CHARS);
  const lastBreak = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf("\r"));
  return lastBreak > 0 ? slice.slice(0, lastBreak + 1) : slice;
}

function chooseDelimiter(
  text: string,
  storedProfile: ImportProfile | null,
): { matrix: CellValue[][]; delimiter: CsvDelimiter } {
  const sample = delimiterSample(text);
  let best: { delimiter: CsvDelimiter; score: number } | null = null;
  let bestError: DomainError | null = null;
  for (const delimiter of DELIMITERS) {
    let matrix: string[][];
    try {
      matrix = splitCsvRows(sample, delimiter);
    } catch (error) {
      if (error instanceof DomainError && error.details?.reason === "file_too_large") throw error;
      if (!(error instanceof DomainError)) throw error;
      const missing = Array.isArray(error.details?.missing_columns)
        ? error.details.missing_columns.length
        : Number.MAX_SAFE_INTEGER;
      const currentMissing = Array.isArray(bestError?.details?.missing_columns)
        ? bestError.details.missing_columns.length
        : Number.MAX_SAFE_INTEGER;
      if (!bestError || missing < currentMissing) bestError = error;
      continue;
    }
    try {
      const location = locateHeader(matrix, storedProfile);
      if (!location) continue;
      const score = columnScore(location);
      if (!best || score > best.score) best = { delimiter, score };
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      if (error.details?.reason === "file_too_large") throw error;
      const missing = Array.isArray(error.details?.missing_columns)
        ? error.details.missing_columns.length
        : Number.MAX_SAFE_INTEGER;
      const currentMissing = Array.isArray(bestError?.details?.missing_columns)
        ? bestError.details.missing_columns.length
        : Number.MAX_SAFE_INTEGER;
      if (!bestError || missing < currentMissing) bestError = error;
    }
  }
  if (best) {
    // Parse the whole file once, with the caps applied to the real input.
    return {
      matrix: splitCsvRows(text, best.delimiter),
      delimiter: best.delimiter,
    };
  }
  if (bestError) throw bestError;
  throw new DomainError("validation_failed", "Could not recognise the statement layout", {
    reason: "parser_error",
    hint:
      "Could not recognise the statement columns. Expected a header row with a date, a concept " +
      "and an amount (or debit and credit columns); map the columns manually in the bank " +
      "account's import profile.",
  });
}

export function parseCsvStatement(
  bytes: Uint8Array,
  options: CsvParseOptions = {},
): ParsedStatement {
  const decoded = decodeCsvText(bytes);
  const storedProfile = options.profile ?? null;
  const { matrix, delimiter } = chooseDelimiter(decoded.text, storedProfile);
  return parseMatrix({
    matrix,
    format: "csv",
    delimiter,
    encoding: decoded.encoding,
    storedProfile,
  });
}
