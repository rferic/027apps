import { describe, expect, it } from "vitest";
import { SEEDED_CONCEPT_PATTERNS } from "./concepts";
import {
  NORMALIZATION_VERSION,
  conceptPatternKey,
  createMovementException,
  exceptionAnchor,
  findMovementException,
  isVariableConcept,
  learnRuleFromConfirmation,
  learnRulesFromConfirmations,
  matchRule,
  normalizeConcept,
  resolveMovement,
  type ConceptPattern,
  type ConfirmedMovement,
  type MovementException,
  type MovementInput,
  type Rule,
  type RuleAttributes,
} from "./rules";

const VARIABLE_PATTERNS: ConceptPattern[] = SEEDED_CONCEPT_PATTERNS.map((pattern, index) => ({
  id: `concept-${index}`,
  pattern: pattern.pattern,
  match: pattern.match,
  category_variable: true,
  reason: "Generic bank pattern: the category is variable by default.",
  source: "seed",
  updated_by: null,
}));

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "33333333-3333-4333-8333-111111111111";
const OTHER_BANK = "33333333-3333-4333-8333-222222222222";

const GROCERIES: RuleAttributes = {
  category_key: "food.groceries",
  nature: "one_off",
  recurring: "no",
  cost_type: "variable",
  beneficiary: "household",
  reimbursable: "no",
  envelope_id: null,
};

const RESTAURANTS: RuleAttributes = {
  ...GROCERIES,
  category_key: "food.restaurants",
};

const INSURANCE: RuleAttributes = {
  ...GROCERIES,
  category_key: "home.insurance",
  cost_type: "fixed",
};

function rule(overrides: Partial<Rule> = {}): Rule {
  return {
    id: "rule-1",
    account_id: ACCOUNT,
    bank_account_id: null,
    origin: "manual",
    pattern: "mercadona",
    match: "exact",
    amount_minor: null,
    active: true,
    precedence: 0,
    normalization_version: NORMALIZATION_VERSION,
    hits: 0,
    last_hit_at: null,
    learned_from: null,
    created_by: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...GROCERIES,
    ...overrides,
  };
}

function movement(overrides: Partial<MovementInput> = {}): MovementInput {
  return {
    account_id: ACCOUNT,
    bank_account_id: BANK,
    occurred_on: "2026-11-03",
    concept: "COMPRA TARJETA MERCADONA 03/11/2026",
    amount_minor: -4250,
    direction: "debit",
    ...overrides,
  };
}

function confirmed(overrides: Partial<ConfirmedMovement> = {}): ConfirmedMovement {
  return {
    ...movement(),
    ...GROCERIES,
    ...overrides,
  };
}

describe("concept normalisation", () => {
  it("is versioned and refuses versions it does not know", () => {
    expect(NORMALIZATION_VERSION).toBe(1);
    expect(normalizeConcept("COMPRA TARJETA MERCADONA 03/11/2026", 1)).toBe("mercadona");
    expect(normalizeConcept("COMPRA TARJETA MERCADONA 03/11/2026")).toBe("mercadona");
    expect(() => normalizeConcept("mercadona", 99)).toThrow(/version/i);
  });

  const table: Array<[string, string]> = [
    ["COMPRA TARJETA MERCADONA 03/11/2026", "mercadona"],
    ["AMZN Mktp ES", "amzn mktp es"],
    ["RECIBO COMUNIDAD", "comunidad"],
    ["BIZUM ENVIADO A", "enviado a"],
    ["PAYPAL *STEAM", "paypal steam"],
    ["AMAZON PRIME", "amazon prime"],
    ["TRF A FAVOR", "trf a favor"],
    ["DEVOLUCION", "devolucion"],
    ["ENDESA ENERGIA", "endesa energia"],
    ["IBERDROLA", "iberdrola"],
    ["MCDONALDS", "mcdonalds"],
    ["LA CAIXA COMISION", "la caixa comision"],
    ["ADEUDO SEGURO MAPFRE POLIZA 88213", "seguro mapfre poliza"],
    ["DOMICILIACION IBERDROLA 12345678", "iberdrola"],
    ["PAGO TARJETA VISA ****1234 RESTAURANTE 12,50 EUR 04/12/2026 19:30", "restaurante"],
    ["COMPRA TARJETA MASTERCARD 4532XXXXXXXX1234 CARREFOUR 23,45", "carrefour"],
    ["FARMACIA LÓPEZ S.L.", "farmacia lopez"],
    ["BIZUM A MARÍA GARCÍA 50,00 EUR", "a maria garcia"],
    ["RECIBO DE COMUNIDAD DE VECINOS", "comunidad vecinos"],
    ["PAGO NOMINA EMPRESA SL", "nomina empresa"],
    ["THE BODY SHOP 12-03-2026", "body shop"],
    ["SUPERMERCADO DIA", "supermercado dia"],
    ["CAFETERIA EL RINCON", "cafeteria el rincon"],
    ["PELUQUERÍA Mª JOSÉ", "peluqueria ma jose"],
  ];

  it.each(table)("normalises %j to %j", (raw, expected) => {
    expect(normalizeConcept(raw)).toBe(expected);
  });

  it("collapses whitespace and caps the key at 160 characters", () => {
    expect(normalizeConcept("  COMPRA    TARJETA   MERCADONA  ")).toBe("mercadona");
    const long = normalizeConcept(Array.from({ length: 40 }, () => "comercio").join(" "));
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long.length).toBe(160);
    expect(long.endsWith(" ")).toBe(false);
  });

  it("keeps a canonical generic token when noise removal would leave nothing", () => {
    expect(normalizeConcept("BIZUM")).toBe("bizum");
    expect(normalizeConcept("COMPRA TARJETA")).toBe("compra");
    expect(normalizeConcept("TRANSFER")).toBe("transfer");
    expect(normalizeConcept("LIQUIDACION")).toBe("liquidacion");
  });
});

