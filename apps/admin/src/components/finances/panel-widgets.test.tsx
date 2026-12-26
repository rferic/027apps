import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { AccountView } from "@027apps/finances/accounts.js";
import type { MemberView } from "@027apps/finances/members.js";
import type { Rule } from "@027apps/finances/rules.js";
import type { ConceptPatternView } from "@027apps/finances/concepts.js";
import type { EnvelopeOption, MovementView } from "@027apps/finances/movements.js";
import { FinancesAccountsPanel, accountCreatedNotice } from "./accounts-panel";
import { FinancesBankAccountsPanel } from "./bank-accounts-panel";
import { FinancesMembersManager } from "./members-manager";
import { FinancesRulesManager } from "./rules-manager";
import { FinancesMovementsScreen, movementsQueryString } from "./movements-screen";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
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
    statement_reminder_enabled: true,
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
  it("lists the groups with their bank accounts and archived groups, and enters on Movements", () => {
    const html = renderToStaticMarkup(
      <FinancesAccountsPanel
        accounts={accounts}
        currencies={["EUR", "USD"]}
        defaultCurrency="EUR"
        callerRole="admin"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("Grupos archivados");
    expect(html).toContain("Antigua");
    expect(html).toContain("Nuevo grupo");
    expect(html).toContain("Entrar al grupo");
    expect(html).toContain(`href="/panel/finances/movements?account=${ACCOUNT}"`);
    expect(html).not.toContain("Añadir cuenta bancaria");
    expect(html).not.toContain("Archivar grupo");
    expect(html).not.toContain("Limpiar datos importados");
    expect(html).not.toContain('data-testid="finances-bank-reminder-' + BANK + '"');
  });

  it("shows the owner email field only to panel admins", () => {
    for (const role of ["admin", "super_admin"] as const) {
      const html = renderToStaticMarkup(
        <FinancesAccountsPanel
          accounts={accounts}
          currencies={["EUR"]}
          defaultCurrency="EUR"
          callerRole={role}
          messages={messages}
          locale="es"
        />,
      );
      expect(html).toContain("Propietario (correo)");
      expect(html).toContain("Déjalo vacío para que seas el propietario; escribe el correo de otra persona para crear el grupo a su nombre.");
      expect(html).toContain('data-testid="finances-account-owner-email"');
      expect(html).toMatch(/data-testid="finances-account-owner-email"[^>]*value=""/);
      expect(html).not.toContain("Serás el propietario de este grupo; podrás invitar a más personas en Miembros.");
    }

    const userHtml = renderToStaticMarkup(
      <FinancesAccountsPanel
        accounts={accounts}
        currencies={["EUR"]}
        defaultCurrency="EUR"
        callerRole="user"
        messages={messages}
        locale="es"
      />,
    );
    expect(userHtml).toContain("Serás el propietario de este grupo; podrás invitar a más personas en Miembros.");
    expect(userHtml).not.toContain('data-testid="finances-account-owner-email"');
    expect(userHtml).not.toContain("Propietario (correo)");
  });

  it("announces an account created for another owner and keeps the self notice", () => {
    const tr = (text: string, params?: Record<string, string | number>) =>
      t(text, messages, params);
    const otherOwner = {
      ...accounts[0]!,
      role: null,
      is_member: false,
    };
    expect(accountCreatedNotice({ account: otherOwner, ownerEmail: "ana@example.com" }, tr)).toBe(
      "Grupo creado para ana@example.com.",
    );
    expect(accountCreatedNotice({ account: accounts[0]!, ownerEmail: "ana@example.com" }, tr)).toBe(
      "Grupo creado.",
    );
    expect(accountCreatedNotice({ account: accounts[0]! }, tr)).toBe("Grupo creado.");
  });

  it("asks the keyboard to capitalize the group name field", () => {
    const html = renderToStaticMarkup(
      <FinancesAccountsPanel
        accounts={accounts}
        currencies={["EUR"]}
        defaultCurrency="EUR"
        callerRole="admin"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toMatch(/id="finances-account-name"[^>]*autoCapitalize="words"/);
    expect(html).not.toMatch(/id="finances-account-owner-email"[^>]*autoCapitalize/);
  });

  it("shows the empty group state", () => {
    const html = renderToStaticMarkup(
      <FinancesAccountsPanel
        accounts={[]}
        currencies={["EUR"]}
        defaultCurrency="EUR"
        callerRole="user"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Aún no hay grupos. Crea antes un grupo y una cuenta bancaria.");
    expect(html).toContain('data-testid="finances-new-account"');
  });
});

describe("Finances bank accounts panel", () => {
  function bankAccount(overrides: Record<string, unknown> = {}) {
    return {
      ...accounts[0]!,
      ...overrides,
    };
  }

  it("lists bank accounts with name, bank, kind, currency, last4, reminder switch and back links", () => {
    const account = bankAccount({
      bank_accounts: [
        {
          ...bank(),
          statement_reminder_enabled: true,
        },
      ],
    });
    const html = renderToStaticMarkup(
      <FinancesBankAccountsPanel
        account={account}
        callerRole="user"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Cuentas bancarias");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("Banco");
    expect(html).toContain("Cuenta corriente");
    expect(html).toContain("EUR");
    expect(html).toContain("···1234");
    expect(html).toContain('data-testid="finances-add-bank-' + ACCOUNT + '"');
    expect(html).toContain('data-testid="finances-bank-reminder-' + BANK + '"');
    expect(html).not.toMatch(
      new RegExp(`data-testid="finances-bank-reminder-${BANK}"[^>]*disabled`),
    );
    expect(html).toContain("Recordatorio de extracto pendiente");
    expect(html).toContain(`href="/panel/finances/movements?account=${ACCOUNT}"`);
    expect(html).toContain(`href="/panel/finances/report?account=${ACCOUNT}"`);
    expect(html).toContain('data-testid="finances-reset-account-' + ACCOUNT + '"');
    expect(html).toContain('data-testid="finances-archive-account-' + ACCOUNT + '"');
    expect(html).toContain('data-testid="finances-confirm-reset-account"');
    expect(html).toMatch(/data-testid="finances-confirm-reset-account"[^>]*disabled=""/);
  });

  it("asks the keyboard to capitalize the bank name and institution fields", () => {
    const html = renderToStaticMarkup(
      <FinancesBankAccountsPanel
        account={bankAccount()}
        callerRole="user"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toMatch(/id="finances-bank-name"[^>]*autoCapitalize="words"/);
    expect(html).toMatch(/id="finances-bank-institution"[^>]*autoCapitalize="words"/);
  });

  it("shows the empty state with the add action for writers and a read-only empty state for viewers", () => {
    const emptyOwner = renderToStaticMarkup(
      <FinancesBankAccountsPanel
        account={bankAccount({ bank_accounts: [] })}
        callerRole="user"
        messages={messages}
        locale="es"
      />,
    );
    expect(emptyOwner).toContain('data-testid="finances-no-bank-accounts"');
    expect(emptyOwner).toContain("Sin cuentas bancarias");
    expect(emptyOwner).toContain('data-testid="finances-add-bank-' + ACCOUNT + '"');

    const emptyViewer = renderToStaticMarkup(
      <FinancesBankAccountsPanel
        account={bankAccount({ role: "viewer", bank_accounts: [] })}
        callerRole="user"
        messages={messages}
        locale="es"
      />,
    );
    expect(emptyViewer).toContain("Sin cuentas bancarias");
    expect(emptyViewer).not.toContain('data-testid="finances-add-bank-' + ACCOUNT + '"');
  });

  it("shows the reminder switch read-only to a viewer and hides every write action", () => {
    const viewer = bankAccount({ role: "viewer" });
    const html = renderToStaticMarkup(
      <FinancesBankAccountsPanel
        account={viewer}
        callerRole="user"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Lector");
    expect(html).toMatch(
      new RegExp(`data-testid="finances-bank-reminder-${BANK}"[^>]*disabled`),
    );
    expect(html).not.toContain('data-testid="finances-add-bank-' + ACCOUNT + '"');
    expect(html).not.toContain('data-testid="finances-archive-account-' + ACCOUNT + '"');
    expect(html).not.toContain('data-testid="finances-reset-account-' + ACCOUNT + '"');
  });

  it("lets members manage bank accounts and reminders without owner-only group actions", () => {
    const member = bankAccount({ role: "member", orphaned: false });
    const html = renderToStaticMarkup(
      <FinancesBankAccountsPanel
        account={member}
        callerRole="user"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain('data-testid="finances-add-bank-' + ACCOUNT + '"');
    expect(html).not.toMatch(
      new RegExp(`data-testid="finances-bank-reminder-${BANK}"[^>]*disabled`),
    );
    expect(html).not.toContain('data-testid="finances-archive-account-' + ACCOUNT + '"');
    expect(html).not.toContain('data-testid="finances-reset-account-' + ACCOUNT + '"');
  });

  it("hides writes from a non-member panel admin", () => {
    const stranger = bankAccount({ role: null, is_member: false });
    const html = renderToStaticMarkup(
      <FinancesBankAccountsPanel
        account={stranger}
        callerRole="admin"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Cuenta nómina");
    expect(html).not.toContain('data-testid="finances-add-bank-' + ACCOUNT + '"');
    expect(html).toMatch(
      new RegExp(`data-testid="finances-bank-reminder-${BANK}"[^>]*disabled`),
    );
  });
});

describe("Finances members manager", () => {
  it("lets an owner add, change roles, remove and leave", () => {
    const html = renderToStaticMarkup(
      <FinancesMembersManager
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
    expect(html).toContain("Salir del grupo");
    expect(html).toContain("/panel/invitations");
    expect(html).toContain("Ana");
  });

  it("shows read-only for a viewer and the super_admin owner assignment for an orphaned account", () => {
    const viewer: MemberView = { ...ownerMember, id: "99999999-9999-4999-8999-111111111111", user_id: USER, role: "viewer" };
    const readOnly = renderToStaticMarkup(
      <FinancesMembersManager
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
    expect(readOnly).not.toContain("Salir del grupo");

    const orphaned = renderToStaticMarkup(
      <FinancesMembersManager
        account={{ ...accounts[0]!, orphaned: true }}
        members={[]}
        currentUserId="99999999-9999-4999-8999-222222222222"
        isSuperAdmin
        messages={messages}
        locale="es"
      />,
    );
    expect(orphaned).toContain("Este grupo no tiene propietario activo.");
    expect(orphaned).toContain("Asignar propietario por correo");
    expect(orphaned).toContain("Como superadministrador");
  });
});

describe("Finances rules manager", () => {
  it("renders rules, manual-only delete and the variable concept dictionary", () => {
    const html = renderToStaticMarkup(
      <FinancesRulesManager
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
    expect(html).toContain(`data-testid="finances-delete-rule-${MANUAL_RULE}"`);
    expect(html).not.toContain(`data-testid="finances-delete-rule-${RULE}"`);
    expect(html).toContain("Conceptos variables");
    expect(html).toContain("bizum");
    expect(html).toContain("Ana");
    expect(html).toContain("Marcar como fijo");
  });
});

describe("Finances movements screen", () => {
  const filters = {
    concept: null,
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
      <FinancesMovementsScreen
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
    expect(html).toContain(`data-testid="finances-filter-chips"`);
    expect(html).toContain(`data-testid="finances-movement-row-${MOVEMENT}"`);
    expect(html).toContain("/panel/finances/movements?");
    expect(html).toContain("page=2");
  });

  it("builds the URL query from filters and resets page on filter change", () => {
    expect(movementsQueryString(filters, 1)).toBe(
      `/panel/finances/movements?from=2026-11-01&to=2026-11-30&categories=food.groceries&nature=one_off&envelope=${ENVELOPE}`,
    );
    expect(movementsQueryString({ ...filters, categories: [] }, 3)).toContain("page=3");
    expect(movementsQueryString({ ...filters, categories: [] }, 3)).toContain("from=2026-11-01");
  });

  it("renders the empty state and no pagination control on a single empty page", () => {
    const html = renderToStaticMarkup(
      <FinancesMovementsScreen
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
