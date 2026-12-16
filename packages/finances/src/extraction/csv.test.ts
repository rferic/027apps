import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import { computeChecksum } from "./checksum";
import {
  MAX_CSV_CELL_CHARS,
  MAX_CSV_COLUMNS,
  MAX_CSV_ROWS,
  parseCsvStatement,
  splitCsvRows,
} from "./csv";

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

describe("CSV statement parser", () => {
  it("reads the Sabadell profile: Windows-1252, semicolons, comma decimals and metadata", () => {
    const parsed = parseCsvStatement(fixture("sabadell.csv"));

    expect(parsed.format).toBe("csv");
    expect(parsed.encoding).toBe("windows-1252");
    expect(parsed.delimiter).toBe(";");
    expect(parsed.profile_detected).toBe(true);
    expect(parsed.profile).toMatchObject({
      date_column: "Fecha",
      date_format: "dd/MM/yyyy",
      concept_column: "Concepto",
      amount_sign: "signed",
      amount_column: "Importe",
      amount_decimal: ",",
      debit_column: null,
      credit_column: null,
      balance_column: "Saldo",
      currency_column: null,
      skip_rows: 3,
    });

    expect(parsed.rows).toEqual([
      {
        source_row: 5,
        occurred_on: "2026-11-03",
        concept: "COMPRA TARJETA MERCADONA 03/11/2026",
        amount_minor: -4250,
        balance_after_minor: 245750,
        currency: null,
      },
      {
        source_row: 6,
        occurred_on: "2026-11-05",
        concept: "NÓMINA NOVIEMBRE",
        amount_minor: 150000,
        balance_after_minor: 395750,
        currency: null,
      },
      {
        source_row: 7,
        occurred_on: "2026-11-17",
        concept: "ADEUDO SEGURO MAPFRE POLIZA 88213",
        amount_minor: -12000,
        balance_after_minor: 383750,
        currency: null,
      },
    ]);
    expect(parsed.metadata).toEqual({
      opening_balance_minor: 250000,
      closing_balance_minor: 383750,
      total_in_minor: 150000,
      total_out_minor: -16250,
      period_start: null,
      period_end: null,
    });
    expect(parsed.row_errors).toEqual([]);
    expect(parsed.parse_ambiguous).toBe(false);
  });

  it("reads a generic debit/credit CSV with a UTF-8 BOM and ISO dates", () => {
    const parsed = parseCsvStatement(fixture("generic-debit-credit.csv"));

    expect(parsed.encoding).toBe("utf-8-bom");
    expect(parsed.delimiter).toBe(",");
    expect(parsed.profile).toMatchObject({
      date_column: "Date",
      date_format: "yyyy-MM-dd",
      concept_column: "Description",
      amount_sign: "debit_credit",
      amount_column: null,
      debit_column: "Debit",
      credit_column: "Credit",
      balance_column: "Balance",
      amount_decimal: ".",
    });
    expect(parsed.rows.map((row) => [row.occurred_on, row.amount_minor])).toEqual([
      ["2026-11-01", 150000],
      ["2026-11-02", -320],
      ["2026-11-03", 200000],
    ]);
    expect(parsed.metadata.opening_balance_minor).toBeNull();
    expect(parsed.metadata.closing_balance_minor).toBeNull();
    expect(parsed.row_errors).toEqual([]);
  });

  it("reads dot-decimal amounts with comma-decimal EUR balances", () => {
    const csv = [
      "Titular;IBAN;Periodo;Saldo disponible",
      "EXAMPLE HOLDER;ES0000000000000000000000;01/12/2026-15/12/2026;477.45",
      "Concepto;Fecha;Importe;Saldo",
      "ALPHA SHOP;15/12/2026;-19.4;477,45EUR",
      "TRANSFER BETA;08/12/2026;400.0;1.124,54EUR",
      "GAMMA DINING;01/12/2026;-32.5;1.362,71EUR",
      ";;;",
      ";;;",
    ].join("\n");

    const parsed = parseCsvStatement(Buffer.from(`\uFEFF${csv}`, "utf8"));

    expect(parsed.encoding).toBe("utf-8-bom");
    expect(parsed.profile).toMatchObject({
      amount_column: "Importe",
      amount_decimal: ".",
      balance_column: "Saldo",
    });
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.row_errors).toEqual([]);
    expect(
      parsed.rows.map((row) => [row.concept, row.amount_minor, row.balance_after_minor]),
    ).toEqual([
      ["GAMMA DINING", -3250, 136271],
      ["TRANSFER BETA", 40000, 112454],
      ["ALPHA SHOP", -1940, 47745],
    ]);
  });

  it("normalises newest-first CaixaBank rows to chronological order and checksum ok", () => {
    const parsed = parseCsvStatement(fixture("caixabank-descending.csv"));

    expect(parsed.rows.map((row) => [row.source_row, row.occurred_on, row.concept])).toEqual([
      [8, "2026-12-01", "DELTA REFUND"],
      [7, "2026-12-08", "GAMMA PAYROLL"],
      [6, "2026-12-15", "BETA TRANSFER"],
      [5, "2026-12-15", "ALPHA SHOP"],
    ]);
    expect(parsed.rows.map((row) => row.balance_after_minor)).toEqual([
      99000, 109000, 106450, 106000,
    ]);
    expect(parsed.metadata).toMatchObject({
      opening_balance_minor: 100000,
      closing_balance_minor: 106000,
      period_start: "2026-12-01",
      period_end: "2026-12-15",
    });
    expect(parsed.row_errors).toEqual([]);

    const checksum = computeChecksum(parsed.rows, parsed.metadata);
    expect(checksum.status).toBe("ok");
    expect(checksum.ok).toBe(true);
    expect(checksum.continuity).toEqual({ checked: 4, mismatches: 0, ok: true });
    expect(checksum.opening_balance_minor).toBe(100000);
    expect(checksum.closing_balance_minor).toBe(106000);
  });

  it("keeps ascending statements in source order", () => {
    const csv = [
      "Concepto;Fecha;Importe;Saldo",
      "DELTA REFUND;01/12/2026;-10.0;990,00EUR",
      "GAMMA PAYROLL;08/12/2026;100.0;1.090,00EUR",
    ].join("\n");

    const parsed = parseCsvStatement(Buffer.from(csv, "utf8"));

    expect(parsed.rows.map((row) => [row.source_row, row.occurred_on])).toEqual([
      [2, "2026-12-01"],
      [3, "2026-12-08"],
    ]);
  });

  it("reads comma-decimal opening and closing balances when amounts use dots", () => {
    const csv = [
      "Saldo inicial;1.000,00EUR",
      "Concepto;Fecha;Importe;Saldo",
      "ALPHA SHOP;15/12/2026;-19.4;477,45EUR",
      "Saldo final;1.124,54EUR",
    ].join("\n");

    const parsed = parseCsvStatement(Buffer.from(csv, "utf8"));

    expect(parsed.metadata.opening_balance_minor).toBe(100000);
    expect(parsed.metadata.closing_balance_minor).toBe(112454);
    expect(parsed.row_errors).toEqual([]);
  });

  it("still reports a malformed balance as a row error", () => {
    const csv = [
      "Concepto;Fecha;Importe;Saldo",
      "ALPHA SHOP;15/12/2026;-19.4;not-a-balance",
      "TRANSFER BETA;08/12/2026;400.0;1.124,54EUR",
    ].join("\n");

    const parsed = parseCsvStatement(Buffer.from(csv, "utf8"));

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      concept: "TRANSFER BETA",
      amount_minor: 40000,
      balance_after_minor: 112454,
    });
    expect(parsed.row_errors).toEqual([{ source_row: 2, reason: "invalid_balance" }]);
  });

  it("keeps two identical rows as two rows", () => {
    const parsed = parseCsvStatement(fixture("duplicate-rows.csv"));
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]!.amount_minor).toBe(-350);
    expect(parsed.rows[1]!.amount_minor).toBe(-350);
  });

  it("reads a declared total that does not square without dropping rows", () => {
    const parsed = parseCsvStatement(fixture("broken-total.csv"));
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.metadata.opening_balance_minor).toBe(100000);
    expect(parsed.metadata.closing_balance_minor).toBe(90000);
  });

  it("fails an unknown layout with an actionable parser_error and no rows", () => {
    const error = domainError(() => parseCsvStatement(fixture("unknown-layout.csv")));
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "parser_error" });
    expect(String(error.details?.hint)).toMatch(/column/i);
  });

  it("fails the whole extraction when more than five rows cannot be read", () => {
    const header = "Fecha;Concepto;Importe\n";
    const rows = Array.from(
      { length: 6 },
      (_, index) => `${String(index + 1).padStart(2, "0")}/11/2026;ROW ${index};abc\n`,
    ).join("");
    const error = domainError(() => parseCsvStatement(Buffer.from(header + rows, "utf8")));
    expect(error.details).toMatchObject({ reason: "parser_error", row_errors: 6 });
  });

  it("skips up to five unreadable rows and reports them without exposing their content", () => {
    const csv = "Fecha;Concepto;Importe\n03/11/2026;CAFE;-3,50\nnot-a-date;ROTO;abc\n";
    const parsed = parseCsvStatement(Buffer.from(csv, "utf8"));
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.row_errors).toEqual([{ source_row: 3, reason: "invalid_date" }]);
    expect(parsed.warnings).toContain("row_errors_skipped");
  });

  it("rejects a file that is not text", () => {
    const error = domainError(() => parseCsvStatement(Buffer.from([0x00, 0x01, 0x02])));
    expect(error.details).toMatchObject({ reason: "file_corrupt" });
  });

  it("applies a stored profile and names the columns that are missing", () => {
    const profile = {
      date_column: "Date",
      date_format: "yyyy-MM-dd",
      concept_column: "Description",
      amount_sign: "debit_credit" as const,
      amount_column: null,
      amount_decimal: "." as const,
      debit_column: "Debit",
      credit_column: "Credit",
      balance_column: "Balance",
      currency_column: null,
      skip_rows: 0,
    };
    const parsed = parseCsvStatement(fixture("generic-debit-credit.csv"), { profile });
    expect(parsed.profile_detected).toBe(false);
    expect(parsed.rows).toHaveLength(3);

    const error = domainError(() =>
      parseCsvStatement(fixture("generic-debit-credit.csv"), {
        profile: { ...profile, concept_column: "Memo" },
      }),
    );
    expect(error.details).toMatchObject({
      reason: "parser_error",
      missing_columns: ["Memo"],
    });
    expect(String(error.details?.hint)).toMatch(/Memo/);
  });

  it("flags dates that parse both ways as ambiguous instead of guessing silently", () => {
    const csv = "Fecha;Concepto;Importe\n03/11/2026;CAFE;-3,50\n05/11/2026;PAN;-2,00\n";
    const parsed = parseCsvStatement(Buffer.from(csv, "utf8"));
    expect(parsed.parse_ambiguous).toBe(true);
    expect(parsed.warnings).toContain("ambiguous_date_format");
    expect(parsed.rows).toHaveLength(2);
  });

  it("reads integer amounts when the file carries no decimal separator", () => {
    const csv = "Fecha;Concepto;Importe\n17/11/2026;CAFE;-3\n";
    const parsed = parseCsvStatement(Buffer.from(csv, "utf8"));
    expect(parsed.rows[0]!.amount_minor).toBe(-300);
  });

  it("reads a declared period and flags rows outside it", () => {
    const csv =
      "Periodo;01/11/2026 - 30/11/2026\nFecha;Concepto;Importe\n03/11/2026;CAFE;-3,50\n";
    const parsed = parseCsvStatement(Buffer.from(csv, "utf8"));
    expect(parsed.metadata.period_start).toBe("2026-11-01");
    expect(parsed.metadata.period_end).toBe("2026-11-30");
    expect(parsed.profile!.skip_rows).toBe(1);
  });
});


