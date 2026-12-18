import { randomUUID } from "node:crypto";

/**
 * Finances rules engine (spec §7): concept normalisation, rule matching,
 * per-movement exceptions and confirmation feedback.
 *
 * The engine is pure: callers pass the rules and exceptions they loaded and get
 * back a plan or a resolution. It never rewrites confirmed movements or
 * mutates the collections it receives; persistence (and the transaction that
 * creates movements + rules together) belongs to the confirmation use case.
 */

/** Version of the normalisation algorithm stored next to every rule and movement. */
export const NORMALIZATION_VERSION = 1;
export const MAX_NORMALIZED_LENGTH = 160;

export type Nature = "one_off" | "subscription" | "refund" | "fee" | "transfer";
export type Recurring = "yes" | "no";
export type CostType = "fixed" | "variable";
export type Beneficiary = "me" | "partner" | "children" | "household" | "others";
export type Reimbursable = "yes" | "no" | "pending";
export type RuleMatchType = "exact" | "prefix" | "contains";
export type RuleOrigin = "confirmation" | "manual";
export type MovementDirection = "debit" | "credit";

export interface RuleAttributes {
  category_key: string;
  nature: Nature;
  recurring: Recurring;
  cost_type: CostType;
  beneficiary: Beneficiary;
  reimbursable: Reimbursable;
  envelope_id: string | null;
}

/** Traceability stored on the rule: which confirmation taught it. */
export interface LearnedFrom {
  movement_id: string | null;
  occurred_on: string;
  concept: string;
  matched_rule_id: string | null;
  changed_destination: boolean;
}

