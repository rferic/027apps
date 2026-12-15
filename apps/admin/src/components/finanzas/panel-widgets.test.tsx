import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finanzas/catalogue.js";
import type { AccountView } from "@027apps/finanzas/accounts.js";
import type { MemberView } from "@027apps/finanzas/members.js";
import type { Rule } from "@027apps/finanzas/rules.js";
import type { ConceptPatternView } from "@027apps/finanzas/concepts.js";
import type { EnvelopeOption, MovementView } from "@027apps/finanzas/movements.js";
import { FinanzasAccountsPanel } from "./accounts-panel";
import { FinanzasMembersManager } from "./members-manager";
import { FinanzasRulesManager } from "./rules-manager";
import { FinanzasMovementsScreen, movementsQueryString } from "./movements-screen";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finanzas/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;
const catalogue = localizedCatalogue("es");

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ARCHIVED_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const USER = "33333333-3333-4333-8333-333333333333";
const MEMBER = "99999999-9999-4999-8999-999999999999";
const RULE = "66666666-6666-4666-8666-666666666666";
const MANUAL_RULE = "66666666-6666-4666-8666-777777777777";
const CONCEPT = "88888888-8888-4888-8888-888888888888";
const MOVEMENT = "55555555-5555-4555-8555-555555555555";

function bank(id = BANK, accountId = ACCOUNT) {
  return {
    id,
    account_id: accountId,
    name: "Cuenta nómina",
    institution: "Banco",
    kind: "checking" as const,
    currency: "EUR",
    iban_last4: "1234",
    archived_at: null,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
  };
}

const accounts: AccountView[] = [
  {
    id: ACCOUNT,
    name: "Familia",
    base_currency: "EUR",
    role: "owner",
    is_member: true,
    orphaned: false,
    created_by: USER,
    archived_at: null,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    bank_accounts: [bank()],
  },
  {
    id: ARCHIVED_ACCOUNT,
    name: "Antigua",
    base_currency: "EUR",
    role: "owner",
    is_member: true,
    orphaned: false,
    created_by: USER,
    archived_at: "2026-12-02T10:00:00.000Z",
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-02T10:00:00.000Z",
    bank_accounts: [],
  },
];

const ownerMember: MemberView = {
  id: MEMBER,
  account_id: ACCOUNT,
  user_id: USER,
  role: "owner",
  state: "active",
  display_name: "Ana",
  email: "ana@example.com",
  joined_at: "2026-12-01T10:00:00.000Z",
  left_at: null,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-01T10:00:00.000Z",
};

