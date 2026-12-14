import { DomainError } from "@027apps/core/errors.js";
import type { CellValue } from "./cells.js";

/**
 * PDF detection and local text-layer extraction (spec §6.2, task 06).
 *
 * `unpdf` (MIT, with its bundled serverless PDF.js build under Apache-2.0)
 * reads the text layer in memory with no native binary and no network access.
 * A PDF with visible text goes through the same tabular pipeline as CSV/XLSX
 * (per-bank import profiles, metadata, checksum); a PDF without a real text
 * layer (scanned/image or only hidden text) is handed to the vision path.
 * Encrypted PDFs are refused with `pdf_encrypted` and unreadable files with
 * `file_corrupt`. Bytes are copied before PDF.js takes ownership.
 */

const PDF_MAGIC = "%PDF-";
const MAX_IMAGE_SIZE = 16_777_216;

export interface PdfTextExtraction {
  has_text_layer: boolean;
  matrix: CellValue[][];
}

function pdfCorrupt(message = "The statement file is not a readable PDF"): DomainError {
  return new DomainError("validation_failed", message, { reason: "file_corrupt" });
}

function pdfEncrypted(): DomainError {
  return new DomainError(
    "validation_failed",
    "The PDF is password protected",
    {
      reason: "pdf_encrypted",
      hint: "Export the statement without a password and upload it again.",
    },
  );
}

function ascii(bytes: Uint8Array, length: number): string {
  const end = Math.min(length, bytes.length);
  let text = "";
  for (let index = 0; index < end; index += 1) text += String.fromCharCode(bytes[index]!);
  return text;
}

/** Detects the PDF signature in the first 1024 bytes (spec §6.2). */
export function isPdfSignature(bytes: Uint8Array): boolean {
  return ascii(bytes, 1024).includes(PDF_MAGIC);
}

export function isPdfMime(mime: string | null | undefined): boolean {
  return typeof mime === "string" && mime.toLowerCase().split(";")[0]!.trim() === "application/pdf";
}

interface TextLineItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

function buildMatrix(pages: TextLineItem[][]): CellValue[][] {
  const matrix: CellValue[][] = [];
  for (const page of pages) {
    const items = page
      .filter((item) => typeof item.str === "string" && item.str.trim() !== "")
      .sort((left, right) => right.y - left.y || left.x - right.x);
    const lines: Array<{ y: number; items: TextLineItem[] }> = [];
    for (const item of items) {
      const tolerance = Math.max(2, (item.fontSize > 0 ? item.fontSize : 10) * 0.4);
      const line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= tolerance);
      if (line) line.items.push(item);
      else lines.push({ y: item.y, items: [item] });
    }
    lines.sort((left, right) => right.y - left.y);

    for (const line of lines) {
      const ordered = [...line.items].sort((left, right) => left.x - right.x);
      const cells: string[] = [];
      let current = "";
      let currentRight: number | null = null;
      let currentFont = 10;

      for (const item of ordered) {
        const text = item.str;
        if (text.trim() === "") continue;
        const fontSize = item.fontSize > 0 ? item.fontSize : Math.max(item.height, 10);
        if (currentRight === null) {
          current = text;
          currentFont = fontSize;
          currentRight = item.x + item.width;
          continue;
        }
        const gap = item.x - currentRight;
        const cellGap = Math.max(currentFont, fontSize) * 1.5;
        if (gap > cellGap) {
          cells.push(current.trim());
          current = text;
        } else {
          const needsSpace = gap > fontSize * 0.15 && !current.endsWith(" ") && !text.startsWith(" ");
          current += (needsSpace ? " " : "") + text;
        }
        currentRight = item.x + item.width;
        currentFont = fontSize;
      }
      if (current.trim() !== "") cells.push(current.trim());
      if (cells.some((cell) => cell !== "")) matrix.push(cells);
    }
  }
  return matrix;
}

export interface PdfTextOptions {
  maxPages?: number;
}

/**
 * Reads the text layer in memory. Returns `has_text_layer: false` when the
 * document has no visible text (scanned/image or only hidden OCR text); the
 * caller then sends the original bytes to the AI connector.
 */
export async function extractPdfText(
  bytes: Uint8Array,
  options: PdfTextOptions = {},
): Promise<PdfTextExtraction> {
  const maxPages = options.maxPages ?? 60;
  let unpdf: typeof import("unpdf");
  try {
    unpdf = await import("unpdf");
  } catch {
    throw new DomainError("internal", "The PDF reader is not available", {
      reason: "pdf_reader_unavailable",
    });
  }

  let pdf: Awaited<ReturnType<typeof unpdf.getDocumentProxy>>;
  try {
    pdf = await unpdf.getDocumentProxy(bytes.slice(), {
      verbosity: 0,
      maxImageSize: MAX_IMAGE_SIZE,
    });
  } catch (error) {
    const name = error && typeof error === "object" ? (error as { name?: unknown }).name : null;
    if (name === "PasswordException") throw pdfEncrypted();
    throw pdfCorrupt();
  }

  try {
    const totalPages = pdf.numPages;
    if (!Number.isFinite(totalPages) || totalPages < 1) throw pdfCorrupt();
    if (totalPages > maxPages) {
      throw new DomainError("validation_failed", "The PDF has too many pages", {
        reason: "parser_error",
        hint: `The statement has ${totalPages} pages and the limit is ${maxPages}.`,
        max_pages: maxPages,
        total_pages: totalPages,
      });
    }
    const pages = Array.from({ length: totalPages }, (_, index) => index + 1);
    const inspection = await unpdf.inspectPages(pdf, { pages });
    const visibleCharacters = inspection.pages.reduce(
      (total, page) => total + Math.max(0, page.textLength - page.invisibleTextLength),
      0,
    );
    if (visibleCharacters === 0) return { has_text_layer: false, matrix: [] };

    const extracted = await unpdf.extractTextItems(pdf, { pages });
    const matrix = buildMatrix(extracted.items as TextLineItem[][]);
    if (matrix.length === 0) return { has_text_layer: false, matrix: [] };
    return { has_text_layer: true, matrix };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw pdfCorrupt();
  } finally {
    try {
      await pdf.loadingTask.destroy();
    } catch {
      // Best-effort cleanup; the parser's result or error is already settled.
    }
  }
}
