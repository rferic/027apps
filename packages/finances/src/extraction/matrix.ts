import { DomainError } from "@027apps/core/errors.js";
import {
  cellText,
  detectAmountDecimal,
  detectDateFormat,
  normalizeCurrency,
  parseAmountText,
  parseAmountValue,
  parseDateText,
  parseDateValue,
  type CellValue,
} from "./cells";
import { chronologicalRows } from "./order";
import {
  locateHeader,
  normalizeHeader,
  type ColumnMap,
  type HeaderLocation,
} from "./profile";
import type {
  ImportProfile,
  ParsedRow,
  ParsedRowError,
  ParsedStatement,
  RowErrorReason,
  StatementMetadata,
} from "./types";

export interface MatrixSource {
  matrix: CellValue[][];
  format: "csv" | "xlsx" | "pdf";
  delimiter: "," | ";" | "\t" | null;
  encoding: "utf-8" | "utf-8-bom" | "windows-1252" | null;
  storedProfile: ImportProfile | null;
  date1904?: boolean;
}

const MAX_ROW_ERRORS = 5;
const SAMPLE_ROWS = 80;
/** Matches the `movements.concept`/`rules.pattern` check constraint (1..300). */
const MAX_CONCEPT_LENGTH = 300;

function parserError(message: string, hint: string, extra: Record<string, unknown> = {}): DomainError {
  return new DomainError("validation_failed", message, { reason: "parser_error", hint, ...extra });
}

function emptyMetadata(): StatementMetadata {
  return {
    opening_balance_minor: null,
    closing_balance_minor: null,
    total_in_minor: null,
    total_out_minor: null,
    period_start: null,
    period_end: null,
  };
}

function applyMetadata(target: StatementMetadata, partial: Partial<StatementMetadata>): void {
  for (const key of Object.keys(partial) as (keyof StatementMetadata)[]) {
    const value = partial[key];
    if (target[key] === null && value !== null && value !== undefined) {
      target[key] = value as never;
    }
  }
}

function isBlankRow(row: CellValue[] | undefined): boolean {
  if (!row || row.length === 0) return true;
  return row.every((cell) => cellText(cell).trim() === "");
}

function rawHeader(matrix: CellValue[][], index: number, column: number): string {
  return cellText(matrix[index]?.[column] ?? null).trim();
}

function profileFromDetection(
  matrix: CellValue[][],
  located: HeaderLocation,
  dateFormat: string,
  amountDecimal: "," | ".",
): ImportProfile {
  const { map, index } = located;
  const signed = map.amount !== undefined;
  return {
    date_column: rawHeader(matrix, index, map.date),
    date_format: dateFormat,
    concept_column: rawHeader(matrix, index, map.concept),
    amount_sign: signed ? "signed" : "debit_credit",
    amount_column: signed ? rawHeader(matrix, index, map.amount!) : null,
    amount_decimal: amountDecimal,
    debit_column: map.debit !== undefined ? rawHeader(matrix, index, map.debit) : null,
    credit_column: map.credit !== undefined ? rawHeader(matrix, index, map.credit) : null,
    balance_column: map.balance !== undefined ? rawHeader(matrix, index, map.balance) : null,
    currency_column: map.currency !== undefined ? rawHeader(matrix, index, map.currency) : null,
    skip_rows: index,
  };
}

function amountSampleValues(matrix: CellValue[][], start: number, map: ColumnMap): CellValue[] {
  const values: CellValue[] = [];
  let sampled = 0;
  for (let index = start; index < matrix.length && sampled < SAMPLE_ROWS; index += 1) {
    const row = matrix[index];
    if (isBlankRow(row)) continue;
    sampled += 1;
    if (map.amount !== undefined) {
      values.push(row?.[map.amount] ?? null);
    } else {
      if (map.debit !== undefined) values.push(row?.[map.debit] ?? null);
      if (map.credit !== undefined) values.push(row?.[map.credit] ?? null);
    }
  }
  return values;
}

function dateSampleValues(matrix: CellValue[][], start: number, map: ColumnMap): CellValue[] {
  const values: CellValue[] = [];
  let sampled = 0;
  for (let index = start; index < matrix.length && sampled < SAMPLE_ROWS; index += 1) {
    const row = matrix[index];
    if (isBlankRow(row)) continue;
    sampled += 1;
    values.push(row?.[map.date] ?? null);
  }
  return values;
}