describe("variable-category concept dictionary", () => {
  it("keeps the seeded generic patterns and their obvious variants marked variable", () => {
    const seeded = SEEDED_CONCEPT_PATTERNS.map((pattern) => pattern.pattern);
    expect(seeded).toHaveLength(27);
    for (const core of [
      "bizum",
      "transferencia",
      "transfer",
      "pago",
      "compra",
      "recibo",
      "domiciliacion",
      "cargo",
      "liquidacion",
    ]) {
      expect(seeded, core).toContain(core);
    }

    const variable: string[] = [
      "BIZUM",
      "BIZUM ENVIADO A",
      "BIZUM RECIBIDO DE",
      "BIZUM 12345",
      "TRANSFERENCIA",
      "TRANSFERENCIA REALIZADA",
      "TRANSFER",
      "TRANSFER A FAVOR",
      "TRF A FAVOR",
      "PAGO",
      "PAGO CON TARJETA",
      "COMPRA TARJETA",
      "RECIBO",
      "RECIBO DOMICILIADO",
      "DOMICILIACION",
      "DOMICILIACION BANCARIA",
      "ADEUDO DOMICILIACION",
      "CARGO",
      "CARGO EN CUENTA",
      "LIQUIDACION",
      "LIQUIDACION TARJETA",
      "BIZUM A MARÍA GARCÍA 50,00 EUR",
      "TRANSFERENCIA A JUAN",
    ];
    for (const concept of variable) {
      expect(isVariableConcept(concept, VARIABLE_PATTERNS), concept).toBe(true);
    }
    const specific: string[] = [
      "COMPRA TARJETA MERCADONA 03/11/2026",
      "DOMICILIACION IBERDROLA 12345678",
      "RECIBO COMUNIDAD",
      "ADEUDO SEGURO MAPFRE POLIZA 88213",
      "PAGO NOMINA EMPRESA SL",
      "1234 5678",
    ];
    for (const concept of specific) {
      expect(isVariableConcept(concept, VARIABLE_PATTERNS), concept).toBe(false);
    }
    expect(conceptPatternKey("COMPRA TARJETA MERCADONA 03/11/2026")).toBe("compra mercadona");
    expect(conceptPatternKey("BIZUM A MARÍA GARCÍA 50,00 EUR")).toBe("bizum maria garcia");
  });

  it("lets an explicit false row override a broader variable prefix", () => {
    const patterns: ConceptPattern[] = [
      ...VARIABLE_PATTERNS,
      {
        pattern: "bizum maria garcia",
        match: "exact",
        category_variable: false,
        reason: "Remembered from review",
      },
    ];
    expect(isVariableConcept("BIZUM A MARÍA GARCÍA 50,00 EUR", patterns)).toBe(false);
    expect(isVariableConcept("BIZUM A JUAN PÉREZ", patterns)).toBe(true);
  });

  it("applies an explicit amount-anchored rule to a variable concept", () => {
    const anchored = rule({
      id: "explicit-bizum-amount",
      origin: "manual",
      pattern: "enviado a",
      amount_minor: -2500,
      category_key: "food.cafes",
    });
    const bizum = movement({ concept: "BIZUM ENVIADO A", amount_minor: -2500 });
    const matched = matchRule(bizum, [anchored]);
    expect(matched.matched).toBe(true);
    expect(matched.rule?.id).toBe("explicit-bizum-amount");
    expect(matched.explanation?.amount_anchored).toBe(true);
    expect(matchRule({ ...bizum, amount_minor: -3000 }, [anchored]).matched).toBe(false);
  });
});

