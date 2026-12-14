import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import type { CellValue } from "./cells.js";
import type { ImportProfile } from "./types.js";

export type ColumnKey = "date" | "concept" | "amount" | "debit" | "credit" | "balance" | "currency";

export interface ColumnMap {
  date: number;
  concept: number;
  amount?: number;
  debit?: number;
  credit?: number;
  balance?: number;
  currency?: number;
}

export interface HeaderLocation {
  index: number;
  map: ColumnMap;
  missing: string[];
}

const nullableColumn = z
  .string()
  .trim()
  .min(1)
  .nullish()
  .transform((value) => (value === undefined ? null : value));

const importProfileSchema = z
  .object({
    date_column: z.string().trim().min(1),
    date_format: z.string().trim().min(1),
    concept_column: z.string().trim().min(1),
    amount_sign: z.enum(["signed", "debit_credit"]),
    amount_column: nullableColumn,
    amount_decimal: z.enum([",", "."]),
    debit_column: nullableColumn,
    credit_column: nullableColumn,
    balance_column: nullableColumn,
    currency_column: nullableColumn,
    skip_rows: z.number().int().min(0).default(0),
  })
  .superRefine((profile, ctx) => {
    if (profile.amount_sign === "debit_credit") {
      if (!profile.debit_column || !profile.credit_column) {
        ctx.addIssue({
          code: "custom",
          message: "debit_credit profiles need both debit_column and credit_column",
        });
      }
    } else if (!profile.amount_column) {
      ctx.addIssue({ code: "custom", message: "signed profiles need amount_column" });
    }
  });