type MetadataField =
  | "opening_balance_minor"
  | "closing_balance_minor"
  | "total_in_minor"
  | "total_out_minor"
  | "period"
  | "ignored";

const METADATA_LABELS: ReadonlyArray<{ field: MetadataField; labels: readonly string[] }> = [
  {
    field: "opening_balance_minor",
    labels: [
      "saldo inicial",
      "saldo anterior",
      "saldo de partida",
      "saldo a principio",
      "opening balance",
      "initial balance",
    ],
  },
  {
    field: "closing_balance_minor",
    labels: [
      "saldo final",
      "saldo cierre",
      "saldo al cierre",
      "saldo actual",
      "closing balance",
      "final balance",
    ],
  },
  {
    field: "total_in_minor",
    labels: ["total entradas", "total ingresos", "total abonos", "total in", "total credits", "total credit"],
  },
  {
    field: "total_out_minor",
    labels: ["total salidas", "total gastos", "total cargos", "total out", "total debits", "total debit"],
  },
  {
    field: "period",
    labels: ["periodo del extracto", "periodo extracto", "periodo", "period"],
  },
  {
    field: "ignored",
    labels: ["total", "totales", "total movimientos", "extracto", "resumen", "fin del extracto", "pagina"],
  },
];

function labelRemainder(rawCell: string, label: string): string {
  const colon = rawCell.search(/[:=]/);
  if (colon >= 0) return rawCell.slice(colon + 1).trim();
  const tokens = rawCell.trim().split(/\s+/);
  const labelWords = label.split(" ").length;
  return tokens.length > labelWords ? tokens.slice(labelWords).join(" ") : "";
}

function formatDateValue(text: string, dateFormat: string): string | null {
  return parseDateText(text, dateFormat);
}

/**
 * Reads a balance cell. Some banks format the balance with a different decimal
 * convention than the amount column (for example dot-decimal amounts and
 * Spanish comma-decimal balances), so the profile's separator is tried first
 * and the opposite one only when that returns `null`. A value that is
 * malformed in both conventions is still `null`.
 */
function parseBalanceValue(value: CellValue, decimal: "," | "."): number | null {
  const parsed = parseAmountValue(value, decimal);
  if (parsed !== null) return parsed;
  return parseAmountValue(value, decimal === "," ? "." : ",");
}

function parsePeriod(text: string, dateFormat: string): { start: string; end: string } | null {
  const candidates = text.match(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/g) ?? [];
  const dates = candidates
    .map((candidate) => formatDateValue(candidate, dateFormat))
    .filter((date): date is string => date !== null);
  if (dates.length < 2) return null;
  return { start: dates[0]!, end: dates[1]! };
}

/**
 * Reads a statement metadata row (preamble or footer). Returns `null` when the
 * row is not a metadata line, `{}` when it is an informational summary line,
 * and the fields it declares otherwise. It never leaks the cell contents.
 */
function metadataFromRow(row: CellValue[], profile: ImportProfile): Partial<StatementMetadata> | null {
  for (let index = 0; index < row.length; index += 1) {
    const rawCell = cellText(row[index]).trim();
    if (rawCell === "") continue;
    const normalized = normalizeHeader(rawCell);
    for (const entry of METADATA_LABELS) {
      const label = entry.labels.find(
        (candidate) => normalized === candidate || normalized.startsWith(`${candidate} `),
      );
      if (!label) continue;
      if (entry.field === "ignored") return {};
      let valueText = labelRemainder(rawCell, label);
      if (!/\d/.test(valueText)) {
        for (let next = index + 1; next < row.length; next += 1) {
          const candidate = cellText(row[next]).trim();
          if (candidate !== "") {
            valueText = candidate;
            break;
          }
        }
      }
      if (!/\d/.test(valueText)) return {};
      if (entry.field === "period") {
        const period = parsePeriod(valueText, profile.date_format);
        return period ? { period_start: period.start, period_end: period.end } : {};
      }
      const isBalance =
        entry.field === "opening_balance_minor" || entry.field === "closing_balance_minor";
      const amount = isBalance
        ? parseBalanceValue(valueText, profile.amount_decimal)
        : parseAmountText(valueText, profile.amount_decimal);
      if (amount === null) return {};
      if (entry.field === "total_in_minor") return { total_in_minor: Math.abs(amount) };
      if (entry.field === "total_out_minor") return { total_out_minor: -Math.abs(amount) };
      return { [entry.field]: amount } as Partial<StatementMetadata>;
    }
  }
  return null;
}

