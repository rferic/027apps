import { DomainError } from "@027apps/core/errors.js";
import type { CellValue } from "./cells";

/**
 * PDF detection and local text-layer extraction (spec §6.2, task 06).
 *
 * `unpdf` (MIT, with its bundled serverless PDF.js build under Apache-2.0)
 * reads the text layer in memory with no native binary and no network access.
 * A PDF with visible text goes through the same tabular pipeline as CSV/XLSX
 * (per-bank import profiles, metadata, checksum); without a real text layer
 * (scanned/image or only hidden text) only AI extraction can read it.
 * Encrypted PDFs are refused with `pdf_encrypted` and unreadable files with
 * `file_corrupt`. Bytes are copied before PDF.js takes ownership.
 *
 * Every page is read once (`getTextContent`) and its text items are bounded
 * before line grouping: a statement cannot allocate an unbounded item list or
 * make the grouping quadratic.
 */

const PDF_MAGIC = "%PDF-";
const MAX_IMAGE_SIZE = 16_777_216;

export const MAX_PDF_ITEMS_PER_PAGE = 5_000;
export const MAX_PDF_ITEMS_TOTAL = 50_000;
export const MAX_PDF_CHARS_PER_PAGE = 250_000;
export const MAX_PDF_CHARS_TOTAL = 1_000_000;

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

function pdfTooLarge(message: string, details: Record<string, unknown>): DomainError {
  return new DomainError("payload_too_large", message, {
    reason: "file_too_large",
    ...details,
  });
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

function finiteOr(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function buildMatrix(pages: TextLineItem[][]): CellValue[][] {
  const matrix: CellValue[][] = [];
  for (const page of pages) {
    const items = page
      .filter((item) => typeof item.str === "string" && item.str.trim() !== "")
      .sort((left, right) => right.y - left.y || left.x - right.x);
    // Items are sorted by y, so the only line an item can join is the last
    // one: grouping is O(n log n) (the sort) instead of scanning every line.
    const lines: Array<{ y: number; items: TextLineItem[] }> = [];
    for (const item of items) {
      const tolerance = Math.max(2, (item.fontSize > 0 ? item.fontSize : 10) * 0.4);
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - item.y) <= tolerance) {
        last.items.push(item);
      } else {
        lines.push({ y: item.y, items: [item] });
      }
    }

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
 * document has no text (scanned/image or an empty text layer); the caller then
 * sends the original bytes to the AI connector.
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

    const pages: TextLineItem[][] = [];
    let totalItems = 0;
    let totalChars = 0;
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      let content: { items?: unknown[] };
      try {
        content = (await page.getTextContent()) as { items?: unknown[] };
      } finally {
        page.cleanup();
      }
      const rawItems = Array.isArray(content.items) ? content.items : [];
      const pageItems: TextLineItem[] = [];
      let pageChars = 0;
      for (const raw of rawItems) {
        if (typeof raw !== "object" || raw === null) continue;
        const item = raw as {
          str?: unknown;
          transform?: unknown;
          width?: unknown;
          height?: unknown;
        };
        if (typeof item.str !== "string" || item.str.trim() === "") continue;
        pageChars += item.str.length;
        totalChars += item.str.length;
        if (pageChars > MAX_PDF_CHARS_PER_PAGE) {
          throw pdfTooLarge("The PDF page has too much text", {
            limit: "chars_per_page",
            max: MAX_PDF_CHARS_PER_PAGE,
          });
        }
        if (totalChars > MAX_PDF_CHARS_TOTAL) {
          throw pdfTooLarge("The PDF has too much text", {
            limit: "chars_total",
            max: MAX_PDF_CHARS_TOTAL,
          });
        }
        pageItems.push({
          str: item.str,
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          fontSize: 0,
        });
        totalItems += 1;
        if (pageItems.length > MAX_PDF_ITEMS_PER_PAGE) {
          throw pdfTooLarge("The PDF page has too many text items", {
            limit: "items_per_page",
            max: MAX_PDF_ITEMS_PER_PAGE,
          });
        }
        if (totalItems > MAX_PDF_ITEMS_TOTAL) {
          throw pdfTooLarge("The PDF has too many text items", {
            limit: "items_total",
            max: MAX_PDF_ITEMS_TOTAL,
          });
        }
        const transform = Array.isArray(item.transform) ? (item.transform as unknown[]) : [];
        const [, , c, d, e, f] = transform;
        pageItems[pageItems.length - 1] = {
          str: item.str,
          x: finiteOr(e),
          y: finiteOr(f),
          width: finiteOr(item.width),
          height: finiteOr(item.height),
          fontSize: Math.hypot(finiteOr(c), finiteOr(d)),
        };
      }
      pages.push(pageItems);
    }

    if (totalItems === 0) return { has_text_layer: false, matrix: [] };
    const matrix = buildMatrix(pages);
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