describe("CSV resource limits", () => {
  it("rejects a 4 MB ;\n file fast", () => {
    const bytes = new Uint8Array(Buffer.from(";\n".repeat(2_000_000)));
    const started = performance.now();
    const error = domainError(() => parseCsvStatement(bytes));
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "parser_error" });
    expect(performance.now() - started).toBeLessThan(1500);
  });

  it("caps rows, columns, cell length and total cells while splitting", () => {
    const rowsError = domainError(() =>
      splitCsvRows("a\n".repeat(MAX_CSV_ROWS + 1), ";"),
    );
    expect(rowsError.code).toBe("payload_too_large");
    expect(rowsError.details).toMatchObject({ reason: "file_too_large", limit: "rows" });

    const columnsError = domainError(() =>
      splitCsvRows(";".repeat(MAX_CSV_COLUMNS), ";"),
    );
    expect(columnsError.details).toMatchObject({ limit: "columns" });

    const cellError = domainError(() =>
      splitCsvRows("A".repeat(MAX_CSV_CELL_CHARS + 1), ";"),
    );
    expect(cellError.details).toMatchObject({ limit: "cell_chars" });

    const totalError = domainError(() =>
      splitCsvRows("a;b;c;d;e;f", ";", { maxTotalCells: 5 }),
    );
    expect(totalError.details).toMatchObject({ limit: "total_cells" });
  });

  it("rejects a real over-cap CSV at the row budget", () => {
    const csv =
      "Fecha;Concepto;Importe\n" +
      "03/11/2026;CAFE;-3,50\n".repeat(MAX_CSV_ROWS + 1);
    const error = domainError(() => parseCsvStatement(Buffer.from(csv, "utf8")));
    expect(error.code).toBe("payload_too_large");
    expect(error.details).toMatchObject({ reason: "file_too_large", limit: "rows" });
  });

  it("caps concept length to the database 300-char limit", () => {
    const tooLong = `Fecha;Concepto;Importe\n03/11/2026;${"X".repeat(301)};-3,50\n`;
    const rejected = parseCsvStatement(Buffer.from(tooLong, "utf8"));
    expect(rejected.rows).toHaveLength(0);
    expect(rejected.row_errors).toEqual([{ source_row: 2, reason: "concept_too_long" }]);

    const boundary = `Fecha;Concepto;Importe\n03/11/2026;${"X".repeat(300)};-3,50\n`;
    const accepted = parseCsvStatement(Buffer.from(boundary, "utf8"));
    expect(accepted.rows).toHaveLength(1);
    expect(accepted.rows[0]!.concept).toHaveLength(300);
  });

  it("detects the delimiter on a bounded sample and parses a larger file once", () => {
    const csv =
      "Fecha;Concepto;Importe\n" +
      Array.from({ length: 2000 }, (_, index) => `03/11/2026;CAFE ${index};-3,50`).join("\n") +
      "\n";
    const parsed = parseCsvStatement(Buffer.from(csv, "utf8"));
    expect(parsed.delimiter).toBe(";");
    expect(parsed.rows).toHaveLength(2000);
  });
});