function rowError(sourceRow: number, reason: RowErrorReason): ParsedRowError {
  return { source_row: sourceRow, reason };
}

function parseDebitCredit(
  row: CellValue[],
  map: ColumnMap,
  decimal: "," | ".",
): { amount?: number; error?: "invalid_amount" | "both_debit_and_credit" | "zero_amount" } {
  const debitRaw = map.debit !== undefined ? row[map.debit] ?? null : null;
  const creditRaw = map.credit !== undefined ? row[map.credit] ?? null : null;
  const debitBlank = cellText(debitRaw).trim() === "";
  const creditBlank = cellText(creditRaw).trim() === "";
  const debit = debitBlank ? null : parseAmountValue(debitRaw, decimal);
  const credit = creditBlank ? null : parseAmountValue(creditRaw, decimal);
  if ((!debitBlank && debit === null) || (!creditBlank && credit === null)) {
    return { error: "invalid_amount" };
  }
  if (debit !== null && credit !== null && debit !== 0 && credit !== 0) {
    return { error: "both_debit_and_credit" };
  }
  if (debit !== null && debit !== 0) return { amount: -Math.abs(debit) };
  if (credit !== null && credit !== 0) return { amount: Math.abs(credit) };
  return { error: "zero_amount" };
}

function hasAmountCells(row: CellValue[], map: ColumnMap): boolean {
  const columns = [map.amount, map.debit, map.credit].filter(
    (column): column is number => column !== undefined,
  );
  return columns.some((column) => cellText(row[column]).trim() !== "");
}

/**
 * Shared tabular pipeline for CSV and XLSX: locate the header, detect or apply
 * the bank profile, read statement metadata and map every movement row. An
 * unreadable row is a row error; more than five fail the whole file with
 * `parser_error` and never return a half-parsed list.
 */