/** Validates a stored `bank_accounts.import_profile`; malformed means absent. */
export function parseImportProfile(value: unknown): ImportProfile | null {
  if (value === null || value === undefined) return null;
  let candidate: unknown = value;
  if (typeof value === "string") {
    try {
      candidate = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const parsed = importProfileSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export function normalizeHeader(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const HEADER_ALIASES: Readonly<Record<ColumnKey, readonly string[]>> = {
  date: [
    "fecha",
    "fecha operacion",
    "fecha valor",
    "fecha movimiento",
    "fecha contable",
    "date",
    "date operation",
    "operation date",
    "value date",
    "data",
    "data operacio",
    "data valor",
  ],
  concept: [
    "concepto",
    "concepto movimiento",
    "concepto operacion",
    "descripcion",
    "detalle",
    "movimiento",
    "concept",
    "description",
    "details",
    "detail",
    "memo",
  ],
  amount: [
    "importe",
    "importe eur",
    "importe movimiento",
    "importe operacion",
    "cantidad",
    "amount",
    "amount eur",
  ],
  debit: [
    "debe",
    "debito",
    "cargo",
    "importe cargo",
    "salida",
    "debit",
    "debits",
    "money out",
    "withdrawal",
    "withdrawals",
  ],
  credit: [
    "haber",
    "credito",
    "abono",
    "importe abono",
    "entrada",
    "credit",
    "credits",
    "money in",
    "deposit",
    "deposits",
  ],
  balance: [
    "saldo",
    "saldo tras movimiento",
    "saldo disponible",
    "saldo resultante",
    "saldo actual",
    "balance",
    "running balance",
  ],
  currency: ["moneda", "divisa", "currency", "ccy"],
};

function headerIndex(headers: string[], column: string): number | undefined {
  const wanted = normalizeHeader(column);
  if (wanted === "") return undefined;
  const index = headers.findIndex((header) => header === wanted);
  return index >= 0 ? index : undefined;
}

function mapWithProfile(headers: string[], profile: ImportProfile): { map?: ColumnMap; missing: string[] } {
  const date = headerIndex(headers, profile.date_column);
  const concept = headerIndex(headers, profile.concept_column);
  const amount = profile.amount_column ? headerIndex(headers, profile.amount_column) : undefined;
  const debit = profile.debit_column ? headerIndex(headers, profile.debit_column) : undefined;
  const credit = profile.credit_column ? headerIndex(headers, profile.credit_column) : undefined;
  const balance = profile.balance_column ? headerIndex(headers, profile.balance_column) : undefined;
  const currency = profile.currency_column ? headerIndex(headers, profile.currency_column) : undefined;

  const partial = { date, concept, amount, debit, credit, balance, currency };
  const missing: string[] = [];
  if (date === undefined) missing.push(profile.date_column);
  if (concept === undefined) missing.push(profile.concept_column);
  if (profile.amount_sign === "signed") {
    if (amount === undefined && profile.amount_column) missing.push(profile.amount_column);
  } else {
    if (debit === undefined && profile.debit_column) missing.push(profile.debit_column);
    if (credit === undefined && profile.credit_column) missing.push(profile.credit_column);
  }
  if (missing.length > 0) return { missing };
  const map: ColumnMap = {
    date: date!,
    concept: concept!,
    ...(profile.amount_sign === "signed" && amount !== undefined ? { amount } : {}),
    ...(profile.amount_sign === "debit_credit" && debit !== undefined ? { debit } : {}),
    ...(profile.amount_sign === "debit_credit" && credit !== undefined ? { credit } : {}),
    ...(balance !== undefined ? { balance } : {}),
    ...(currency !== undefined ? { currency } : {}),
  };
  return { map, missing: [] };
}

function findAlias(headers: string[], aliases: readonly string[]): number | undefined {
  for (const alias of aliases) {
    const index = headers.indexOf(alias);
    if (index >= 0) return index;
  }
  return undefined;
}

function mapWithoutProfile(headers: string[]): ColumnMap | null {
  const date = findAlias(headers, HEADER_ALIASES.date);
  const concept = findAlias(headers, HEADER_ALIASES.concept);
  if (date === undefined || concept === undefined) return null;
  const amount = findAlias(headers, HEADER_ALIASES.amount);
  const debit = findAlias(headers, HEADER_ALIASES.debit);
  const credit = findAlias(headers, HEADER_ALIASES.credit);
  if (amount === undefined && (debit === undefined || credit === undefined)) return null;
  const balance = findAlias(headers, HEADER_ALIASES.balance);
  const currency = findAlias(headers, HEADER_ALIASES.currency);
  return {
    date,
    concept,
    ...(amount !== undefined ? { amount } : { debit, credit }),
    ...(balance !== undefined ? { balance } : {}),
    ...(currency !== undefined ? { currency } : {}),
  };
}

const HEADER_SEARCH_ROWS = 60;

/**
 * Finds the header row and maps its columns. With a stored profile its exact
 * column names win; a missing required column fails with the names to fix.
 * Without one, known bank header names are matched. No header means `null`,
 * which the caller turns into an actionable parser_error.
 */
export function locateHeader(
  matrix: CellValue[][],
  storedProfile: ImportProfile | null,
): HeaderLocation | null {
  const limit = Math.min(matrix.length, HEADER_SEARCH_ROWS);
  if (storedProfile) {
    let best: { index: number; missing: string[] } | null = null;
    for (let index = 0; index < limit; index += 1) {
      const headers = (matrix[index] ?? []).map((cell) =>
        normalizeHeader(String(cell ?? "")),
      );
      if (headers.every((header) => header === "")) continue;
      const mapped = mapWithProfile(headers, storedProfile);
      if (mapped.map) return { index, map: mapped.map, missing: [] };
      if (
        mapped.missing.length < (best?.missing.length ?? Number.POSITIVE_INFINITY) &&
        mapped.missing.length < requiredColumnCount(storedProfile)
      ) {
        const matchedAny = headers.some((header) => header !== "");
        if (matchedAny) best = { index, missing: mapped.missing };
      }
    }
    if (best) {
      throw new DomainError(
        "validation_failed",
        "the statement header does not match the saved import profile",
        {
          reason: "parser_error",
          missing_columns: best.missing,
          hint:
            `The saved import profile refers to columns that are not in this file: ` +
            `${best.missing.join(", ")}. Fix the profile columns or map them again.`,
        },
      );
    }
    return null;
  }

  for (let index = 0; index < limit; index += 1) {
    const headers = (matrix[index] ?? []).map((cell) =>
      normalizeHeader(String(cell ?? "")),
    );
    if (headers.every((header) => header === "")) continue;
    const map = mapWithoutProfile(headers);
    if (map) return { index, map, missing: [] };
  }
  return null;
}

function requiredColumnCount(profile: ImportProfile): number {
  return profile.amount_sign === "debit_credit" ? 4 : 3;
}