function rule(overrides: Partial<Rule> = {}): Rule {
  return {
    id: RULE,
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
    normalization_version: 1,
    hits: 3,
    last_hit_at: null,
    learned_from: null,
    created_by: USER,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

const concept: ConceptPatternView = {
  id: CONCEPT,
  pattern: "bizum",
  match: "prefix",
  category_variable: true,
  reason: "Generic bank pattern: the category is variable by default.",
  source: "seed",
  updated_by: USER,
  created_at: "2026-12-14T09:00:00.000Z",
  updated_at: "2026-12-14T10:00:00.000Z",
};

const envelopes: EnvelopeOption[] = [
  { id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" },
];

const movement: MovementView = {
  id: MOVEMENT,
  import_id: null,
  account_id: ACCOUNT,
  bank_account_id: BANK,
  occurred_on: "2026-11-03",
  amount_minor: -4250,
  currency: "EUR",
  concept: "COMPRA MERCADONA",
  normalized_concept: "mercadona",
  category_key: "food.groceries",
  nature: "one_off",
  recurring: "no",
  cost_type: "variable",
  beneficiary: "household",
  reimbursable: "no",
  envelope_id: ENVELOPE,
  matched_rule_id: RULE,
  occurrence: 1,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-01T10:00:00.000Z",
};

describe("Finances accounts panel", () => {
  it("lists accounts, bank accounts and archived accounts with owner actions", () => {
    const html = renderToStaticMarkup(
      <FinanzasAccountsPanel
        accounts={accounts}
        currencies={["EUR", "USD"]}
        defaultCurrency="EUR"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("Añadir cuenta bancaria");
    expect(html).toContain("Archivar cuenta");
    expect(html).toContain("Cuentas archivadas");
    expect(html).toContain("Antigua");
    expect(html).toContain("Nueva cuenta");
  });

  it("hides write actions from a viewer and shows the empty state", () => {
    const viewer = {
      ...accounts[0]!,
      id: ARCHIVED_ACCOUNT,
      role: "viewer" as const,
      bank_accounts: [],
    };
    const html = renderToStaticMarkup(
      <FinanzasAccountsPanel
        accounts={[viewer]}
        currencies={["EUR"]}
        defaultCurrency="EUR"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Lector");
    expect(html).toContain("Sin cuentas bancarias");
    expect(html).not.toContain(`data-testid="finanzas-add-bank-${ARCHIVED_ACCOUNT}"`);
    expect(html).not.toContain(`data-testid="finanzas-archive-account-${ARCHIVED_ACCOUNT}"`);
  });
});

describe("Finances members manager", () => {
  it("lets an owner add, change roles, remove and leave", () => {
    const html = renderToStaticMarkup(
      <FinanzasMembersManager
        account={accounts[0]!}
        members={[ownerMember]}
        currentUserId={USER}
        isSuperAdmin={false}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Miembros de Familia");
    expect(html).toContain("Añadir miembro por correo");
    expect(html).toContain("Salir de la cuenta");
    expect(html).toContain("/panel/invitations");
    expect(html).toContain("Ana");
  });

  it("shows read-only for a viewer and the super_admin owner assignment for an orphaned account", () => {
    const viewer: MemberView = { ...ownerMember, id: "99999999-9999-4999-8999-111111111111", user_id: USER, role: "viewer" };
    const readOnly = renderToStaticMarkup(
      <FinanzasMembersManager
        account={accounts[0]!}
        members={[viewer]}
        currentUserId={USER}
        isSuperAdmin={false}
        messages={messages}
        locale="es"
      />,
    );
    expect(readOnly).toContain("Lector");
    expect(readOnly).not.toContain("Añadir miembro por correo");
    expect(readOnly).not.toContain("Salir de la cuenta");

    const orphaned = renderToStaticMarkup(
      <FinanzasMembersManager
        account={{ ...accounts[0]!, orphaned: true }}
        members={[]}
        currentUserId="99999999-9999-4999-8999-222222222222"
        isSuperAdmin
        messages={messages}
        locale="es"
      />,
    );
    expect(orphaned).toContain("Esta cuenta no tiene propietario activo.");
    expect(orphaned).toContain("Asignar propietario por correo");
    expect(orphaned).toContain("Como superadministrador");
  });
});

describe("Finances rules manager", () => {
  it("renders rules, manual-only delete and the variable concept dictionary", () => {
    const html = renderToStaticMarkup(
      <FinanzasRulesManager
        rules={[rule(), rule({ id: MANUAL_RULE, origin: "manual", pattern: "taller", active: false })]}
        accounts={[{ id: ACCOUNT, name: "Familia" }]}
        catalogue={catalogue}
        concepts={[concept]}
        conceptAuthors={{ [USER]: "Ana" }}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("mercadona");
    expect(html).toContain("taller");
    expect(html).toContain("Silenciada");
    expect(html).toContain("Silenciar");
    expect(html).toContain("Activar");
    expect(html).toContain(`data-testid="finanzas-delete-rule-${MANUAL_RULE}"`);
    expect(html).not.toContain(`data-testid="finanzas-delete-rule-${RULE}"`);
    expect(html).toContain("Conceptos variables");
    expect(html).toContain("bizum");
    expect(html).toContain("Ana");
    expect(html).toContain("Marcar como fijo");
  });
});

describe("Finances movements screen", () => {
  const filters = {
    from: "2026-11-01",
    to: "2026-11-30",
    categories: ["food.groceries"],
    nature: "one_off",
    recurring: null,
    cost_type: null,
    beneficiary: null,
    reimbursable: null,
    envelope: ENVELOPE,
  };

  it("renders table columns, chips, result count/total and pagination links", () => {
    const html = renderToStaticMarkup(
      <FinanzasMovementsScreen
        movements={[movement]}
        total={30}
        totals={[{ currency: "EUR", amount_minor: -4250 }]}
        page={1}
        pages={2}
        filters={filters}
        catalogue={catalogue}
        envelopes={envelopes}
        bankAccounts={{ [BANK]: { name: "Cuenta nómina", account: "Familia" } }}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Filtros");
    expect(html).toContain("30 movimientos");
    expect(html).toContain("Total:");
    expect(html).toContain("Alimentación › Supermercado");
    expect(html).toContain("Familia · Cuenta nómina");
    expect(html).toContain("Sobre: Coche");
    expect(html).toContain("Desde 1 nov 2026");
    expect(html).toContain(`data-testid="finanzas-filter-chips"`);
    expect(html).toContain(`data-testid="finanzas-movement-row-${MOVEMENT}"`);
    expect(html).toContain("/panel/finanzas/movements?");
    expect(html).toContain("page=2");
  });

  it("builds the URL query from filters and resets page on filter change", () => {
    expect(movementsQueryString(filters, 1)).toBe(
      `/panel/finanzas/movements?from=2026-11-01&to=2026-11-30&categories=food.groceries&nature=one_off&envelope=${ENVELOPE}`,
    );
    expect(movementsQueryString({ ...filters, categories: [] }, 3)).toContain("page=3");
    expect(movementsQueryString({ ...filters, categories: [] }, 3)).toContain("from=2026-11-01");
  });

  it("renders the empty state and no pagination control on a single empty page", () => {
    const html = renderToStaticMarkup(
      <FinanzasMovementsScreen
        movements={[]}
        total={0}
        totals={[]}
        page={1}
        pages={1}
        filters={{ ...filters, from: null, to: null, categories: [], nature: null, envelope: null }}
        catalogue={catalogue}
        envelopes={envelopes}
        bankAccounts={{}}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Aún no hay movimientos confirmados.");
    expect(html).not.toContain('aria-label="Paginación"');
  });
});