export function parseMatrix(source: MatrixSource): ParsedStatement {
  const { matrix, format, delimiter, encoding, storedProfile } = source;
  const located = locateHeader(matrix, storedProfile);
  if (!located) {
    throw parserError(
      "Could not recognise the statement layout",
      "Could not recognise the statement columns. Expected a header row with a date, a concept " +
        "and an amount (or debit and credit columns); map the columns manually in the bank " +
        "account's import profile.",
    );
  }

  const warnings: string[] = [];
  let parseAmbiguous = false;

  const dateSamples = dateSampleValues(matrix, located.index + 1, located.map);
  const dateFormat = storedProfile
    ? storedProfile.date_format
    : (() => {
        if (dateSamples.length === 0) return "dd/MM/yyyy";
        const detected = detectDateFormat(dateSamples);
        if (!detected) {
          throw parserError(
            "Could not determine the statement date format",
            "The date format could not be detected. Add an import profile with the date column " +
              "and its date format.",
          );
        }
        if (detected.ambiguous) {
          parseAmbiguous = true;
          warnings.push("ambiguous_date_format");
        }
        return detected.format;
      })();

  const amountSamples = amountSampleValues(matrix, located.index + 1, located.map);
  const decimal = storedProfile
    ? storedProfile.amount_decimal
    : (() => {
        if (amountSamples.length === 0) {
          return delimiter === "," ? "." : ",";
        }
        const detected = detectAmountDecimal(amountSamples, delimiter);
        if (!detected) {
          throw parserError(
            "Could not determine the statement amount format",
            "The amount format could not be detected. Add an import profile with the amount " +
              "column and its decimal separator.",
          );
        }
        if (detected.ambiguous) {
          parseAmbiguous = true;
          warnings.push("ambiguous_amount_format");
        }
        return detected.decimal;
      })();

  const profile: ImportProfile = storedProfile
    ? { ...storedProfile, skip_rows: located.index }
    : profileFromDetection(matrix, located, dateFormat, decimal);

  const metadata = emptyMetadata();
  for (let index = 0; index < located.index; index += 1) {
    const row = matrix[index];
    if (isBlankRow(row)) continue;
    const partial = metadataFromRow(row ?? [], profile);
    if (partial) applyMetadata(metadata, partial);
  }

  const rows: ParsedRow[] = [];
  const rowErrors: ParsedRowError[] = [];
  const map = located.map;
  const signed = profile.amount_sign === "signed";

  for (let index = located.index + 1; index < matrix.length; index += 1) {
    const row = matrix[index] ?? [];
    if (isBlankRow(row)) continue;
    const sourceRow = index + 1;

    const occurredOn = parseDateValue(row[map.date] ?? null, profile.date_format, source.date1904 ?? false);
    if (occurredOn === null) {
      const partial = metadataFromRow(row, profile);
      if (partial) {
        applyMetadata(metadata, partial);
        continue;
      }
      if (!hasAmountCells(row, map)) continue;
      rowErrors.push(rowError(sourceRow, "invalid_date"));
      continue;
    }

    const concept = cellText(row[map.concept] ?? null).trim();
    if (concept === "") {
      rowErrors.push(rowError(sourceRow, "missing_concept"));
      continue;
    }
    if (concept.length > MAX_CONCEPT_LENGTH) {
      rowErrors.push(rowError(sourceRow, "concept_too_long"));
      continue;
    }

    let amountMinor: number | null | undefined;
    if (signed) {
      const rawAmount = map.amount !== undefined ? row[map.amount] ?? null : null;
      if (cellText(rawAmount).trim() === "") {
        rowErrors.push(rowError(sourceRow, "invalid_amount"));
        continue;
      }
      const parsed = parseAmountValue(rawAmount, profile.amount_decimal);
      if (parsed === null) {
        rowErrors.push(rowError(sourceRow, "invalid_amount"));
        continue;
      }
      if (parsed === 0) {
        rowErrors.push(rowError(sourceRow, "zero_amount"));
        continue;
      }
      amountMinor = parsed;
    } else {
      const parsed = parseDebitCredit(row, map, profile.amount_decimal);
      if (parsed.error) {
        rowErrors.push(rowError(sourceRow, parsed.error));
        continue;
      }
      amountMinor = parsed.amount;
    }
    if (amountMinor === undefined || amountMinor === null) {
      rowErrors.push(rowError(sourceRow, "invalid_amount"));
      continue;
    }

    let balanceAfter: number | null = null;
    if (map.balance !== undefined) {
      const rawBalance = row[map.balance] ?? null;
      if (cellText(rawBalance).trim() !== "") {
        const parsedBalance = parseBalanceValue(rawBalance, profile.amount_decimal);
        if (parsedBalance === null) {
          rowErrors.push(rowError(sourceRow, "invalid_balance"));
          continue;
        }
        balanceAfter = parsedBalance;
      }
    }

    let currency: string | null = null;
    if (map.currency !== undefined) {
      const rawCurrency = cellText(row[map.currency] ?? null).trim();
      if (rawCurrency !== "") {
        const normalized = normalizeCurrency(rawCurrency);
        if (normalized === null) {
          rowErrors.push(rowError(sourceRow, "invalid_currency"));
          continue;
        }
        currency = normalized;
      }
    }

    rows.push({
      source_row: sourceRow,
      occurred_on: occurredOn,
      concept,
      amount_minor: amountMinor,
      balance_after_minor: balanceAfter,
      currency,
    });
  }

  if (rowErrors.length > MAX_ROW_ERRORS) {
    throw parserError(
      "Too many rows could not be read from the statement",
      "More than five rows could not be read. Check the file or map the columns manually in the " +
        "bank account's import profile.",
      { row_errors: rowErrors.length },
    );
  }
  if (rowErrors.length > 0) warnings.push("row_errors_skipped");

  return {
    format,
    delimiter,
    encoding,
    profile,
    profile_detected: storedProfile === null,
    rows: chronologicalRows(rows),
    metadata,
    row_errors: rowErrors,
    parse_ambiguous: parseAmbiguous,
    warnings,
    dropped_rows: rowErrors.length,
    ocr_used: false,
    ai: null,
  };
}