export interface Rule extends RuleAttributes {
  id: string;
  /** null = instance-wide (domain only; stored rules are always account-scoped). */
  account_id: string | null;
  /** null means the rule applies to every bank account of the shared account. */
  bank_account_id: string | null;
  origin: RuleOrigin;
  pattern: string;
  match: RuleMatchType;
  /** Fixed amount (signed minor units) for a durable exception; null otherwise. */
  amount_minor: number | null;
  active: boolean;
  precedence: number;
  normalization_version: number;
  hits: number;
  last_hit_at: string | null;
  learned_from: LearnedFrom | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MovementInput {
  id?: string | null;
  account_id: string;
  bank_account_id: string;
  /** Calendar date (`YYYY-MM-DD`); part of the exception/dedupe anchor. */
  occurred_on: string;
  /** Raw bank concept as it appears in the statement. */
  concept: string;
  /** Signed minor units: negative is money out, positive is money in. */
  amount_minor: number;
  direction: MovementDirection;
  normalization_version?: number;
}

export interface RuleMatchExplanation {
  match_type: RuleMatchType;
  scope: "bank_account" | "account" | "instance";
  amount_anchored: boolean;
  pattern_length: number;
  precedence: number;
  updated_at: string;
  rule_normalization_version: number;
  rule_normalized_concept: string;
  tie: boolean;
  tied_rule_ids: string[];
  summary: string;
}

export interface RuleMatchResult {
  source: "rule" | "silenced" | "none";
  matched: boolean;
  silenced: boolean;
  rule: Rule | null;
  ambiguous: boolean;
  tied_rule_ids: string[];
  reason: string;
  normalized_concept: string;
  normalization_version: number;
  explanation: RuleMatchExplanation | null;
}

/** Per-movement override: anchored to one movement, never to the pattern. */
export interface MovementException extends RuleAttributes {
  account_id: string;
  bank_account_id: string;
  occurred_on: string;
  amount_minor: number;
  normalized_concept: string;
  normalization_version: number;
  movement_id?: string | null;
  created_at?: string | null;
}

export interface MovementResolution extends Omit<RuleMatchResult, "source"> {
  source: "exception" | "rule" | "silenced" | "none";
  exception: MovementException | null;
  classification: RuleAttributes | null;
  anchor: string;
}

export interface ConfirmedMovement extends MovementInput, RuleAttributes {
  /** The rule that proposed the row before review, when one matched. */
  matched_rule_id?: string | null;
  /** false disables learning for this row; omitted learns when a rule is needed. */
  learn_rule?: boolean;
  /**
   * Effective concept flag for this confirmation (spec §7.6). `true` means the
   * concept is variable and must not learn a concept rule; omitted derives it
   * from `conceptPatterns` when supplied.
   */
  category_variable?: boolean;
  created_by?: string | null;
}

export interface RuleLearningResult {
  action: "created" | "updated" | "none";
  /** The created or updated rule, or null when the confirmation changes no rule. */
  rule: Rule | null;
  before: Rule | null;
  learned_from: LearnedFrom;
  reason: string;
}

export interface LearnOptions {
  now?: string;
  ruleId?: string;
  actorId?: string | null;
  /** Concept dictionary rows; lets the pure engine resolve variable concepts. */
  conceptPatterns?: readonly ConceptPattern[];
  /** Explicit effective flag when a caller already resolved the dictionary. */
  categoryVariable?: boolean;
  /**
   * Explicit rule pattern. Bulk reclassification already knows the stored
   * `normalized_concept` of every affected movement, so it passes it here
   * instead of re-normalising one sample concept.
   */
  pattern?: string;
}

export interface LearnBatchOptions {
  now?: string;
  createId?: () => string;
  actorId?: string | null;
  conceptPatterns?: readonly ConceptPattern[];
  categoryVariable?: boolean;
}

/** A concept dictionary row: normalised concept or prefix with its variable flag (spec §7.6). */
export interface ConceptPattern {
  id?: string;
  pattern: string;
  match: "exact" | "prefix";
  category_variable: boolean;
  reason?: string;
  source?: string;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

/**
 * Bank noise tokens from spec §7.1. They are removed after punctuation is
 * normalised to spaces, so `S.L.` becomes `s l` before the phrase rules run.
 */
const NOISE_PHRASES: readonly RegExp[] = [/\bs\s+l\b/g, /\bs\s+a\b/g];
const NOISE_TOKENS = new Set([
  "compra",
  "pago",
  "recibo",
  "tarjeta",
  "visa",
  "mastercard",
  "tpv",
  "bizum",
  "transferencia",
  "adeudo",
  "domiciliacion",
  "sl",
  "sa",
  "de",
  "en",
  "the",
]);

/**
 * Linking/status words removed when building the concept-pattern key so that a
 * pattern row can say `bizum` (prefix) or `compra` (exact) without matching a
 * merchant (`COMPRA TARJETA MERCADONA` keeps `mercadona`).
 */
const CONCEPT_PATTERN_FILLER_TOKENS = new Set([
  "a",
  "al",
  "con",
  "de",
  "del",
  "en",
  "la",
  "el",
  "los",
  "las",
  "por",
  "para",
  "y",
  "o",
  "the",
  "favor",
  "cuenta",
  "cuentas",
  "enviado",
  "enviada",
  "enviados",
  "enviadas",
  "recibido",
  "recibida",
  "recibidos",
  "recibidas",
  "realizado",
  "realizada",
  "realizados",
  "realizadas",
  "inmediata",
  "inmediato",
  "inmediatas",
  "inmediatos",
  "operacion",
  "operaciones",
  "movimiento",
  "movimientos",
  "bancaria",
  "bancario",
  "bancarias",
  "bancarios",
  "domiciliado",
  "domiciliada",
  "domiciliados",
  "domiciliadas",
  "online",
  "tarjeta",
  "tarjetas",
  "visa",
  "mastercard",
  "tpv",
  "sl",
  "sa",
]);

const CURRENCY_CODES = /\b(?:eur|usd|gbp|chf|jpy)\b/g;
const CARD_MASK = /(?<![a-z0-9])[0-9x*]*[x*][0-9x*]*(?![a-z0-9])/g;

/** Raw concept reduced to lowercase unaccented word tokens, before noise removal. */
function conceptTokens(concept: string): string[] {
  let text = String(concept ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  // Dates and times: ISO, dd/mm/yyyy, dd-mm-yy and hh:mm(:ss).
  text = text
    .replace(/\b\d{4}[/\-.]\d{1,2}[/\-.]\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}[/\-.]\d{1,2}(?:[/\-.]\d{2,4})?\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ");

  // Card masks (****1234, 4532XXXXXXXX1234) and masked tokens.
  text = text.replace(CARD_MASK, " ");

  // Amounts and reference numbers: currency symbols/codes and numeric tokens.
  text = text
    .replace(/[€$£]/g, " ")
    .replace(CURRENCY_CODES, " ")
    .replace(/\b\d+(?:[.,]\d+)?\b/g, " ");

  // Keep words and digits only; everything else becomes a separator.
  text = text.replace(/[^a-z0-9]+/g, " ");

  for (const phrase of NOISE_PHRASES) text = text.replace(phrase, " ");

  return text.split(/\s+/).filter((token) => token.length > 0);
}

/**
 * Canonical key used to consult `concept_patterns` (spec §7.6): lowercase,
 * unaccented tokens after removing dates, amounts, card masks, currency and
 * linking/status filler, but keeping bank pattern words (`bizum`,
 * `transferencia`, `compra`, `liquidacion`...). `COMPRA TARJETA MERCADONA`
 * becomes `compra mercadona`; `BIZUM A MARÍA GARCÍA` becomes
 * `bizum maria garcia`; `DOMICILIACION IBERDROLA` becomes
 * `domiciliacion iberdrola`.
 */
export function conceptPatternKey(concept: string): string {
  const rawTokens = conceptTokens(concept);
  const filtered = rawTokens.filter((token) => !CONCEPT_PATTERN_FILLER_TOKENS.has(token));
  const chosen = filtered.length > 0 ? filtered : rawTokens;
  return chosen.join(" ").slice(0, MAX_NORMALIZED_LENGTH).trim();
}

/** Normalises a pattern stored in the dictionary (tolerates uppercase/accents). */
function normalizePattern(pattern: string): string {
  return String(pattern ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** True when a concept-pattern row matches the canonical key. */
export function matchesConceptPattern(key: string, pattern: ConceptPattern): boolean {
  const normalizedPattern = normalizePattern(pattern.pattern);
  if (key.length === 0 || normalizedPattern.length === 0) return false;
  if (pattern.match === "exact") return key === normalizedPattern;
  return key === normalizedPattern || key.startsWith(`${normalizedPattern} `);
}

/**
 * Resolves the most specific dictionary row for a concept: exact over prefix,
 * then longer pattern. A `category_variable = false` row therefore unmarks a
 * concept even while a broader prefix remains variable.
 */
export function matchConceptPattern(
  concept: string,
  patterns: readonly ConceptPattern[],
): ConceptPattern | null {
  const key = conceptPatternKey(concept);
  const matches = patterns.filter((pattern) => matchesConceptPattern(key, pattern));
  if (matches.length === 0) return null;
  matches.sort((left, right) => {
    if (left.match !== right.match) return left.match === "exact" ? -1 : 1;
    return normalizePattern(right.pattern).length - normalizePattern(left.pattern).length;
  });
  return matches[0]!;
}

/** True when the concept is flagged variable in the concept dictionary. */
export function isVariableConcept(
  concept: string,
  patterns: readonly ConceptPattern[],
): boolean {
  return matchConceptPattern(concept, patterns)?.category_variable === true;
}

function normalizeV1(concept: string): string {
  const rawTokens = conceptTokens(concept);
  const tokens = rawTokens.filter((token) => !NOISE_TOKENS.has(token));
  if (tokens.length === 0) {
    // Keep a canonical pattern key so a bare BIZUM/COMPRA still has a
    // non-empty `normalized_concept`; the dictionary decides whether it learns.
    const patternKey = conceptPatternKey(concept);
    if (patternKey.length > 0) return patternKey.slice(0, MAX_NORMALIZED_LENGTH).trim();
  }
  return tokens.join(" ").slice(0, MAX_NORMALIZED_LENGTH).trim();
}

type Normalizer = (concept: string) => string;
const NORMALIZERS: Readonly<Record<number, Normalizer>> = { 1: normalizeV1 };

/**
 * Turns a raw bank concept into the stable key used by rules and moves.
 * A different version is rejected rather than guessed: rules keep their
 * own version so a future normaliser never silently rewrites history.
 */
export function normalizeConcept(
  concept: string,
  version: number = NORMALIZATION_VERSION,
): string {
  const normalizer = NORMALIZERS[version];
  if (!normalizer) throw new Error(`unsupported normalization version: ${version}`);
  return normalizer(concept);
}

const MATCH_RANK: Readonly<Record<RuleMatchType, number>> = {
  exact: 3,
  prefix: 2,
  contains: 1,
};

function matchesPattern(normalized: string, rule: Rule): boolean {
  if (rule.pattern.length === 0) return false;
  if (rule.match === "exact") return normalized === rule.pattern;
  if (rule.match === "prefix") return normalized.startsWith(rule.pattern);
  return normalized.includes(rule.pattern);
}

function scopeRank(rule: Rule, movement: MovementInput): number {
  if (rule.bank_account_id !== null && rule.bank_account_id === movement.bank_account_id) {
    return rule.account_id === null ? 1 : 2;
  }
  return rule.account_id !== null ? 1 : 0;
}

function amountRank(rule: Rule): number {
  return rule.amount_minor !== null ? 1 : 0;
}

function specificityCompare(left: Rule, right: Rule, movement: MovementInput): number {
  const criteria = [
    scopeRank(left, movement) - scopeRank(right, movement),
    amountRank(left) - amountRank(right),
    MATCH_RANK[left.match] - MATCH_RANK[right.match],
    left.pattern.length - right.pattern.length,
    left.precedence - right.precedence,
  ];
  for (const diff of criteria) if (diff !== 0) return diff;
  return 0;
}

function timestampValue(value: string): number {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function newestFirst(left: Rule, right: Rule): number {
  const byTime = timestampValue(right.updated_at) - timestampValue(left.updated_at);
  if (byTime !== 0) return byTime;
  // Fully deterministic fallback when two ties share the exact timestamp.
  return right.id.localeCompare(left.id);
}

function scopeLabel(rule: Rule, movement: MovementInput): "bank_account" | "account" | "instance" {
  const rank = scopeRank(rule, movement);
  if (rank === 2) return "bank_account";
  if (rank === 1) return "account";
  return "instance";
}

function explanationFor(
  rule: Rule,
  movement: MovementInput,
  normalizedForRule: string,
  tiedIds: string[],
  summary: string,
): RuleMatchExplanation {
  return {
    match_type: rule.match,
    scope: scopeLabel(rule, movement),
    amount_anchored: rule.amount_minor !== null,
    pattern_length: rule.pattern.length,
    precedence: rule.precedence,
    updated_at: rule.updated_at,
    rule_normalization_version: rule.normalization_version,
    rule_normalized_concept: normalizedForRule,
    tie: tiedIds.length > 1,
    tied_rule_ids: tiedIds,
    summary,
  };
}

function basisResult(normalized: string, version: number): Omit<RuleMatchResult, "source" | "reason"> {
  return {
    matched: false,
    silenced: false,
    rule: null,
    ambiguous: false,
    tied_rule_ids: [],
    normalized_concept: normalized,
    normalization_version: version,
    explanation: null,
  };
}

/**
 * Matches a movement against the account's rules (spec §7.2). The cascade is:
 * bank-account scope, amount anchor, exact > prefix > contains, pattern length,
 * precedence and newest `updated_at`. Rules tied on everything before recency
 * are reported as ambiguous; the newest wins deterministically.
 */
export function matchRule(
  movement: MovementInput,
  rules: readonly Rule[],
): RuleMatchResult {
  const normalized = normalizeConcept(movement.concept);
  const base = basisResult(normalized, NORMALIZATION_VERSION);
  const normalizedByVersion = new Map<number, string>();

  const matching = rules.filter((rule) => {
    if (rule.account_id !== null && rule.account_id !== movement.account_id) return false;
    if (rule.bank_account_id !== null && rule.bank_account_id !== movement.bank_account_id) {
      return false;
    }
    if (rule.amount_minor !== null && rule.amount_minor !== movement.amount_minor) return false;
    let ruleNormalized = normalizedByVersion.get(rule.normalization_version);
    if (ruleNormalized === undefined) {
      ruleNormalized = normalizeConcept(movement.concept, rule.normalization_version);
      normalizedByVersion.set(rule.normalization_version, ruleNormalized);
    }
    return matchesPattern(ruleNormalized, rule);
  });

  if (matching.length === 0) {
    return { ...base, source: "none", reason: `no rule matches "${normalized}"` };
  }

  const inactive = matching.filter((rule) => !rule.active);
  if (inactive.length > 0) {
    const ids = inactive.map((rule) => rule.id).sort();
    return {
      ...base,
      source: "silenced",
      silenced: true,
      tied_rule_ids: ids,
      reason: `silenced by inactive rule ${ids.join(", ")}: no category is proposed`,
    };
  }

  let top: Rule[] = [];
  for (const candidate of matching) {
    if (top.length === 0) {
      top = [candidate];
      continue;
    }
    const compared = specificityCompare(candidate, top[0]!, movement);
    if (compared > 0) top = [candidate];
    else if (compared === 0) top.push(candidate);
  }

  const ranked = [...top].sort(newestFirst);
  const winner = ranked[0]!;
  const tiedIds = top.map((rule) => rule.id).sort();
  const ambiguous = top.length > 1;
  const sameTimestamp =
    ambiguous &&
    ranked.every(
      (rule) => timestampValue(rule.updated_at) === timestampValue(winner.updated_at),
    );
  const matchLabel = `${winner.match} match (pattern "${winner.pattern}")`;
  const scopeText = {
    bank_account: "bank-account scope",
    account: "account scope",
    instance: "instance-wide scope",
  }[scopeLabel(winner, movement)];
  const parts = [
    matchLabel,
    scopeText,
    winner.amount_minor !== null ? `amount anchor ${winner.amount_minor}` : "no amount anchor",
    `length ${winner.pattern.length}`,
    `precedence ${winner.precedence}`,
  ];
  let reason = `${parts.join(", ")}; winner ${winner.id}`;
  if (ambiguous) {
    reason += ` — tie between ${tiedIds.join(", ")}; picked ${
      sameTimestamp ? "deterministic id order" : "newest updated_at"
    }: ${winner.id}`;
  }

  const winnerNormalized =
    normalizedByVersion.get(winner.normalization_version) ??
    normalizeConcept(movement.concept, winner.normalization_version);
  return {
    ...base,
    source: "rule",
    matched: true,
    rule: winner,
    ambiguous,
    tied_rule_ids: ambiguous ? tiedIds : [],
    reason,
    explanation: explanationFor(winner, movement, winnerNormalized, ambiguous ? tiedIds : [], reason),
  };
}

/**
 * Stable anchor for a per-movement exception: shared account, bank account,
 * normalised concept, signed amount and date (spec §7.5 / task 04).
 */
export function exceptionAnchor(
  input: Pick<MovementInput, "account_id" | "bank_account_id" | "occurred_on" | "amount_minor"> & {
    concept?: string;
    normalized_concept?: string;
    normalization_version?: number;
  },
): string {
  const version = input.normalization_version ?? NORMALIZATION_VERSION;
  const normalized = input.normalized_concept ?? normalizeConcept(input.concept ?? "", version);
  return [
    input.account_id,
    input.bank_account_id,
    normalized,
    String(input.amount_minor),
    input.occurred_on,
  ].join("|");
}

/** Builds the per-movement exception for "only this movement". */
export function createMovementException(
  movement: MovementInput,
  classification: RuleAttributes,
  options: { movement_id?: string | null; created_at?: string | null } = {},
): MovementException {
  const version = movement.normalization_version ?? NORMALIZATION_VERSION;
  return {
    ...classification,
    account_id: movement.account_id,
    bank_account_id: movement.bank_account_id,
    occurred_on: movement.occurred_on,
    amount_minor: movement.amount_minor,
    normalized_concept: normalizeConcept(movement.concept, version),
    normalization_version: version,
    movement_id: options.movement_id ?? movement.id ?? null,
    created_at: options.created_at ?? null,
  };
}

/** Finds the per-movement exception whose anchor matches this movement. */
export function findMovementException(
  movement: MovementInput,
  exceptions: readonly MovementException[],
): MovementException | null {
  for (const exception of exceptions) {
    const exceptionKey = exceptionAnchor(exception);
    const movementKey = exceptionAnchor({
      ...movement,
      normalization_version: exception.normalization_version ?? NORMALIZATION_VERSION,
    });
    if (exceptionKey === movementKey) return exception;
  }
  return null;
}

function attributesOf(value: RuleAttributes): RuleAttributes {
  return {
    category_key: value.category_key,
    nature: value.nature,
    recurring: value.recurring,
    cost_type: value.cost_type,
    beneficiary: value.beneficiary,
    reimbursable: value.reimbursable,
    envelope_id: value.envelope_id ?? null,
  };
}

/**
 * Full resolution for a review row: a per-movement exception always wins and
 * never touches rules; otherwise the matching rule applies; otherwise the
 * result is none or silenced.
 */
export function resolveMovement(
  movement: MovementInput,
  rules: readonly Rule[],
  exceptions: readonly MovementException[] = [],
): MovementResolution {
  const anchor = exceptionAnchor(movement);
  const exception = findMovementException(movement, exceptions);
  if (exception) {
    return {
      ...basisResult(normalizeConcept(movement.concept), NORMALIZATION_VERSION),
      source: "exception",
      matched: true,
      exception,
      classification: attributesOf(exception),
      rule: null,
      anchor,
      reason: `per-movement exception wins (anchor ${anchor})`,
    };
  }
  const result = matchRule(movement, rules);
  return {
    ...result,
    exception: null,
    classification: result.rule ? attributesOf(result.rule) : null,
    anchor,
  };
}

function sameTarget(left: RuleAttributes, right: RuleAttributes): boolean {
  return (
    left.category_key === right.category_key &&
    left.nature === right.nature &&
    left.recurring === right.recurring &&
    left.cost_type === right.cost_type &&
    left.beneficiary === right.beneficiary &&
    left.reimbursable === right.reimbursable &&
    (left.envelope_id ?? null) === (right.envelope_id ?? null)
  );
}

function confirmationSignature(rule: Rule, accountId: string, pattern: string): boolean {
  return (
    rule.account_id === accountId &&
    rule.bank_account_id === null &&
    rule.pattern === pattern &&
    rule.match === "exact" &&
    rule.amount_minor === null
  );
}

function learnedFromOf(
  movement: ConfirmedMovement,
  matchedRuleId: string | null,
  changedDestination: boolean,
): LearnedFrom {
  return {
    movement_id: movement.id ?? null,
    occurred_on: movement.occurred_on,
    concept: movement.concept,
    matched_rule_id: matchedRuleId,
    changed_destination: changedDestination,
  };
}

/**
 * Learns from one confirmed movement (spec §7.3): creates an account-wide exact
 * confirmation rule when no rule matched, or updates an existing rule's target
 * when the user changed the destination. Confirmed movements are inputs only:
 * nothing in the past is rewritten. `learned_from` records the traceability.
 */
export function learnRuleFromConfirmation(
  movement: ConfirmedMovement,
  existingRules: readonly Rule[],
  options: LearnOptions = {},
): RuleLearningResult {
  const now = options.now ?? new Date().toISOString();
  const pattern = options.pattern ?? normalizeConcept(movement.concept);
  const matched =
    movement.matched_rule_id === undefined || movement.matched_rule_id === null
      ? null
      : existingRules.find((rule) => rule.id === movement.matched_rule_id) ?? null;

  const noChange = (reason: string, learnedFrom: LearnedFrom): RuleLearningResult => ({
    action: "none",
    rule: null,
    before: matched,
    learned_from: learnedFrom,
    reason,
  });

  if (movement.learn_rule === false) {
    const changed = matched !== null && !sameTarget(matched, movement);
    return noChange("learn_rule is false", learnedFromOf(movement, matched?.id ?? null, changed));
  }

  if (matched) {
    const changed = !sameTarget(matched, movement);
    if (!changed && movement.learn_rule !== true) {
      return noChange(
        "destination unchanged; no rule update needed",
        learnedFromOf(movement, matched.id, false),
      );
    }
    const learnedFrom = learnedFromOf(movement, matched.id, changed);
    const updated: Rule = {
      ...matched,
      ...attributesOf(movement),
      updated_at: now,
      learned_from: learnedFrom,
      hits: matched.hits + 1,
      last_hit_at: now,
    };
    return {
      action: "updated",
      rule: updated,
      before: matched,
      learned_from: learnedFrom,
      reason: changed ? "updated the matched rule's target" : "recorded a new hit on the matched rule",
    };
  }

  const variable =
    movement.category_variable ??
    options.categoryVariable ??
    (options.conceptPatterns ? isVariableConcept(movement.concept, options.conceptPatterns) : false);
  if (variable) {
    return noChange(
      "variable category: the category is not remembered as a concept rule",
      learnedFromOf(movement, null, false),
    );
  }

  const existing = existingRules.find((rule) =>
    confirmationSignature(rule, movement.account_id, pattern),
  );
  if (existing) {
    const changed = !sameTarget(existing, movement);
    const learnedFrom = learnedFromOf(movement, existing.id, changed);
    const updated: Rule = {
      ...existing,
      ...attributesOf(movement),
      updated_at: now,
      learned_from: learnedFrom,
      hits: existing.hits + 1,
      last_hit_at: now,
    };
    return {
      action: "updated",
      rule: updated,
      before: existing,
      learned_from: learnedFrom,
      reason: changed
        ? "updated the existing confirmation rule's target"
        : "existing confirmation rule for this signature updated (hit)",
    };
  }

  const learnedFrom = learnedFromOf(movement, null, false);
  const created: Rule = {
    ...attributesOf(movement),
    id: options.ruleId ?? randomUUID(),
    account_id: movement.account_id,
    bank_account_id: null,
    origin: "confirmation",
    pattern,
    match: "exact",
    amount_minor: null,
    active: true,
    precedence: 0,
    normalization_version: NORMALIZATION_VERSION,
    hits: 0,
    last_hit_at: null,
    learned_from: learnedFrom,
    created_by: options.actorId ?? movement.created_by ?? null,
    created_at: now,
    updated_at: now,
  };
  return {
    action: "created",
    rule: created,
    before: null,
    learned_from: learnedFrom,
    reason: "no rule matched; created an exact confirmation rule",
  };
}

/**
 * Applies confirmation feedback to a batch in order. Two identical rows in the
 * same batch therefore produce one rule, with the second row updating it.
 */
export function learnRulesFromConfirmations(
  movements: readonly ConfirmedMovement[],
  existingRules: readonly Rule[],
  options: LearnBatchOptions = {},
): { rules: Rule[]; results: RuleLearningResult[] } {
  const now = options.now ?? new Date().toISOString();
  let rules = [...existingRules];
  const results: RuleLearningResult[] = [];
  for (const movement of movements) {
    const result = learnRuleFromConfirmation(movement, rules, {
      now,
      actorId: options.actorId ?? null,
      ...(options.conceptPatterns ? { conceptPatterns: options.conceptPatterns } : {}),
      ...(options.categoryVariable === undefined
        ? {}
        : { categoryVariable: options.categoryVariable }),
      ...(options.createId ? { ruleId: options.createId() } : {}),
    });
    results.push(result);
    if (result.rule) {
      const index = rules.findIndex((rule) => rule.id === result.rule!.id);
      if (index >= 0) rules = rules.map((rule, position) => (position === index ? result.rule! : rule));
      else rules = [...rules, result.rule];
    }
  }
  return { rules, results };
}
