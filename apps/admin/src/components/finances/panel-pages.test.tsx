import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import OverviewPage from "@027apps/finances/admin/overview/page";
import BankAccountsPage from "@027apps/finances/admin/bank-accounts/page";
import MembersPage from "@027apps/finances/admin/members/page";
import ImportsPage from "@027apps/finances/admin/imports/page";
import RulesPage from "@027apps/finances/admin/rules/page";
import EnvelopesPage from "@027apps/finances/admin/envelopes/page";
import MovementsPage, { type FinancesMovementsScreenInjection } from "@027apps/finances/admin/movements/page";
import CategoriesPage from "@027apps/finances/admin/categories/page";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type { TranslationMap } from "@027apps/i18n/types.js";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const IMPORT = "44444444-4444-4444-8444-444444444444";
const MOVEMENT = "55555555-5555-4555-8555-555555555555";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const RULE = "66666666-6666-4666-8666-666666666666";
const CONCEPT = "88888888-8888-4888-8888-888888888888";
const USER = "33333333-3333-4333-8333-333333333333";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;

function accountRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: ACCOUNT,
    name: "Familia",
    base_currency: "EUR",
    created_by: USER,
    archived_at: null,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    role: "owner",
    orphaned: false,
    ...overrides,
  };
}

function bankRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: BANK,
    account_id: ACCOUNT,
    name: "Cuenta nómina",
    institution: "Banco",
    kind: "checking",
    currency: "EUR",
    iban_last4: "1234",
    archived_at: null,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function movementRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: MOVEMENT,
    import_id: IMPORT,
    account_id: ACCOUNT,
    bank_account_id: BANK,
    occurred_on: "2026-11-03",
    amount_minor: "-4250",
    currency: "EUR",
    concept: "COMPRA MERCADONA",
    normalized_concept: "mercadona",
    dedupe_concept: "compra mercadona",
    normalization_version: 1,
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    matched_rule_id: RULE,
    dedupe_key: "a".repeat(64),
    occurrence: 1,
    created_by: USER,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function fakeDb(options: {
  accounts?: Record<string, unknown>[];
  bankAccounts?: Record<string, unknown>[];
  imports?: Record<string, unknown>[];
  members?: Record<string, unknown>[];
  rules?: Record<string, unknown>[];
  concepts?: Record<string, unknown>[];
  movements?: Record<string, unknown>[];
  totals?: Record<string, unknown>[];
  envelopes?: Record<string, unknown>[];
  connectors?: Record<string, unknown>[];
  profiles?: Record<string, unknown>[];
} = {}) {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db = {
    // One fake router for every query the five pages issue.
    // eslint-disable-next-line complexity
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from public.currencies")) return { rows: [{ code: "EUR" }, { code: "USD" }] };
      if (sql.includes("from public.settings")) return { rows: [{ value: "EUR" }] };
      if (sql.includes("from public.ai_connectors")) return { rows: options.connectors ?? [] };
      if (sql.includes("from public.profiles")) return { rows: options.profiles ?? [] };
      if (sql.includes("from module_finances.imports")) {
        return {
          rows: options.imports ?? [
            {
              id: IMPORT,
              account_id: ACCOUNT,
              bank_account_id: BANK,
              period_start: "2026-11-01",
              period_end: "2026-11-30",
              currency: "EUR",
              movements_created: 2,
              movements_skipped: 1,
              movements_count: 2,
              ai_connector_id: null,
              ai_model: null,
              ai_prompt_version: null,
              checksum_ok: true,
              checksum_ack_reason: null,
              created_by: USER,
              created_at: "2026-12-01T10:00:00.000Z",
            },
          ],
        };
      }
      if (sql.includes("from module_finances.rules")) return { rows: options.rules ?? [] };
      if (sql.includes("from module_finances.concept_patterns")) {
        return {
          rows: options.concepts ?? [
            {
              id: CONCEPT,
              pattern: "bizum",
              match: "prefix",
              category_variable: true,
              reason: "Generic bank pattern: the category is variable by default.",
              source: "seed",
              updated_by: USER,
              created_at: "2026-12-14T09:00:00.000Z",
              updated_at: "2026-12-14T10:00:00.000Z",
            },
          ],
        };
      }
      if (sql.includes("from module_finances.movements")) {
        if (sql.includes("count(*)")) return { rows: [{ total: 30 }] };
        if (sql.includes("group by mv.currency")) return { rows: options.totals ?? [{ currency: "EUR", amount_minor: "-4250" }] };
        return { rows: options.movements ?? [movementRow()] };
      }
      if (sql.includes("from module_finances.memberships") || sql.includes("m.user_id = $2 and m.state = 'active'")) {
        return { rows: [{ role: "owner" }] };
      }
      if (sql.includes("from module_finances.accounts a")) {
        return { rows: options.accounts ?? [accountRow()] };
      }
      if (sql.includes("from module_finances.members")) {
        if (sql.includes("count(*)::int as total") && sql.includes("role = 'owner'")) {
          return { rows: [{ total: 1 }] };
        }
        if (sql.includes("from module_finances.members m\n  left join public.profiles")) {
          return {
            rows: options.members ?? [
              {
                id: "99999999-9999-4999-8999-999999999999",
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
              },
            ],
          };
        }
        if (sql.includes("from module_finances.members\n      where account_id")) {
          return { rows: [{ role: "owner" }] };
        }
        return { rows: [{ role: "owner" }] };
      }
      if (sql.includes("from module_finances.bank_accounts")) {
        return { rows: options.bankAccounts ?? [bankRow()] };
      }
      if (sql.includes("from module_finances.envelopes")) {
        return {
          rows: options.envelopes ?? [
            { id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" },
          ],
        };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

function context(
  db: ReturnType<typeof fakeDb>["db"],
  searchParams: Record<string, string | string[] | undefined> = {},
  role: "admin" | "super_admin" | "user" = "admin",
): ModulePageContext {
  return {
    moduleKey: "finances",
    caller: { kind: "session", userId: USER, role },
    locale: "es",
    messages,
    searchParams,
    db,
  };
}

describe("Finances panel pages", () => {
  it("renders the group chooser at the module root without any group data", async () => {
    const { db, statements } = fakeDb();
    const html = renderToStaticMarkup(
      await OverviewPage({
        context: context(db),
        AccountsPanel: ({ accounts, defaultCurrency, callerRole }) => (
          <p>
            chooser:{accounts.length}:{defaultCurrency}:{callerRole}
          </p>
        ),
      }),
    );
    expect(html).toContain("Elige un grupo");
    expect(html).toContain("chooser:1:EUR:admin");
    expect(html).not.toContain("Importaciones recientes");
    expect(statements.some((entry) => entry.sql.includes("from module_finances.imports"))).toBe(false);
  });

  it("links each chooser group to its Movements workspace and keeps admin visibility rules", async () => {
    const OTHER = "12121212-1212-4212-8212-121212121212";
    const rows = [
      accountRow(),
      accountRow({ id: OTHER, name: "Casa", role: null }),
    ];
    const admin = renderToStaticMarkup(
      await OverviewPage({
        context: context(fakeDb({ accounts: rows }).db),
        AccountsPanel: ({ accounts }) => (
          <p>chooser:{accounts.map((account) => `${account.name}:${account.is_member}`).join("|")}</p>
        ),
      }),
    );
    expect(admin).toContain("chooser:Familia:true|Casa:false");

    const user = renderToStaticMarkup(
      await OverviewPage({
        context: context(fakeDb({ accounts: rows }).db, {}, "user"),
        AccountsPanel: ({ accounts }) => (
          <p>chooser:{accounts.map((account) => `${account.name}:${account.is_member}`).join("|")}</p>
        ),
      }),
    );
    expect(user).toContain("chooser:Familia:true");
    expect(user).not.toContain("Casa:false");

    const fallback = renderToStaticMarkup(
      await OverviewPage({ context: context(fakeDb().db) }),
    );
    expect(fallback).toContain(`href="/panel/finances/movements?account=${ACCOUNT}"`);
  });

  it("renders the bank accounts page for the selected group without reading its financial data", async () => {
    const { db, statements } = fakeDb();
    const html = renderToStaticMarkup(
      await BankAccountsPage({
        context: context(db, { account: ACCOUNT }),
        BankAccountsPanel: ({ account, callerRole }) => (
          <p>
            banks:{account.name}:{account.bank_accounts.length}:{callerRole}
          </p>
        ),
      }),
    );
    expect(html).toContain("Cuentas bancarias");
    expect(html).toContain("banks:Familia:1:admin");
    expect(statements.some((entry) => entry.sql.includes("from module_finances.imports"))).toBe(false);
  });

  it("lets an admin open bank accounts of a non-member group and blocks a normal user", async () => {
    const { db } = fakeDb({ accounts: [accountRow({ role: null, orphaned: true })] });
    const admin = renderToStaticMarkup(
      await BankAccountsPage({
        context: context(db, { account: ACCOUNT }),
        BankAccountsPanel: ({ account }) => <p>banks:{account.name}:{account.role ?? "none"}</p>,
      }),
    );
    expect(admin).toContain("banks:Familia:none");

    const user = renderToStaticMarkup(
      await BankAccountsPage({
        context: context(db, { account: ACCOUNT }, "user"),
        BankAccountsPanel: () => <p>banks:unexpected</p>,
      }),
    );
    expect(user).toContain("Elige un grupo");
    expect(user).not.toContain("banks:unexpected");
  });

  it("renders the bank accounts fallback without injection", async () => {
    const { db } = fakeDb();
    const html = renderToStaticMarkup(
      await BankAccountsPage({ context: context(db, { account: ACCOUNT }) }),
    );
    expect(html).toContain("Cuenta nómina");
  });

  it("asks to choose a group when no account is selected for bank accounts", async () => {
    const { db } = fakeDb();
    const html = renderToStaticMarkup(
      await BankAccountsPage({ context: context(db) }),
    );
    expect(html).toContain("Elige un grupo");
  });

  it("renders the chooser fallback without injection", async () => {
    const { db } = fakeDb({ accounts: [], imports: [] });
    const html = renderToStaticMarkup(await OverviewPage({ context: context(db) }));
    expect(html).toContain("Grupos");
    expect(html).toContain("Aún no hay grupos. Crea antes un grupo y una cuenta bancaria.");
  });

  it("renders members for the selected account without cross-group selectors", async () => {
    const { db } = fakeDb();
    const html = renderToStaticMarkup(
      await MembersPage({
        context: context(db, { account: ACCOUNT }),
        Manager: ({ account, members }) => (
          <p>
            manager:{account.name}:{members.length}
          </p>
        ),
      }),
    );
    expect(html).toContain("Miembros");
    expect(html).toContain("manager:Familia:1");
    expect(html).not.toContain("/panel/finances/members?account=");
  });

  it("lets an admin read members of a non-member or orphaned group and blocks a normal user", async () => {
    const { db, statements } = fakeDb({
      accounts: [accountRow({ role: null, orphaned: true })],
    });
    const admin = renderToStaticMarkup(
      await MembersPage({
        context: context(db, { account: ACCOUNT }),
        Manager: ({ account, members, isSuperAdmin }) => (
          <p>
            manager:{account.name}:{account.role ?? "none"}:{members.length}:{String(isSuperAdmin)}
          </p>
        ),
      }),
    );
    expect(admin).toContain("manager:Familia:none:1:false");
    expect(statements.some((entry) => entry.sql.includes("left join module_finances.members"))).toBe(true);

    const user = renderToStaticMarkup(
      await MembersPage({
        context: context(db, { account: ACCOUNT }, "user"),
        Manager: () => <p>manager:unexpected</p>,
      }),
    );
    expect(user).toContain("Elige un grupo");
    expect(user).not.toContain("manager:unexpected");
  });

  it("renders confirmed imports without file or extraction detail", async () => {
    const { db } = fakeDb({
      connectors: [{ id: RULE, name: "OpenAI primary" }],
      imports: [
        {
          id: IMPORT,
          account_id: ACCOUNT,
          bank_account_id: BANK,
          period_start: "2026-11-01",
          period_end: "2026-11-30",
          currency: "EUR",
          movements_created: 2,
          movements_skipped: 1,
          movements_count: 2,
          ai_connector_id: RULE,
          ai_model: "gpt-5",
          ai_prompt_version: "finances.extract.v1",
          checksum_ok: null,
          checksum_ack_reason: "unverifiable",
          created_by: USER,
          created_at: "2026-12-01T10:00:00.000Z",
        },
      ],
    });
    const html = renderToStaticMarkup(await ImportsPage({ context: context(db, { account: ACCOUNT }) }));
    expect(html).toContain("Importaciones");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("OpenAI primary · gpt-5");
    expect(html).toContain("No se puede comprobar (revisado)");
    expect(html).toContain("Aquí no se guarda ni se muestra ningún archivo de extracto");
  });

  it("renders rules with the warning and injects rules plus concepts", async () => {
    const { db } = fakeDb({
      rules: [
        {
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
          hits: 2,
          last_hit_at: null,
          learned_from: null,
          created_by: USER,
          created_at: "2026-12-01T10:00:00.000Z",
          updated_at: "2026-12-01T10:00:00.000Z",
        },
      ],
      profiles: [{ id: USER, display_name: "Ana" }],
    });
    const html = renderToStaticMarkup(
      await RulesPage({
        context: context(db, { account: ACCOUNT }),
        Manager: ({ rules, concepts, conceptAuthors, envelopes, canEdit }) => (
          <p>
            manager:{rules.length}:{concepts.length}:{conceptAuthors[USER]}:{envelopes.length}:
            {String(canEdit)}
          </p>
        ),
      }),
    );
    expect(html).toContain("Reglas");
    expect(html).toContain("Cambiar una regla solo afecta a las importaciones futuras");
    expect(html).toContain("manager:1:1:Ana:1:true");

    const viewer = renderToStaticMarkup(
      await RulesPage({
        context: context(fakeDb({ accounts: [accountRow({ role: "viewer" })] }).db, {
          account: ACCOUNT,
        }),
        Manager: ({ canEdit }) => <p>canEdit:{String(canEdit)}</p>,
      }),
    );
    expect(viewer).toContain("canEdit:false");
  });

  it("renders the envelopes page for the selected group and passes role and list to the manager", async () => {
    const html = renderToStaticMarkup(
      await EnvelopesPage({
        context: context(fakeDb().db, { account: ACCOUNT }),
        Manager: ({ envelopes, account, canEdit }) => (
          <p>
            envelopes:{account.name}:{envelopes.length}:{envelopes[0]?.name}:{String(canEdit)}
          </p>
        ),
      }),
    );
    expect(html).toContain("Sobres");
    expect(html).toContain("envelopes:Familia:1:Coche:true");

    const viewer = renderToStaticMarkup(
      await EnvelopesPage({
        context: context(fakeDb({ accounts: [accountRow({ role: "viewer" })] }).db, {
          account: ACCOUNT,
        }),
        Manager: ({ canEdit }) => <p>canEdit:{String(canEdit)}</p>,
      }),
    );
    expect(viewer).toContain("canEdit:false");

    const chooser = renderToStaticMarkup(
      await EnvelopesPage({ context: context(fakeDb().db) }),
    );
    expect(chooser).toContain("Elige un grupo");
  });

  it("parses movements filters from the URL and passes totals and pagination", async () => {
    const { db, statements } = fakeDb();
    const html = renderToStaticMarkup(
      await MovementsPage({
        context: context(db, {
          account: ACCOUNT,
          from: "2026-11-01",
          to: "2026-11-30",
          categories: "food.groceries,food.cafes",
          nature: "one_off",
          recurring: "no",
          cost_type: "variable",
          beneficiary: "household",
          reimbursable: "no",
          envelope: "none",
          page: "2",
        }),
        Screen: ({ movements, total, pages, page, filters, totals, bankAccounts }) => (
          <p>
            screen:{movements.length}:{total}:{page}/{pages}:{filters.categories.join("+")}:
            {filters.envelope}:{totals[0]?.amount_minor}:{bankAccounts[BANK]?.name}
          </p>
        ),
      }),
    );
    expect(html).toContain(
      `screen:1:30:2/2:food.groceries+food.cafes:none:-4250:Cuenta nómina`,
    );
    const movementQuery = statements.find((entry) =>
      entry.sql.includes("mv.category_key = any"),
    );
    expect(movementQuery?.params).toContain("2026-11-01");
    expect(movementQuery?.params).toContain("2026-11-30");
    expect(movementQuery?.params).toContainEqual(["food.groceries", "food.cafes"]);
    expect(movementQuery?.sql).toContain("mv.envelope_id is null");
  });

  it("scopes movements to the selected group and passes the bank filter to the use case", async () => {
    const SECOND_BANK = "22222222-2222-4222-8222-333333333333";
    const { db, statements } = fakeDb({
      bankAccounts: [bankRow(), bankRow({ id: SECOND_BANK, name: "Ahorro", kind: "savings" })],
    });
    let captured: FinancesMovementsScreenInjection | null = null;
    renderToStaticMarkup(
      await MovementsPage({
        context: context(db, { account: ACCOUNT, bank_account: SECOND_BANK }),
        Screen: (props) => {
          captured = props;
          return <p>{props.bankAccountId}</p>;
        },
      }),
    );
    expect(captured!.accountId).toBe(ACCOUNT);
    expect(captured!.bankAccountId).toBe(SECOND_BANK);
    const movementQuery = statements.find((entry) =>
      entry.sql.includes("from module_finances.movements"),
    )!;
    expect(movementQuery.sql).toContain("mv.account_id = $2::uuid");
    expect(movementQuery.sql).toContain("mv.bank_account_id = $3::uuid");
    expect(movementQuery.params.slice(1, 3)).toEqual([ACCOUNT, SECOND_BANK]);
    expect(captured!.accounts.map((account) => account.id)).toEqual([ACCOUNT]);
  });

  it("renders the categories catalogue page with localized labels and the injected screen", async () => {
    const { db } = fakeDb();
    const html = renderToStaticMarkup(
      await CategoriesPage({
        context: context(db),
        Screen: ({ catalogue }) => (
          <p>
            categories:{catalogue.groups.length}:{catalogue.leaves.length}:
            {catalogue.groups[0]?.label}:{catalogue.groups[0]?.color_slot}:
            {catalogue.groups[0]?.icon}:{catalogue.leaves[0]?.icon}
          </p>
        ),
      }),
    );
    expect(html).toContain("Categorías");
    expect(html).toContain("Catálogo cerrado de 14 grupos y 69 hojas con sus iconos y colores.");
    expect(html).toContain("categories:14:69:Hogar:teal:house:key");
  });
});
