import type { MovementFilter } from "@027apps/finances/filters.js";

/**
 * The filter model shared by the Finances screens (owner decision, 2026-12-15):
 * date range, multiple categories, the five closed attributes and an envelope.
 * URL pages keep it in query parameters; the in-memory review keeps the same
 * shape in React state, so the pure matching/mapping helpers are reused in
 * both places. Nothing here touches a database or React.
 */
export interface FinancesFilterValues {
  from: string;
  to: string;
  concept: string;
  categories: string[];
  nature: string;
  recurring: string;
  cost_type: string;
  beneficiary: string;
  reimbursable: string;
  /** Empty means any envelope, "none" means no envelope, otherwise an id. */
  envelope: string;
}

export type FinanzaAttributeFilterField =
  | "nature"
  | "recurring"
  | "cost_type"
  | "beneficiary"
  | "reimbursable";

export type FinanzaChip =
  | { kind: "date_range" }
  | { kind: "concept" }
  | { kind: "category"; value: string }
  | { kind: "attribute"; field: FinanzaAttributeFilterField }
  | { kind: "envelope" };

export const FINANCES_FILTER_ATTRIBUTE_FIELDS: readonly FinanzaAttributeFilterField[] = [
  "nature",
  "recurring",
  "cost_type",
  "beneficiary",
  "reimbursable",
];