describe("rule matching and priority", () => {
  it("prefers an exact normalised concept over prefix and substring rules", () => {
    const exact = rule({ id: "exact", pattern: "mercadona", match: "exact", ...GROCERIES });
    const prefix = rule({
      id: "prefix",
      pattern: "merc",
      match: "prefix",
      ...RESTAURANTS,
    });
    const contains = rule({
      id: "contains",
      pattern: "erc",
      match: "contains",
      ...RESTAURANTS,
    });

    const result = matchRule(movement(), [contains, prefix, exact]);
    expect(result.matched).toBe(true);
    expect(result.source).toBe("rule");
    expect(result.rule?.id).toBe("exact");
    expect(result.ambiguous).toBe(false);
    expect(result.reason).toMatch(/exact/i);
    expect(result.explanation?.match_type).toBe("exact");
  });

  it("prefers prefix over contains, and the longer prefix among prefix rules", () => {
    const shortPrefix = rule({ id: "short", pattern: "merca", match: "prefix" });
    const longPrefix = rule({
      id: "long",
      pattern: "mercadona",
      match: "prefix",
      ...RESTAURANTS,
    });
    const contains = rule({ id: "contains", pattern: "ercad", match: "contains" });

    const longer = matchRule(movement(), [contains, shortPrefix, longPrefix]);
    expect(longer.rule?.id).toBe("long");
    expect(longer.explanation?.pattern_length).toBe("mercadona".length);

    const shorter = matchRule(movement(), [contains, shortPrefix]);
    expect(shorter.rule?.id).toBe("short");
  });

  it("prefers a bank-account-scoped rule over an account-wide rule", () => {
    const accountWide = rule({
      id: "account-wide",
      bank_account_id: null,
      pattern: "mercadona",
      ...RESTAURANTS,
    });
    const bankScoped = rule({
      id: "bank-scoped",
      bank_account_id: BANK,
      pattern: "mercadona",
      ...GROCERIES,
    });

    const result = matchRule(movement(), [accountWide, bankScoped]);
    expect(result.rule?.id).toBe("bank-scoped");
    expect(result.explanation?.scope).toBe("bank_account");

    // A rule scoped to another bank account does not apply at all.
    const otherBank = rule({ id: "other-bank", bank_account_id: OTHER_BANK });
    expect(matchRule(movement(), [otherBank]).rule).toBeNull();

    // A rule of another shared account does not leak into this one.
    const otherAccount = rule({ id: "other-account", account_id: OTHER_ACCOUNT });
    expect(matchRule(movement(), [otherAccount]).rule).toBeNull();
  });

  it("prefers account-scoped and bank-scoped rules over an instance-wide rule", () => {
    const instance = rule({
      id: "instance",
      account_id: null,
      bank_account_id: null,
      pattern: "mercadona",
    });
    const accountScoped = rule({
      id: "account-scoped",
      account_id: ACCOUNT,
      bank_account_id: null,
      pattern: "mercadona",
      ...RESTAURANTS,
    });
    const bankScoped = rule({
      id: "bank-scoped-over-instance",
      account_id: ACCOUNT,
      bank_account_id: BANK,
      pattern: "mercadona",
      ...GROCERIES,
    });

    const accountWins = matchRule(movement(), [instance, accountScoped]);
    expect(accountWins.rule?.id).toBe("account-scoped");
    expect(accountWins.explanation?.scope).toBe("account");

    const bankWins = matchRule(movement(), [instance, accountScoped, bankScoped]);
    expect(bankWins.rule?.id).toBe("bank-scoped-over-instance");
    expect(bankWins.explanation?.scope).toBe("bank_account");

    const onlyInstance = matchRule(movement(), [instance]);
    expect(onlyInstance.rule?.id).toBe("instance");
    expect(onlyInstance.explanation?.scope).toBe("instance");
  });

  it("prefers an amount-anchored durable exception over the general rule", () => {
    const general = rule({
      id: "general",
      account_id: ACCOUNT,
      bank_account_id: BANK,
      pattern: "seguro mapfre poliza",
      ...INSURANCE,
    });
    const exception = rule({
      id: "annual-car-receipt",
      account_id: ACCOUNT,
      bank_account_id: BANK,
      pattern: "seguro mapfre poliza",
      amount_minor: -48000,
      ...GROCERIES,
      category_key: "vehicle.insurance",
    });
    const receipt = movement({
      concept: "ADEUDO SEGURO MAPFRE POLIZA 88213",
      amount_minor: -48000,
    });

    const anchored = matchRule(receipt, [general, exception]);
    expect(anchored.rule?.id).toBe("annual-car-receipt");
    expect(anchored.explanation?.amount_anchored).toBe(true);

    const monthly = matchRule({ ...receipt, amount_minor: -4500 }, [general, exception]);
    expect(monthly.rule?.id).toBe("general");
    expect(monthly.explanation?.amount_anchored).toBe(false);
  });

  it("breaks remaining ties by precedence and then the most recently confirmed rule", () => {
    const lowPrecedence = rule({
      id: "low-precedence",
      pattern: "mercadona",
      match: "prefix",
      precedence: 0,
      updated_at: "2026-12-01T10:00:00.000Z",
    });
    const highPrecedence = rule({
      id: "high-precedence",
      pattern: "mercadona",
      match: "prefix",
      precedence: 5,
      updated_at: "2026-11-01T10:00:00.000Z",
    });
    expect(matchRule(movement(), [lowPrecedence, highPrecedence]).rule?.id).toBe(
      "high-precedence",
    );

    const older = rule({
      id: "older",
      pattern: "mercadona",
      match: "prefix",
      updated_at: "2026-10-01T10:00:00.000Z",
    });
    const newer = rule({
      id: "newer",
      pattern: "mercadona",
      match: "prefix",
      updated_at: "2026-12-01T10:00:00.000Z",
    });
    const result = matchRule(movement(), [older, newer]);
    expect(result.rule?.id).toBe("newer");
    expect(result.ambiguous).toBe(true);
    expect(result.tied_rule_ids.sort()).toEqual(["newer", "older"]);
    expect(result.reason).toMatch(/tie/i);
    expect(result.reason).toMatch(/newer/i);
    expect(result.explanation?.tie).toBe(true);
  });

  it("reports a tie and stays deterministic when timestamps are equal too", () => {
    const a = rule({ id: "aaa", pattern: "mercadona", match: "prefix", updated_at: "2026-12-01T10:00:00.000Z" });
    const b = rule({ id: "bbb", pattern: "mercadona", match: "prefix", updated_at: "2026-12-01T10:00:00.000Z" });
    const first = matchRule(movement(), [a, b]);
    const second = matchRule(movement(), [b, a]);
    expect(first.rule?.id).toBe(second.rule?.id);
    expect(first.ambiguous).toBe(true);
    expect(first.tied_rule_ids).toHaveLength(2);
  });

  it("applies the full cascade: bank scope, amount anchor, match type, length, precedence, recency", () => {
    // Bank scope wins over a more specific match type on the account-wide rule.
    const accountExact = rule({ id: "account-exact", bank_account_id: null, match: "exact" });
    const bankPrefix = rule({
      id: "bank-prefix",
      bank_account_id: BANK,
      match: "prefix",
      pattern: "merc",
    });
    expect(matchRule(movement(), [accountExact, bankPrefix]).rule?.id).toBe("bank-prefix");

    // Within the same scope, amount anchor wins over match type.
    const accountAnchoredPrefix = rule({
      id: "anchored-prefix",
      bank_account_id: null,
      match: "prefix",
      pattern: "merc",
      amount_minor: -4250,
    });
    expect(matchRule(movement(), [accountExact, accountAnchoredPrefix]).rule?.id).toBe(
      "anchored-prefix",
    );
  });

  it("reports no match when nothing applies and silences an inactive rule", () => {
    const none = matchRule(movement(), [rule({ pattern: "iberdrola" })]);
    expect(none.matched).toBe(false);
    expect(none.source).toBe("none");
    expect(none.silenced).toBe(false);
    expect(none.rule).toBeNull();
    expect(none.normalized_concept).toBe("mercadona");
    expect(none.normalization_version).toBe(NORMALIZATION_VERSION);

    const inactive = rule({ id: "muted", active: false, pattern: "mercadona" });
    const silenced = matchRule(movement(), [inactive]);
    expect(silenced.matched).toBe(false);
    expect(silenced.silenced).toBe(true);
    expect(silenced.source).toBe("silenced");
    expect(silenced.rule).toBeNull();
    expect(silenced.reason).toMatch(/silenc/i);
    expect(silenced.tied_rule_ids).toContain("muted");
  });

  it("renormalises with the rule's stored version, not only the current one", () => {
    const stored = rule({
      id: "v1",
      pattern: "mercadona",
      match: "exact",
      normalization_version: 1,
    });
    expect(matchRule(movement({ concept: "COMPRA TARJETA MERCADONA 03/11/2026" }), [stored]).rule?.id).toBe(
      "v1",
    );
  });
});

