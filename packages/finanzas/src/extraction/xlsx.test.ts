import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import { parseXlsxStatement } from "./xlsx.js";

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
});