const NATURE = ["one_off", "subscription", "refund", "fee", "transfer"] as const;
const RECURRING = ["yes", "no"] as const;
const COST_TYPE = ["fixed", "variable"] as const;
const BENEFICIARY = ["me", "partner", "children", "household", "others"] as const;
const REIMBURSABLE = ["yes", "no", "pending"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const DOMAINS: Record<FinanzaAttributeFilterField, readonly string[]> = {
  nature: NATURE,
  recurring: RECURRING,
  cost_type: COST_TYPE,
  beneficiary: BENEFICIARY,
  reimbursable: REIMBURSABLE,
};

export function emptyFinancesFilters(): FinancesFilterValues {
  return {
    from: "",
    to: "",
    concept: "",
    categories: [],
    nature: "",
    recurring: "",
    cost_type: "",
    beneficiary: "",
    reimbursable: "",
    envelope: "",
  };
}

function isIsoDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function domainValue(field: FinanzaAttributeFilterField, value: string): string {
  return DOMAINS[field].includes(value) ? value : "";
}

function envelopeValue(value: string): string {
  return value === "none" || UUID.test(value) ? value : "";
}

function firstParam(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
  name: string,
): string {
  if (params instanceof URLSearchParams) return params.get(name) ?? "";
  const raw = params[name];
  if (Array.isArray(raw)) return raw[0] ?? "";
  return raw ?? "";
}

/** Reads and sanitizes filter values from a query string; unknown values are ignored. */
export function parseFinancesFilters(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
): FinancesFilterValues {
  const from = firstParam(params, "from").trim();
  const to = firstParam(params, "to").trim();
  const rawConcept = firstParam(params, "concept").trim();
  const concept = rawConcept.length > 0 && rawConcept.length <= 120 ? rawConcept : "";
  const rawCategories = firstParam(params, "categories");
  const categories = [
    ...new Set(
      rawCategories
        .split(",")
        .map((value) => value.trim())
        .filter((value) => value.length > 0 && value.length <= 64),
    ),
  ].sort((left, right) => left.localeCompare(right));
  return {
    from: isIsoDate(from) ? from : "",
    to: isIsoDate(to) ? to : "",
    concept,
    categories,
    nature: domainValue("nature", firstParam(params, "nature")),
    recurring: domainValue("recurring", firstParam(params, "recurring")),
    cost_type: domainValue("cost_type", firstParam(params, "cost_type")),
    beneficiary: domainValue("beneficiary", firstParam(params, "beneficiary")),
    reimbursable: domainValue("reimbursable", firstParam(params, "reimbursable")),
    envelope: envelopeValue(firstParam(params, "envelope")),
  };
}

const PARAM_KEYS: readonly [string, keyof FinancesFilterValues][] = [
  ["from", "from"],
  ["to", "to"],
  ["concept", "concept"],
  ["nature", "nature"],
  ["recurring", "recurring"],
  ["cost_type", "cost_type"],
  ["beneficiary", "beneficiary"],
  ["reimbursable", "reimbursable"],
  ["envelope", "envelope"],
];

/** Canonical query parameters: only applied filters, page reset unless asked. */
export function financesFilterParams(
  filters: FinancesFilterValues,
  options: { account?: string | null; page?: number } = {},
): URLSearchParams {
  const params = new URLSearchParams();
  if (options.account) params.set("account", options.account);
  for (const [param, field] of PARAM_KEYS) {
    const value = filters[field];
    if (typeof value === "string" && value) params.set(param, value);
  }
  if (filters.categories.length > 0) {
    params.set("categories", [...filters.categories].sort().join(","));
  }
  if (options.page && options.page > 1) params.set("page", String(options.page));
  return params;
}

const MODULE_ATTRIBUTE_KEYS: readonly [keyof FinancesFilterValues, keyof MovementFilter][] = [
  ["nature", "nature"],
  ["recurring", "recurring"],
  ["cost_type", "costType"],
  ["beneficiary", "beneficiary"],
  ["reimbursable", "reimbursable"],
];

/** The filter as the module's query understands it. */
export function toModuleFilter(filters: FinancesFilterValues): MovementFilter {
  const result: Record<string, unknown> = {};
  if (filters.from) result.from = filters.from;
  if (filters.to) result.to = filters.to;
  if (filters.concept) result.concept = filters.concept;
  if (filters.categories.length > 0) result.categories = filters.categories;
  for (const [source, target] of MODULE_ATTRIBUTE_KEYS) {
    const value = filters[source];
    if (typeof value === "string" && value) result[target] = value;
  }
  if (filters.envelope === "none") result.envelopeId = null;
  else if (filters.envelope) result.envelopeId = filters.envelope;
  return result as MovementFilter;
}

/** Every applied filter as one chip, in the order the form shows them. */
export function activeFinancesChips(filters: FinancesFilterValues): FinanzaChip[] {
  const chips: FinanzaChip[] = [];
  if (filters.from || filters.to) chips.push({ kind: "date_range" });
  if (filters.concept) chips.push({ kind: "concept" });
  for (const category of filters.categories) {
    chips.push({ kind: "category", value: category });
  }
  for (const field of FINANCES_FILTER_ATTRIBUTE_FIELDS) {
    if (filters[field]) chips.push({ kind: "attribute", field });
  }
  if (filters.envelope) chips.push({ kind: "envelope" });
  return chips;
}

/** Removes one chip's filter, leaving the rest untouched. */
export function removeFinanzaChip(
  filters: FinancesFilterValues,
  chip: FinanzaChip,
): FinancesFilterValues {
  if (chip.kind === "date_range") return { ...filters, from: "", to: "" };
  if (chip.kind === "concept") return { ...filters, concept: "" };
  if (chip.kind === "category") {
    return { ...filters, categories: filters.categories.filter((value) => value !== chip.value) };
  }
  if (chip.kind === "attribute") return { ...filters, [chip.field]: "" };
  return { ...filters, envelope: "" };
}

export interface FilterableReviewRow {
  occurred_on: string;
  concept?: string | null;
  category_key: string | null;
  nature: string | null;
  recurring: string | null;
  cost_type: string | null;
  beneficiary: string | null;
  reimbursable: string | null;
  envelope_id: string | null;
}

function matchesDates(row: FilterableReviewRow, filters: FinancesFilterValues): boolean {
  if (filters.from && row.occurred_on < filters.from) return false;
  if (filters.to && row.occurred_on > filters.to) return false;
  return true;
}

function conceptNeedle(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function matchesConcept(row: FilterableReviewRow, filters: FinancesFilterValues): boolean {
  const needle = conceptNeedle(filters.concept);
  if (!needle) return true;
  return conceptNeedle(row.concept ?? "").includes(needle);
}

function matchesCategories(row: FilterableReviewRow, filters: FinancesFilterValues): boolean {
  if (filters.categories.length === 0) return true;
  return row.category_key !== null && filters.categories.includes(row.category_key);
}

function matchesAttributes(row: FilterableReviewRow, filters: FinancesFilterValues): boolean {
  const checks: Array<[string | null, string]> = [
    [row.nature, filters.nature],
    [row.recurring, filters.recurring],
    [row.cost_type, filters.cost_type],
    [row.beneficiary, filters.beneficiary],
    [row.reimbursable, filters.reimbursable],
  ];
  for (const [value, wanted] of checks) {
    if (wanted && value !== wanted) return false;
  }
  return true;
}

function matchesEnvelope(row: FilterableReviewRow, filters: FinancesFilterValues): boolean {
  if (filters.envelope === "none") return row.envelope_id === null;
  if (filters.envelope) return row.envelope_id === filters.envelope;
  return true;
}

/**
 * Whether a row passes the applied filters. Used by the in-memory review so
 * its list reacts immediately without sending the review anywhere.
 */
export function matchesFinancesFilters(
  row: FilterableReviewRow,
  filters: FinancesFilterValues,
): boolean {
  return (
    matchesDates(row, filters) &&
    matchesConcept(row, filters) &&
    matchesCategories(row, filters) &&
    matchesAttributes(row, filters) &&
    matchesEnvelope(row, filters)
  );
}

/** The calendar year of a date (or today), used for the report's default range. */
export function financesYear(now: Date = new Date()): number {
  return now.getUTCFullYear();
}

/** The default report range: the whole current calendar year. */
export function financesYearRange(year: number): { from: string; to: string } {
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}