describe("per-movement exceptions", () => {
  it("always wins over every rule and never creates or changes a rule", () => {
    const rules = [rule({ id: "bank-exact", bank_account_id: BANK, amount_minor: -4250 })];
    const rulesBefore = structuredClone(rules);
    const exception = createMovementException(movement({ id: "movement-1" }), RESTAURANTS, {
      movement_id: "movement-1",
      created_at: "2026-11-04T09:00:00.000Z",
    });

    const resolved = resolveMovement(movement({ id: "movement-1" }), rules, [exception]);
    expect(resolved.source).toBe("exception");
    expect(resolved.matched).toBe(true);
    expect(resolved.exception?.category_key).toBe("food.restaurants");
    expect(resolved.rule).toBeNull();
    expect(resolved.classification?.category_key).toBe("food.restaurants");
    expect(resolved.reason).toMatch(/exception/i);
    expect(rules).toEqual(rulesBefore);
    expect(rules).toHaveLength(1);
    expect(exception.movement_id).toBe("movement-1");
  });

  it("anchors to account, bank account, normalised concept, amount and date", () => {
    const base = movement({ id: "movement-1" });
    const key = exceptionAnchor(base);
    expect(key).toBe(`${ACCOUNT}|${BANK}|mercadona|-4250|2026-11-03`);

    const exception = createMovementException(base, RESTAURANTS);
    expect(exceptionAnchor(exception)).toBe(key);
    expect(findMovementException(base, [exception])).not.toBeNull();

    for (const differs of [
      { account_id: OTHER_ACCOUNT },
      { bank_account_id: OTHER_BANK },
      { concept: "COMPRA TARJETA IBERDROLA 03/11/2026" },
      { amount_minor: -4251 },
      { occurred_on: "2026-11-04" },
    ]) {
      expect(findMovementException(movement(differs), [exception]), JSON.stringify(differs)).toBeNull();
      expect(resolveMovement(movement(differs), [], [exception]).source).not.toBe("exception");
    }
  });

  it("survives a second import of the same movement", () => {
    const firstImport = movement({ id: "import-1-row-1" });
    const exception = createMovementException(firstImport, RESTAURANTS, {
      movement_id: "import-1-row-1",
    });
    const storedExceptions: MovementException[] = [exception];
    const existingRules = [rule({ id: "general", pattern: "mercadona", ...GROCERIES })];

    const secondImport = movement({ id: "import-2-row-7" });
    const resolved = resolveMovement(secondImport, existingRules, storedExceptions);
    expect(resolved.source).toBe("exception");
    expect(resolved.classification).toMatchObject(RESTAURANTS);
    expect(existingRules).toHaveLength(1);
    expect(existingRules[0]?.category_key).toBe("food.groceries");
    expect(storedExceptions).toHaveLength(1);
  });

  it("applies the same anchored exception to two identical rows", () => {
    const firstRow = movement({ id: "row-1" });
    const secondRow = movement({ id: "row-2" });
    const exception = createMovementException(firstRow, RESTAURANTS, { movement_id: "row-1" });
    expect(exceptionAnchor(firstRow)).toBe(exceptionAnchor(secondRow));
    expect(resolveMovement(secondRow, [], [exception]).source).toBe("exception");
  });
});

