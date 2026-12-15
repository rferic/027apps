import { DomainError } from "@027apps/core/errors.js";
import { parseCsvStatement } from "./csv";
import { parseXlsxStatement } from "./xlsx";
import type { ImportProfile, ParsedStatement } from "./types";

export interface StatementFile {
  bytes: Uint8Array;
  name?: string | null;
  mime?: string | null;
}

export interface ParseStatementFileOptions {
  profile?: ImportProfile | null;
}

export type TabularFormat = "csv" | "xlsx";

const PDF_SIGNATURE = "%PDF-";
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04] as const;
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((byte, index) => bytes[index] === byte);
}

function ascii(bytes: Uint8Array, length: number): string {
  return new TextDecoder("ascii").decode(bytes.subarray(0, Math.min(length, bytes.length)));
}

function unsupported(message: string, hint: string, extra: Record<string, unknown> = {}): DomainError {
  return new DomainError("validation_failed", message, {
    reason: "unsupported_format",
    hint,
    ...extra,
  });
}

/**
 * Detects a tabular statement by signature (never by name alone): ZIP means
 * XLSX, anything else is treated as CSV text. Empty files, PDFs, legacy .xls
 * and password-protected workbooks fail closed before any parser or AI reads
 * the content.
 */
export function detectTabularFormat(file: StatementFile): TabularFormat {
  const { bytes } = file;
  if (bytes.length === 0) {
    throw new DomainError("validation_failed", "The statement file is empty", {
      reason: "file_corrupt",
    });
  }
  if (ascii(bytes, PDF_SIGNATURE.length) === PDF_SIGNATURE) {
    throw unsupported(
      "PDF statements are not supported by this extraction path",
      "Export the statement as CSV or XLSX and upload it again.",
    );
  }
  if (startsWith(bytes, OLE_SIGNATURE)) {
    throw unsupported(
      "Legacy or password-protected spreadsheet files are not supported",
      "Export the statement as CSV or XLSX (without a password) and upload it again.",
    );
  }
  if (startsWith(bytes, ZIP_SIGNATURE)) return "xlsx";
  return "csv";
}

/**
 * Hands the file to the deterministic tabular parser. The format comes from
 * the signature; a truncated ZIP or unreadable CSV fails as `file_corrupt`.
 * Nothing is written anywhere.
 */
export function parseStatementFile(
  file: StatementFile,
  options: ParseStatementFileOptions = {},
): ParsedStatement {
  const format = detectTabularFormat(file);
  if (format === "xlsx") {
    return parseXlsxStatement(file.bytes, { profile: options.profile ?? null });
  }
  return parseCsvStatement(file.bytes, { profile: options.profile ?? null });
}