describe("confirmation feedback", () => {
  it("creates an exact account-wide confirmation rule when no rule matched", () => {
    const rules: Rule[] = [];
    const result = learnRuleFromConfirmation(
      confirmed({ id: "movement-1", concept: "COMPRA TARJETA MERCADONA 03/11/2026" }),
      rules,
      { now: "2026-12-14T10:00:00.000Z", ruleId: "rule-new", actorId: "user-1" },
    );

    expect(result.action).toBe("created");
    expect(rules).toHaveLength(0);
    expect(result.rule).toMatchObject({
      id: "rule-new",
      account_id: ACCOUNT,
      bank_account_id: null,
      origin: "confirmation",
      pattern: "mercadona",
      match: "exact",
      amount_minor: null,
      category_key: "food.groceries",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelope_id: null,
      active: true,
      precedence: 0,
      normalization_version: NORMALIZATION_VERSION,
      hits: 0,
      last_hit_at: null,
      created_by: "user-1",
      created_at: "2026-12-14T10:00:00.000Z",
      updated_at: "2026-12-14T10:00:00.000Z",
    });
    expect(result.learned_from).toEqual({
      movement_id: "movement-1",
      occurred_on: "2026-11-03",
      concept: "COMPRA TARJETA MERCADONA 03/11/2026",
      matched_rule_id: null,
      changed_destination: false,
    });
    expect(result.rule?.learned_from).toEqual(result.learned_from);
  });

  it("updates the matched rule's target when the user changed the destination", () => {
    const existing = rule({
      id: "rule-existing",
      origin: "confirmation",
      pattern: "mercadona",
      match: "exact",
      hits: 3,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-02-01T00:00:00.000Z",
    });
    const pastMovement = confirmed({
      id: "past-movement",
      occurred_on: "2026-01-15",
      category_key: "food.groceries",
    });
    const pastSnapshot = structuredClone(pastMovement);

    const result = learnRuleFromConfirmation(
      confirmed({
        id: "new-movement",
        occurred_on: "2026-12-14",
        category_key: "home.goods",
        matched_rule_id: "rule-existing",
      }),
      [existing],
      { now: "2026-12-14T10:00:00.000Z" },
    );

    expect(result.action).toBe("updated");
    expect(result.rule?.id).toBe("rule-existing");
    expect(result.rule?.pattern).toBe("mercadona");
    expect(result.rule?.match).toBe("exact");
    expect(result.rule?.category_key).toBe("home.goods");
    expect(result.rule?.hits).toBe(4);
    expect(result.rule?.last_hit_at).toBe("2026-12-14T10:00:00.000Z");
    expect(result.rule?.updated_at).toBe("2026-12-14T10:00:00.000Z");
    expect(result.rule?.learned_from).toEqual({
      movement_id: "new-movement",
      occurred_on: "2026-12-14",
      concept: "COMPRA TARJETA MERCADONA 03/11/2026",
      matched_rule_id: "rule-existing",
      changed_destination: true,
    });
    // Never rewrites the past: the already-confirmed movement keeps its category.
    expect(pastMovement).toEqual(pastSnapshot);
    expect(pastMovement.category_key).toBe("food.groceries");
    expect(existing.category_key).toBe("food.groceries");
  });

  it("does not create or update a rule when learn_rule is false", () => {
    const existing = rule({ id: "existing", origin: "confirmation" });
    const result = learnRuleFromConfirmation(
      confirmed({ matched_rule_id: "existing", learn_rule: false, category_key: "home.goods" }),
      [existing],
      { now: "2026-12-14T10:00:00.000Z" },
    );
    expect(result.action).toBe("none");
    expect(result.rule).toBeNull();
    expect(existing.category_key).toBe("food.groceries");
  });

  it("does not duplicate a rule when a matched movement keeps the same destination", () => {
    const existing = rule({ id: "existing", origin: "confirmation" });
    const result = learnRuleFromConfirmation(
      confirmed({ matched_rule_id: "existing" }),
      [existing],
      { now: "2026-12-14T10:00:00.000Z" },
    );
    expect(result.action).toBe("none");
    expect(result.rule).toBeNull();
  });

  it("handles two identical rows in one batch without duplicating the rule", () => {
    const rows: ConfirmedMovement[] = [
      confirmed({ id: "row-1", occurred_on: "2026-11-03", amount_minor: -4250 }),
      confirmed({ id: "row-2", occurred_on: "2026-11-03", amount_minor: -4250 }),
    ];
    const ids = ["rule-1", "rule-2", "rule-3"];
    let index = 0;
    const batch = learnRulesFromConfirmations(rows, [], {
      now: "2026-12-14T10:00:00.000Z",
      createId: () => ids[index++]!,
    });

    expect(batch.results.map((result) => result.action)).toEqual(["created", "updated"]);
    expect(batch.rules).toHaveLength(1);
    expect(batch.rules[0]?.id).toBe("rule-1");
    expect(batch.rules[0]?.hits).toBe(1);
    expect(batch.rules[0]?.learned_from?.movement_id).toBe("row-2");
    expect(batch.results[0]?.rule?.id).toBe("rule-1");
    expect(batch.results[1]?.rule?.id).toBe("rule-1");
  });

  it("does not learn from two Bizums confirmed with different categories; the second does not inherit the first", () => {
    const rows: ConfirmedMovement[] = [
      confirmed({
        id: "bizum-1",
        concept: "BIZUM A MARÍA GARCÍA 50,00 EUR",
        occurred_on: "2026-11-03",
        amount_minor: -2500,
        category_key: "food.groceries",
        learn_rule: true,
      }),
      confirmed({
        id: "bizum-2",
        concept: "BIZUM A MARÍA GARCÍA 50,00 EUR",
        occurred_on: "2026-11-04",
        amount_minor: -4000,
        category_key: "food.restaurants",
        learn_rule: true,
      }),
    ];
    const batch = learnRulesFromConfirmations(rows, [], {
      now: "2026-12-14T10:00:00.000Z",
      conceptPatterns: VARIABLE_PATTERNS,
    });

    expect(batch.results.map((result) => result.action)).toEqual(["none", "none"]);
    expect(batch.results.every((result) => result.rule === null)).toBe(true);
    expect(batch.rules).toEqual([]);
    expect(batch.results[0]?.reason).toMatch(/variable/i);

    const second = matchRule(
      movement({
        concept: "BIZUM A MARÍA GARCÍA 50,00 EUR",
        occurred_on: "2026-11-04",
        amount_minor: -4000,
      }),
      batch.rules,
    );
    expect(second.matched).toBe(false);
    expect(second.rule).toBeNull();
  });

  it("unmarking a variable concept lets the next confirmation create the rule", () => {
    const unmarked: ConceptPattern[] = SEEDED_CONCEPT_PATTERNS.map((pattern, index) => ({
      id: `concept-${index}`,
      pattern: pattern.pattern,
      match: pattern.match,
      category_variable: false,
      reason: "Unmarked in the panel",
      source: "panel",
      updated_by: ACCOUNT,
    }));
    const next = learnRuleFromConfirmation(
      confirmed({
        id: "bizum-next",
        concept: "BIZUM ENVIADO A",
        category_key: "food.restaurants",
      }),
      [],
      {
        now: "2026-12-14T10:00:00.000Z",
        ruleId: "rule-next",
        conceptPatterns: unmarked,
      },
    );
    expect(next.action).toBe("created");
    expect(next.rule?.pattern).toBe("enviado a");
    expect(next.rule?.category_key).toBe("food.restaurants");
    expect(next.rule?.id).toBe("rule-next");
  });

  it("still applies and keeps an explicit amount-anchored rule for a variable concept", () => {
    const explicit = rule({
      id: "explicit-bizum",
      origin: "manual",
      pattern: "enviado a",
      amount_minor: -2500,
      category_key: "food.cafes",
    });
    const result = learnRuleFromConfirmation(
      confirmed({
        id: "bizum-explicit",
        concept: "BIZUM ENVIADO A",
        amount_minor: -2500,
        category_key: "food.cafes",
        matched_rule_id: "explicit-bizum",
      }),
      [explicit],
      { now: "2026-12-14T10:00:00.000Z" },
    );
    expect(result.action).toBe("none");
    expect(result.rule).toBeNull();
    expect(explicit.category_key).toBe("food.cafes");
    expect(matchRule(movement({ concept: "BIZUM ENVIADO A", amount_minor: -2500 }), [explicit]).rule?.id).toBe(
      "explicit-bizum",
    );
  });
});
