import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, impersonate, query, withClient } from "../pg.js";
import {
  activateModule,
  compareVersions,
  installModule,
  uninstallModule,
  upgradeModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import {
  changeMemberRole,
  inviteMember,
  leaveAccount,
  listMembers,
  removeMember,
  INVITE_RESPONSE_MESSAGE,
} from "@027apps/finances/service.js";
import { extractStatement } from "@027apps/finances/extraction.js";
import type { Caller } from "@027apps/core/api/types.js";

/** The real Finances package: manifest, digests, DDL, RLS and seed as shipped. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../finances");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const email = (name: string) => `finances-${name}-${Date.now()}-${Math.random()}@test.local`;

async function inRollback(fn: (c: ClientBase) => Promise<void>): Promise<void> {
  await withClient(async (c) => {
    await c.query("BEGIN");
    try {
      await fn(c);
    } finally {
      await c.query("ROLLBACK");
    }
  });
}

function moduleDeps(c: ClientBase): ModulesDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint module_op");
      try {
        const result = await fn(db);
        await c.query("release savepoint module_op");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint module_op");
        throw error;
      }
    },
    moduleRoot: () => ROOT,
    readFile: (path) => readFile(path, "utf8"),
  };
}

function serviceDeps(c: ClientBase) {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return { db, withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => fn(db) };
}

async function session(
  c: ClientBase,
  role: "super_admin" | "admin" | "user",
  name: string = role,
): Promise<Caller & { kind: "session"; email: string }> {
  const address = email(name);
  const { id } = await createTestUser(c, { email: address, role });
  return { kind: "session", userId: id, role, email: address };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin", "root");
  const superAdmin = await session(c, "super_admin", "super");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'finances'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), { ...superAdmin }, "finances", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "finances");
  const owner = await session(c, "user", "owner");
  const { rows } = await query(
    c,
    `insert into module_finances.accounts (name, base_currency, created_by)
     values ('Familia', 'EUR', $1) returning id`,
    [owner.userId],
  );
  const accountId = String(rows[0]!.id);
  const { rows: membership } = await query(
    c,
    `insert into module_finances.members (account_id, user_id, role, state, joined_at)
     values ($1, $2, 'owner', 'active', now()) returning id`,
    [accountId, owner.userId],
  );
  return {
    manifest,
    accountId,
    owner,
    ownerMemberId: String(membership[0]!.id),
    admin,
    superAdmin,
  };
}

describe("finances package", () => {
  it("installs, seeds the closed catalogue and RLS, and uninstalls cleanly", async () => {
    await inRollback(async (c) => {
      const { manifest, admin, superAdmin } = await setup(c);

      const { rows: tables } = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_finances' and table_type = 'BASE TABLE'
          order by table_name`,
      );
      expect(tables.map((row) => row.table_name)).toEqual([
        "accounts",
        "bank_accounts",
        "categories",
        "category_budgets",
        "category_groups",
        "concept_patterns",
        "envelopes",
        "imports",
        "member_events",
        "members",
        "movement_decisions",
        "movements",
        "recurring_series_overrides",
        "rules",
        "statement_reminder_log",
      ]);

      const { rows: rls } = await query(
        c,
        `select t.table_name,
                c.relrowsecurity as enabled
           from information_schema.tables t
           join pg_class c on c.relname = t.table_name
           join pg_namespace n on n.oid = c.relnamespace and n.nspname = t.table_schema
          where t.table_schema = 'module_finances' and t.table_type = 'BASE TABLE'
          order by t.table_name`,
      );
      expect(rls).toHaveLength(15);
      expect(rls.every((row) => row.enabled === true)).toBe(true);

      const { rows: groups } = await query(
        c,
        "select count(*)::int as total from module_finances.category_groups",
      );
      const { rows: categories } = await query(
        c,
        "select count(*)::int as total from module_finances.categories",
      );
      expect(groups[0]!.total).toBe(14);
      expect(categories[0]!.total).toBe(69);

      const { rows: seed } = await query(
        c,
        `select g.key as group_key, g.label as group_label, g.color_slot, g.icon as group_icon,
                cat.key, cat.label, cat.direction, cat.icon
           from module_finances.categories cat
           join module_finances.category_groups g on g.key = cat.group_key
          where cat.key in ('banca.savings', 'banca.pensions', 'finance.fees', 'food.groceries', 'internal.transfer', 'income.salary', 'trabajo.travel')
          order by cat.key`,
      );
      expect(seed).toEqual([
        { group_key: "banca", group_label: "Savings and investment", color_slot: "sky", group_icon: "piggy-bank", key: "banca.pensions", label: "Pensions", direction: "expense", icon: "umbrella" },
        { group_key: "banca", group_label: "Savings and investment", color_slot: "sky", group_icon: "piggy-bank", key: "banca.savings", label: "Savings", direction: "expense", icon: "wallet" },
        { group_key: "finance", group_label: "Finance", color_slot: "blue", group_icon: "landmark", key: "finance.fees", label: "Bank fees and commissions", direction: "expense", icon: "percent" },
        { group_key: "food", group_label: "Food", color_slot: "amber", group_icon: "utensils", key: "food.groceries", label: "Groceries", direction: "expense", icon: "shopping-cart" },
        { group_key: "income", group_label: "Income", color_slot: "lime", group_icon: "trending-up", key: "income.salary", label: "Salary", direction: "income", icon: "money-bag" },
        { group_key: "internal", group_label: "Internal", color_slot: "slate", group_icon: "repeat", key: "internal.transfer", label: "Transfer between accounts", direction: "internal", icon: "arrows-left-right" },
        { group_key: "trabajo", group_label: "Work", color_slot: "indigo", group_icon: "briefcase", key: "trabajo.travel", label: "Travel", direction: "expense", icon: "route" },
      ]);

      const { rows: shoppingLeaves } = await query(
        c,
        `select key, icon, sort_order from module_finances.categories
          where group_key = 'shopping' order by sort_order`,
      );
      expect(shoppingLeaves).toEqual([
        { key: "shopping.clothing", icon: "shirt", sort_order: 35 },
        { key: "shopping.electronics", icon: "laptop", sort_order: 36 },
        { key: "shopping.personal_care", icon: "spray", sort_order: 37 },
        { key: "shopping.home", icon: "armchair", sort_order: 38 },
        { key: "shopping.sports", icon: "dumbbell", sort_order: 39 },
        { key: "shopping.toys", icon: "shapes", sort_order: 40 },
        { key: "shopping.books", icon: "book-open", sort_order: 41 },
        { key: "shopping.gifts", icon: "heart", sort_order: 42 },
        { key: "shopping.jewelry", icon: "sparkles", sort_order: 43 },
        { key: "shopping.pets", icon: "paw", sort_order: 44 },
        { key: "shopping.general", icon: "shopping-bag", sort_order: 45 },
      ]);

      // Every group and leaf carries a non-empty icon key and every group a
      // distinct valid colour slot; envelopes keep their own eight slots.
      const { rows: iconCheck } = await query(
        c,
        `select
           (select count(distinct icon)::int from module_finances.categories) as leaf_icons,
           (select count(distinct icon)::int from module_finances.category_groups) as group_icons,
           (select count(distinct color_slot)::int from module_finances.category_groups) as slots,
           (select count(*)::int from module_finances.categories where icon !~ '^[a-z][a-z0-9-]*$') as bad_leaf_icons,
           (select count(*)::int from module_finances.category_groups
             where icon !~ '^[a-z][a-z0-9-]*$'
                or color_slot not in ('teal','cyan','amber','orange','rose','emerald','violet','fuchsia','blue','sky','slate','red','indigo','lime')) as bad_groups`,
      );
      // Eight shopping leaves reuse palette icons (three of them were group-only
      // icons before), so 63 distinct leaf icons and the same 14 group icons.
      expect(iconCheck[0]).toEqual({
        leaf_icons: 63,
        group_icons: 14,
        slots: 14,
        bad_leaf_icons: 0,
        bad_groups: 0,
      });

      const { rows: localeRows } = await query(
        c,
        `select locale, count(*)::int as total
           from public.translations
          where source = 'module:finances'
          group by locale order by locale`,
      );
      expect(localeRows.map((row) => row.locale).sort()).toEqual([...LOCALES].sort());
      expect(localeRows.every((row) => Number(row.total) >= 74)).toBe(true);

      const { rows: registry } = await query(
        c,
        "select public_names, version from public.module_registry where key = 'finances'",
      );
      expect(registry[0]!.version).toBe("1.14.0");
      const { rows: appliedMigrations } = await query(
        c,
        `select version from public.module_migrations
          where module_key = 'finances' and direction = 'up'
          order by version`,
      );
      expect(
        appliedMigrations.map((row) => String(row.version)).sort(compareVersions),
      ).toEqual([
        "1.0.0",
        "1.1.0",
        "1.2.0",
        "1.3.0",
        "1.4.0",
        "1.5.0",
        "1.6.0",
        "1.7.0",
        "1.8.0",
        "1.9.0",
        "1.10.0",
        "1.11.0",
        "1.12.0",
        "1.13.0",
        "1.14.0",
      ]);

      const { rows: conceptSeed } = await query(
        c,
        `select count(*)::int as total,
                count(*) filter (where category_variable)::int as variable,
                count(*) filter (where source = 'seed')::int as seeded
           from module_finances.concept_patterns`,
      );
      expect(conceptSeed[0]).toEqual({ total: 27, variable: 27, seeded: 27 });

      const { rows: widgetFn } = await query(
        c,
        `select proname from pg_proc
          where pronamespace = 'module_finances'::regnamespace
            and proname in ('widget_imports', 'widget_summary')
          order by proname`,
      );
      expect(widgetFn.map((row) => row.proname)).toEqual(["widget_imports", "widget_summary"]);
      const { rows: demoFn } = await query(
        c,
        `select proname from pg_proc
          where pronamespace = 'module_finances'::regnamespace
            and proname in ('seed_demo', 'clear_demo')
          order by proname`,
      );
      expect(demoFn.map((row) => row.proname)).toEqual(["clear_demo", "seed_demo"]);
      const { rows: demoRegistry } = await query(
        c,
        "select demo from public.module_registry where key = 'finances'",
      );
      expect(demoRegistry[0]!.demo).toEqual({ seed_fn: "seed_demo", clear_fn: "clear_demo" });
      expect(registry[0]!.public_names).toEqual({
        en: "Finances",
        es: "Finanzas",
        ca: "Finances",
        it: "Finanze",
        fr: "Finances",
        de: "Finanzen",
        pt: "Finanças",
        gl: "Finanzas",
        eu: "Finantzak",
      });

      // The five closed attribute domains exist and reject values outside them.
      const { rows: domains } = await query(
        c,
        `select domain_name from information_schema.domains
          where domain_schema = 'module_finances' order by domain_name`,
      );
      expect(domains.map((row) => row.domain_name)).toEqual([
        "beneficiary_domain",
        "cost_type_domain",
        "nature_domain",
        "recurring_domain",
        "reimbursable_domain",
      ]);
      await c.query("savepoint domain_check");
      await expect(
        query(c, "select 'monthly'::module_finances.recurring_domain"),
      ).rejects.toThrow();
      await c.query("rollback to savepoint domain_check");

      // No profile FK can block purging a user: every FK to profiles is set null.
      const { rows: fks } = await query(
        c,
        `select c.conname
           from pg_constraint c
           join pg_class t on t.oid = c.conrelid
           join pg_namespace n on n.oid = t.relnamespace
          where c.contype = 'f' and n.nspname = 'module_finances'
            and c.confrelid = 'public.profiles'::regclass and c.confdeltype <> 'n'`,
      );
      expect(fks).toHaveLength(0);

      await uninstallModule(moduleDeps(c), superAdmin, "finances", manifest, true);
      const { rows: gone } = await query(
        c,
        "select 1 from pg_namespace where nspname = 'module_finances'",
      );
      expect(gone).toHaveLength(0);
      const { rows: copy } = await query(
        c,
        "select 1 from public.translations where source = 'module:finances'",
      );
      expect(copy).toHaveLength(0);
      const { rows: row } = await query(
        c,
        "select 1 from public.module_registry where key = 'finances'",
      );
      expect(row).toHaveLength(0);
    });
  });

  it("lets a member read the account and the category catalogue, and hides another family", async () => {
    await inRollback(async (c) => {
      const { accountId, owner, ownerMemberId } = await setup(c);
      const outsider = await session(c, "user", "outsider");
      await query(
        c,
        `insert into module_finances.bank_accounts (account_id, name, kind, currency)
         values ($1, 'Cuenta nómina', 'checking', 'EUR')`,
        [accountId],
      );
      await query(
        c,
        `insert into module_finances.envelopes (account_id, name, created_by)
         values ($1, 'Coche', $2)`,
        [accountId, owner.userId],
      );
      await query(
        c,
        `insert into module_finances.member_events (account_id, member_id, action, actor_id)
         values ($1, $2, 'added', $3)`,
        [accountId, ownerMemberId, owner.userId],
      );

      await impersonate(c, owner.userId);
      expect((await query(c, "select id from module_finances.accounts")).rows).toHaveLength(1);
      expect(
        (await query(c, "select id from module_finances.members")).rows.map((row) => String(row.id)),
      ).toEqual([ownerMemberId]);
      expect((await query(c, "select id from module_finances.bank_accounts")).rows).toHaveLength(1);
      expect((await query(c, "select id from module_finances.envelopes")).rows).toHaveLength(1);
      expect((await query(c, "select id from module_finances.member_events")).rows).toHaveLength(1);
      // The global catalogue is readable by any authenticated caller.
      expect(
        Number((await query(c, "select count(*)::int as total from module_finances.categories")).rows[0]!.total),
      ).toBe(69);
      // Writes do not go through authenticated: RLS has no write policy.
      const updated = await c.query(
        "update module_finances.accounts set name = 'Hacked' where id = $1",
        [accountId],
      );
      expect(updated.rowCount).toBe(0);

      await c.query("reset role");
      await impersonate(c, outsider.userId);
      expect((await query(c, "select id from module_finances.accounts")).rows).toHaveLength(0);
      expect((await query(c, "select id from module_finances.members")).rows).toHaveLength(0);
      expect((await query(c, "select id from module_finances.bank_accounts")).rows).toHaveLength(0);
      expect((await query(c, "select id from module_finances.envelopes")).rows).toHaveLength(0);
      expect((await query(c, "select id from module_finances.member_events")).rows).toHaveLength(0);
      await expect(
        c.query(
          "insert into module_finances.envelopes (account_id, name) values ($1, 'Coche')",
          [accountId],
        ),
      ).rejects.toThrow();
    });
  });

  it("stores monthly budgets with RLS by membership and personal-group constraints", async () => {
    await inRollback(async (c) => {
      const { accountId, owner } = await setup(c);
      const outsider = await session(c, "user", "budget-outsider");
      await query(
        c,
        `insert into module_finances.category_budgets
           (account_id, group_key, amount_minor, created_by, updated_by)
         values ($1, 'food', 50000, $2, $2)`,
        [accountId, owner.userId],
      );
      const upsert = await query(
        c,
        `insert into module_finances.category_budgets (account_id, group_key, amount_minor)
         values ($1, 'food', 60000)
         on conflict (account_id, group_key) do update set amount_minor = excluded.amount_minor
         returning amount_minor`,
        [accountId],
      );
      expect(Number(upsert.rows[0]!.amount_minor)).toBe(60000);

      for (const groupKey of ["banca", "trabajo", "income", "internal"]) {
        await c.query("savepoint budget_group");
        await expect(
          query(
            c,
            `insert into module_finances.category_budgets (account_id, group_key, amount_minor)
             values ($1, $2, 1000)`,
            [accountId, groupKey],
          ),
        ).rejects.toThrow();
        await c.query("rollback to savepoint budget_group");
      }
      await c.query("savepoint budget_zero");
      await expect(
        query(
          c,
          `insert into module_finances.category_budgets (account_id, group_key, amount_minor)
           values ($1, 'home', 0)`,
          [accountId],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint budget_zero");

      await impersonate(c, owner.userId);
      const mine = await query(
        c,
        "select group_key, amount_minor from module_finances.category_budgets",
      );
      expect(
        mine.rows.map((row) => ({
          group_key: row.group_key,
          amount_minor: Number(row.amount_minor),
        })),
      ).toEqual([{ group_key: "food", amount_minor: 60000 }]);
      const updated = await c.query(
        "update module_finances.category_budgets set amount_minor = 1 where account_id = $1",
        [accountId],
      );
      expect(updated.rowCount).toBe(0);

      await c.query("reset role");
      await impersonate(c, outsider.userId);
      expect(
        (await query(c, "select id from module_finances.category_budgets")).rows,
      ).toHaveLength(0);
      await expect(
        c.query(
          `insert into module_finances.category_budgets (account_id, group_key, amount_minor)
           values ($1, 'home', 1000)`,
          [accountId],
        ),
      ).rejects.toThrow();
    });
  });

  it("scopes the home widget summary to the first active group by name", async () => {
    await inRollback(async (c) => {
      const { accountId, owner } = await setup(c);
      const { rows: alfaRows } = await query(
        c,
        `insert into module_finances.accounts (name, base_currency, created_by)
         values ('Alfa', 'EUR', $1) returning id`,
        [owner.userId],
      );
      const alfaId = String(alfaRows[0]!.id);
      await query(
        c,
        `insert into module_finances.members (account_id, user_id, role, state, joined_at)
         values ($1, $2, 'owner', 'active', now())`,
        [alfaId, owner.userId],
      );
      const bankFor = async (name: string, account: string) => {
        const { rows } = await query(
          c,
          `insert into module_finances.bank_accounts (account_id, name, kind, currency)
           values ($1, $2, 'checking', 'EUR') returning id`,
          [account, name],
        );
        return String(rows[0]!.id);
      };
      const bankFamilia = await bankFor("Familia bank", accountId);
      const bankAlfa = await bankFor("Alfa bank", alfaId);
      const importFor = async (account: string, bank: string) => {
        const { rows } = await query(
          c,
          `insert into module_finances.imports
             (account_id, bank_account_id, period_start, period_end, currency,
              movements_created, movements_skipped, checksum_ok, created_by)
           values ($1, $2, '2026-12-01', '2026-12-31', 'EUR', 1, 0, true, $3)
           returning id`,
          [account, bank, owner.userId],
        );
        return String(rows[0]!.id);
      };
      const importFamilia = await importFor(accountId, bankFamilia);
      const importAlfa = await importFor(alfaId, bankAlfa);
      const movement = async (
        label: string,
        importId: string,
        account: string,
        bank: string,
        amount: number,
        category: string,
      ) =>
        query(
          c,
          `insert into module_finances.movements
             (import_id, account_id, bank_account_id, occurred_on, amount_minor, currency,
              concept, normalized_concept, dedupe_concept, normalization_version,
              category_key, nature, recurring, cost_type, beneficiary, reimbursable,
              dedupe_key, occurrence, created_by)
           values ($1, $2, $3, current_date, $4, 'EUR', $5, $5, $5, 1,
                   $6, 'one_off', 'no', 'variable', 'household', 'no',
                   repeat(md5($5), 2), 1, $7)`,
          [importId, account, bank, amount, label, category, owner.userId],
        );
      await movement("ALFA", importAlfa, alfaId, bankAlfa, -10000, "food.groceries");
      await movement("FAMILIA", importFamilia, accountId, bankFamilia, -20000, "home.goods");
      await query(
        c,
        `insert into module_finances.category_budgets (account_id, group_key, amount_minor)
         values ($1, 'food', 50000), ($2, 'home', 50000)`,
        [alfaId, accountId],
      );
      await c.query("set local search_path = module_finances");
      const { rows } = await query(c, "select widget_summary($1::uuid) as data", [owner.userId]);
      const data = rows[0]!.data as {
        value: number;
        month_total_minor: number;
        imports_this_month: number;
        budgets: Array<{ group_key: string; spent_minor: number }>;
        recent_imports: Array<{ account_id: string }>;
      };
      expect(Number(data.value)).toBe(10000);
      expect(Number(data.month_total_minor)).toBe(10000);
      expect(Number(data.imports_this_month)).toBe(1);
      expect(data.budgets.map((budget) => budget.group_key)).toEqual(["food"]);
      expect(Number(data.budgets[0]!.spent_minor)).toBe(10000);
      expect(data.recent_imports.every((entry) => entry.account_id === alfaId)).toBe(true);
    });
  });

  it("stores recurring series overrides with RLS by membership and status/key constraints", async () => {
    await inRollback(async (c) => {
      const { accountId, owner } = await setup(c);
      const outsider = await session(c, "user", "recurring-outsider");
      await query(
        c,
        `insert into module_finances.recurring_series_overrides
           (account_id, series_key, status, updated_by)
         values ($1, 'netflix', 'confirmed', $2)`,
        [accountId, owner.userId],
      );
      const upsert = await query(
        c,
        `insert into module_finances.recurring_series_overrides (account_id, series_key, status)
         values ($1, 'netflix', 'muted')
         on conflict (account_id, series_key) do update set status = excluded.status
         returning status`,
        [accountId],
      );
      expect(upsert.rows[0]!.status).toBe("muted");

      await c.query("savepoint recurring_bad_status");
      await expect(
        query(
          c,
          `insert into module_finances.recurring_series_overrides (account_id, series_key, status)
           values ($1, 'agua', 'hidden')`,
          [accountId],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint recurring_bad_status");

      for (const key of ["", "Netflix", "netflix!"]) {
        await c.query("savepoint recurring_bad_key");
        await expect(
          query(
            c,
            `insert into module_finances.recurring_series_overrides (account_id, series_key, status)
             values ($1, $2, 'muted')`,
            [accountId, key],
          ),
        ).rejects.toThrow();
        await c.query("rollback to savepoint recurring_bad_key");
      }

      await impersonate(c, owner.userId);
      const mine = await query(
        c,
        "select series_key, status from module_finances.recurring_series_overrides",
      );
      expect(mine.rows).toEqual([{ series_key: "netflix", status: "muted" }]);
      const updated = await c.query(
        "update module_finances.recurring_series_overrides set status = 'confirmed' where account_id = $1",
        [accountId],
      );
      expect(updated.rowCount).toBe(0);

      await c.query("reset role");
      await impersonate(c, outsider.userId);
      expect(
        (await query(c, "select series_key from module_finances.recurring_series_overrides")).rows,
      ).toHaveLength(0);
      await expect(
        c.query(
          `insert into module_finances.recurring_series_overrides (account_id, series_key, status)
           values ($1, 'agua', 'muted')`,
          [accountId],
        ),
      ).rejects.toThrow();
    });
  });

  it("enforces the member rules and audits every write", async () => {
    await inRollback(async (c) => {
      const { accountId, owner, ownerMemberId } = await setup(c);
      const other = await session(c, "user", "other");
      const viewer = await session(c, "user", "viewer");
      await query(
        c,
        `insert into module_finances.members (account_id, user_id, role, state, joined_at)
         values ($1, $2, 'viewer', 'active', now())`,
        [accountId, viewer.userId],
      );

      // Invite by email adds an active member with the chosen role.
      await inviteMember(serviceDeps(c), owner.userId, accountId, {
        email: other.email,
        role: "member",
      });
      const listed = await listMembers(serviceDeps(c), owner.userId, accountId);
      expect(listed.map((row) => row.role).sort()).toEqual(["member", "owner", "viewer"]);
      const otherMember = listed.find((row) => row.user_id === other.userId)!;

      // A viewer can read but not write.
      await expect(
        inviteMember(serviceDeps(c), viewer.userId, accountId, { email: viewer.email }),
      ).rejects.toMatchObject({ code: "forbidden" });
      await expect(
        changeMemberRole(serviceDeps(c), other.userId, accountId, ownerMemberId, "viewer"),
      ).rejects.toMatchObject({ code: "forbidden" });

      // The last owner cannot be demoted, removed or leave.
      await expect(
        changeMemberRole(serviceDeps(c), owner.userId, accountId, ownerMemberId, "member"),
      ).rejects.toMatchObject({ code: "conflict", details: { reason: "last_owner" } });
      await expect(
        removeMember(serviceDeps(c), owner.userId, accountId, ownerMemberId),
      ).rejects.toMatchObject({ code: "conflict", details: { reason: "last_owner" } });
      await expect(leaveAccount(serviceDeps(c), owner.userId, accountId)).rejects.toMatchObject({
        code: "conflict",
        details: { reason: "last_owner" },
      });

      // Promote another owner, then the first can be demoted and leave.
      const promoted = await changeMemberRole(
        serviceDeps(c),
        owner.userId,
        accountId,
        otherMember.id,
        "owner",
      );
      expect(promoted.role).toBe("owner");
      const demoted = await changeMemberRole(
        serviceDeps(c),
        owner.userId,
        accountId,
        ownerMemberId,
        "member",
      );
      expect(demoted.role).toBe("member");
      await leaveAccount(serviceDeps(c), owner.userId, accountId);

      // Remove the remaining non-owner member.
      await removeMember(serviceDeps(c), other.userId, accountId, String(listed.find((row) => row.role === "viewer")!.id));

      const { rows: events } = await query(
        c,
        `select action, member_id, actor_id, detail
           from module_finances.member_events
          where account_id = $1 order by created_at asc, id asc`,
        [accountId],
      );
      expect(events.map((row) => row.action).sort()).toEqual([
        "added",
        "left",
        "removed",
        "role_changed",
        "role_changed",
      ]);
      expect(events.every((row) => row.actor_id !== null)).toBe(true);
      const details = events.map((row) => row.detail);
      expect(details).toContainEqual({ role_before: "member", role_after: "owner" });
      expect(details).toContainEqual({ role_before: "owner", role_after: "member" });
    });
  });

  it("invites by email without revealing whether the account exists", async () => {
    await inRollback(async (c) => {
      const { accountId, owner } = await setup(c);
      const known = await session(c, "user", "known");
      const unknown = email("missing");

      const existing = await inviteMember(serviceDeps(c), owner.userId, accountId, {
        email: known.email,
      });
      const missing = await inviteMember(serviceDeps(c), owner.userId, accountId, {
        email: unknown,
      });

      expect(existing).toEqual({ message: INVITE_RESPONSE_MESSAGE });
      expect(missing).toEqual({ message: INVITE_RESPONSE_MESSAGE });
      expect(existing).toEqual(missing);

      const { rows: members } = await query(
        c,
        "select user_id from module_finances.members where account_id = $1 order by created_at",
        [accountId],
      );
      expect(members.map((row) => String(row.user_id))).toEqual([owner.userId, known.userId]);
      const { rows: events } = await query(
        c,
        "select count(*)::int as total from module_finances.member_events where account_id = $1 and action = 'added'",
        [accountId],
      );
      expect(events[0]!.total).toBe(1);
    });
  });

  it("stores rules with RLS, unique confirmation signature and learned_from traceability", async () => {
    await inRollback(async (c) => {
      const { accountId, owner } = await setup(c);
      const outsider = await session(c, "user", "rules-outsider");
      const { rows: banks } = await query(
        c,
        `insert into module_finances.bank_accounts (account_id, name, kind, currency)
         values ($1, 'Cuenta nómina', 'checking', 'EUR') returning id`,
        [accountId],
      );
      const bankAccountId = String(banks[0]!.id);
      const learnedFrom = {
        movement_id: "movement-1",
        occurred_on: "2026-11-03",
        concept: "COMPRA TARJETA MERCADONA 03/11/2026",
        matched_rule_id: null,
        changed_destination: false,
      };
      const { rows: inserted } = await query(
        c,
        `insert into module_finances.rules
           (account_id, origin, pattern, match, category_key, nature, recurring,
            cost_type, beneficiary, reimbursable, normalization_version, learned_from)
         values ($1, 'confirmation', 'mercadona', 'exact', 'food.groceries', 'one_off',
                 'no', 'variable', 'household', 'no', 1, $2::jsonb)
         returning id, learned_from, active, precedence, hits`,
        [accountId, JSON.stringify(learnedFrom)],
      );
      expect(inserted[0]!.learned_from).toEqual(learnedFrom);
      expect(inserted[0]!.active).toBe(true);
      expect(inserted[0]!.precedence).toBe(0);
      expect(inserted[0]!.hits).toBe(0);

      // The unique signature treats NULL bank_account_id/amount_minor as equal.
      await c.query("savepoint duplicate_rule");
      await expect(
        query(
          c,
          `insert into module_finances.rules
             (account_id, origin, pattern, match, category_key, nature, recurring,
              cost_type, beneficiary, reimbursable, normalization_version)
           values ($1, 'manual', 'mercadona', 'exact', 'food.groceries', 'one_off',
                   'no', 'variable', 'household', 'no', 1)`,
          [accountId],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint duplicate_rule");

      await impersonate(c, owner.userId);
      expect((await query(c, "select id from module_finances.rules")).rows).toHaveLength(1);
      const updated = await c.query(
        "update module_finances.rules set category_key = 'home.goods' where id = $1",
        [String(inserted[0]!.id)],
      );
      expect(updated.rowCount).toBe(0);

      await c.query("reset role");
      await impersonate(c, outsider.userId);
      expect((await query(c, "select id from module_finances.rules")).rows).toHaveLength(0);
      await c.query("savepoint outsider_rule");
      await expect(
        c.query(
          `insert into module_finances.rules
             (account_id, origin, pattern, category_key, nature, recurring, cost_type,
              beneficiary, reimbursable, normalization_version)
           values ($1, 'manual', 'otro', 'food.groceries', 'one_off', 'no', 'variable',
                   'household', 'no', 1)`,
          [accountId],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint outsider_rule");

      await c.query("reset role");
      await query(
        c,
        `insert into module_finances.rules
           (account_id, bank_account_id, origin, pattern, match, amount_minor, category_key,
            nature, recurring, cost_type, beneficiary, reimbursable, normalization_version)
         values ($1, $2, 'manual', 'seguro mapfre poliza', 'exact', -48000,
                 'vehicle.insurance', 'one_off', 'no', 'fixed', 'household', 'no', 1)`,
        [accountId, bankAccountId],
      );
      const { rows: anchor } = await query(
        c,
        `select amount_minor, bank_account_id, learned_from from module_finances.rules
          where account_id = $1 and amount_minor = -48000`,
        [accountId],
      );
      expect(String(anchor[0]!.bank_account_id)).toBe(bankAccountId);
      expect(anchor[0]!.amount_minor).toBe("-48000");
    });
  });

  it("isolates imports, movements and decisions between accounts and denies writes", async () => {
    await inRollback(async (c) => {
      const { accountId, owner } = await setup(c);
      const outsider = await session(c, "user", "ledger-outsider");
      const { rows: banks } = await query(
        c,
        `insert into module_finances.bank_accounts (account_id, name, kind, currency)
         values ($1, 'Cuenta aislamiento', 'checking', 'EUR') returning id`,
        [accountId],
      );
      const bankId = String(banks[0]!.id);
      const { rows: imports } = await query(
        c,
        `insert into module_finances.imports
           (account_id, bank_account_id, period_start, period_end, currency,
            movements_created, movements_skipped, checksum_ok, created_by)
         values ($1, $2, '2026-11-01', '2026-11-30', 'EUR', 1, 0, true, $3)
         returning id`,
        [accountId, bankId, owner.userId],
      );
      const importId = String(imports[0]!.id);
      const { rows: movements } = await query(
        c,
        `insert into module_finances.movements
           (import_id, account_id, bank_account_id, occurred_on, amount_minor, currency,
            concept, normalized_concept, dedupe_concept, normalization_version,
            category_key, nature, recurring, cost_type, beneficiary, reimbursable,
            dedupe_key, occurrence, created_by)
         values ($1, $2, $3, '2026-11-03', -4250, 'EUR', 'COMPRA MERCADONA',
                 'mercadona', 'COMPRA MERCADONA', 1, 'food.groceries', 'one_off',
                 'no', 'variable', 'household', 'no',
                 repeat(md5('finances-rls-movement'), 2), 1, $4)
         returning id`,
        [importId, accountId, bankId, owner.userId],
      );
      const movementId = String(movements[0]!.id);
      await query(
        c,
        `insert into module_finances.movement_decisions
           (movement_id, account_id, actor_id, action)
         values ($1, $2, $3, 'override')`,
        [movementId, accountId, owner.userId],
      );

      await impersonate(c, owner.userId);
      expect((await query(c, "select id from module_finances.imports")).rows).toHaveLength(1);
      expect((await query(c, "select id from module_finances.movements")).rows).toHaveLength(1);
      expect(
        (await query(c, "select id from module_finances.movement_decisions")).rows,
      ).toHaveLength(1);
      const updated = await c.query(
        "update module_finances.movements set category_key = 'home.goods' where id = $1",
        [movementId],
      );
      expect(updated.rowCount).toBe(0);

      await c.query("reset role");
      await impersonate(c, outsider.userId);
      expect((await query(c, "select id from module_finances.imports")).rows).toHaveLength(0);
      expect((await query(c, "select id from module_finances.movements")).rows).toHaveLength(0);
      expect(
        (await query(c, "select id from module_finances.movement_decisions")).rows,
      ).toHaveLength(0);
      await c.query("savepoint outsider_ledger");
      await expect(
        c.query(
          `insert into module_finances.movements
             (account_id, bank_account_id, occurred_on, amount_minor, currency,
              concept, normalized_concept, dedupe_concept, normalization_version,
              category_key, nature, recurring, cost_type, beneficiary, reimbursable,
              dedupe_key, occurrence)
           values ($1, $2, '2026-11-04', -1000, 'EUR', 'OTRO', 'otro', 'OTRO', 1,
                   'otros.varios', 'one_off', 'no', 'variable', 'household', 'no',
                   repeat(md5('outsider'), 2), 1)`,
          [accountId, bankId],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint outsider_ledger");
    });
  });

  it("extracts a tabular statement with real rules and writes nothing", async () => {
    await inRollback(async (c) => {
      const { accountId, owner } = await setup(c);
      const { rows: banks } = await query(
        c,
        `insert into module_finances.bank_accounts (account_id, name, kind, currency)
         values ($1, 'Cuenta nómina', 'checking', 'EUR') returning id`,
        [accountId],
      );
      const bankAccountId = String(banks[0]!.id);
      await query(
        c,
        `insert into module_finances.rules
           (account_id, origin, pattern, match, category_key, nature, recurring,
            cost_type, beneficiary, reimbursable, normalization_version)
         values ($1, 'confirmation', 'mercadona', 'exact', 'food.groceries', 'one_off',
                 'no', 'variable', 'household', 'no', 1)`,
        [accountId],
      );
      const counts = async () => {
        const { rows } = await query(
          c,
          `select
             (select count(*)::int from module_finances.accounts) as accounts,
             (select count(*)::int from module_finances.members) as members,
             (select count(*)::int from module_finances.member_events) as member_events,
             (select count(*)::int from module_finances.bank_accounts) as bank_accounts,
             (select count(*)::int from module_finances.envelopes) as envelopes,
             (select count(*)::int from module_finances.rules) as rules,
             (select count(*)::int from module_finances.imports) as imports,
             (select count(*)::int from module_finances.movements) as movements,
             (select count(*)::int from module_finances.movement_decisions) as movement_decisions,
             (select count(*)::int from module_finances.category_groups) as category_groups,
             (select count(*)::int from module_finances.categories) as categories,
             (select count(*)::int from public.ai_usage) as ai_usage`,
        );
        return rows[0];
      };
      const before = await counts();
      const bytes = await readFile(
        resolve(ROOT, "src/extraction/fixtures/sabadell.csv"),
      );
      const review = await extractStatement(
        {
          db: serviceDeps(c).db,
          settingsEncryptionKey: Buffer.alloc(32, 3).toString("base64"),
          now: () => new Date("2026-11-08T10:00:00.000Z"),
        },
        {
          accountId,
          bankAccountId,
          userId: owner.userId,
          file: { bytes, name: "sabadell.csv", mime: "text/csv" },
        },
      );

      expect(review.row_count).toBe(3);
      expect(review.rows[0]).toMatchObject({ category_key: "food.groceries", confidence: "high" });
      expect(review.rows[1]).toMatchObject({ category_key: null, confidence: "medium" });
      expect(review.checksum.status).toBe("ok");
      expect(review.profile!.amount_decimal).toBe(",");
      // Every module table, including the 1.2.0 imports/movements/decisions,
      // and ai_usage stay untouched: extraction writes nothing.
      expect(await counts()).toEqual(before);
    });
  });

  it("extracts PDF statements with a text layer and through the vision fake without writing module tables", async () => {
    await inRollback(async (c) => {
      const { accountId, owner } = await setup(c);
      const { rows: banks } = await query(
        c,
        `insert into module_finances.bank_accounts (account_id, name, kind, currency)
         values ($1, 'Cuenta PDF', 'checking', 'EUR') returning id`,
        [accountId],
      );
      const bankAccountId = String(banks[0]!.id);
      const counts = async () => {
        const { rows } = await query(
          c,
          `select
             (select count(*)::int from module_finances.accounts) as accounts,
             (select count(*)::int from module_finances.members) as members,
             (select count(*)::int from module_finances.member_events) as member_events,
             (select count(*)::int from module_finances.bank_accounts) as bank_accounts,
             (select count(*)::int from module_finances.envelopes) as envelopes,
             (select count(*)::int from module_finances.rules) as rules,
             (select count(*)::int from module_finances.imports) as imports,
             (select count(*)::int from module_finances.movements) as movements,
             (select count(*)::int from module_finances.movement_decisions) as movement_decisions,
             (select count(*)::int from module_finances.category_groups) as category_groups,
             (select count(*)::int from module_finances.categories) as categories,
             (select count(*)::int from public.ai_usage) as ai_usage`,
        );
        return rows[0];
      };
      const before = await counts();
      const deps = {
        db: serviceDeps(c).db,
        settingsEncryptionKey: Buffer.alloc(32, 3).toString("base64"),
        now: () => new Date("2026-11-08T10:00:00.000Z"),
      };

      const textBytes = await readFile(resolve(ROOT, "src/extraction/fixtures/statement-text.pdf"));
      const textReview = await extractStatement(deps, {
        accountId,
        bankAccountId,
        userId: owner.userId,
        file: { bytes: textBytes, name: "statement-text.pdf", mime: "application/pdf" },
      });
      expect(textReview.format).toBe("pdf");
      expect(textReview.row_count).toBe(3);
      expect(textReview.checksum.status).toBe("ok");
      expect(await counts()).toEqual(before);

      const answer = {
        statement: {
          period_start: "2026-11-01",
          period_end: "2026-11-30",
          currency: "EUR",
          opening_balance_minor: 100000,
          closing_balance_minor: 103750,
          total_in_minor: 5000,
          total_out_minor: -1250,
          bank_name: "Banco",
          account_last4: "1234",
        },
        movements: [
          {
            occurred_on: "2026-11-02",
            amount_minor: -1250,
            balance_after_minor: 98750,
            concept: "PANADERIA",
            category_key: "food.groceries",
            nature: "one_off",
            recurring: "no",
            cost_type: "variable",
            model_estimate: 0.91,
          },
          {
            occurred_on: "2026-11-04",
            amount_minor: 5000,
            balance_after_minor: 103750,
            concept: "TRANSFERENCIA RECIBIDA",
            category_key: null,
            nature: "transfer",
            recurring: "no",
            cost_type: "variable",
            model_estimate: null,
          },
        ],
        warnings: [],
      };
      const scanBytes = await readFile(resolve(ROOT, "src/extraction/fixtures/statement-scanned.pdf"));
      const scanReview = await extractStatement(
        {
          ...deps,
          gateway: {
            complete: async () => ({
              json: answer,
              connectorId: "66666666-6666-4666-8666-111111111111",
              model: "gpt-4.1-mini",
              usage: { inputTokens: 500, outputTokens: 120, costMicros: 440 },
            }),
          },
          selection: {
            primary: {
              connectorId: "66666666-6666-4666-8666-111111111111",
              model: "gpt-4.1-mini",
              inputPriceMicrosPerMtok: 1_000_000,
              outputPriceMicrosPerMtok: 1_000_000,
              maxInputTokens: 8000,
              maxOutputTokens: 2000,
            },
            fallbacks: [],
          },
        },
        {
          accountId,
          bankAccountId,
          userId: owner.userId,
          file: { bytes: scanBytes, name: "statement-scanned.pdf", mime: "application/pdf" },
        },
      );
      expect(scanReview.format).toBe("pdf");
      expect(scanReview.row_count).toBe(2);
      expect(scanReview.rows[0]).toMatchObject({ category_key: "food.groceries" });
      expect(scanReview.checksum.status).toBe("ok");
      expect(await counts()).toEqual(before);
    });
  });

  it("upgrades a 1.7.0 palette to 1.8.0 with 14 distinct colours and reverses cleanly", async () => {
    await inRollback(async (c) => {
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as {
        version: string;
        migrations: { version: string }[];
        [key: string]: unknown;
      };
      const admin = await session(c, "admin", "palette-admin");
      const superAdmin = await session(c, "super_admin", "palette-super");
      const { rows: installed } = await query(
        c,
        "select 1 from public.module_registry where key = 'finances'",
      );
      if (installed[0]) {
        await uninstallModule(moduleDeps(c), superAdmin, "finances", manifest, true);
      }
      const previous = {
        ...manifest,
        version: "1.7.0",
        migrations: manifest.migrations.filter((migration) =>
          compareVersions(migration.version, "1.8.0") < 0,
        ),
      };
      await installModule(moduleDeps(c), admin, previous);
      await activateModule(moduleDeps(c), admin, "finances");

      // The previous manifest's 1.0.0 SQL is edited in place on this branch, so
      // narrow the fresh check back to the 1.7.0 eight-token constraint to
      // reproduce the installation 1.8.0 actually upgrades.
      await c.query(
        `alter table module_finances.category_groups
           drop constraint category_groups_color_slot_check`,
      );
      await c.query(
        `alter table module_finances.category_groups
           add constraint category_groups_color_slot_check
           check (color_slot in ('teal', 'indigo', 'violet', 'amber', 'rose', 'emerald', 'sky', 'slate'))`,
      );
      const { rows: before } = await query(
        c,
        "select count(distinct color_slot)::int as slots from module_finances.category_groups",
      );
      expect(before[0]!.slots).toBe(8);
      await c.query("savepoint palette_before_upgrade");
      await expect(
        query(
          c,
          "update module_finances.category_groups set color_slot = 'fuchsia' where key = 'home'",
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint palette_before_upgrade");

      const upgraded = await upgradeModule(moduleDeps(c), admin, "finances", manifest);
      expect(upgraded.version).toBe("1.14.0");

      const { rows: groups } = await query(
        c,
        "select key, color_slot from module_finances.category_groups order by sort_order",
      );
      expect(groups).toEqual([
        { key: "home", color_slot: "teal" },
        { key: "utilities", color_slot: "cyan" },
        { key: "food", color_slot: "amber" },
        { key: "vehicle", color_slot: "orange" },
        { key: "health", color_slot: "rose" },
        { key: "family", color_slot: "emerald" },
        { key: "leisure", color_slot: "violet" },
        { key: "shopping", color_slot: "fuchsia" },
        { key: "finance", color_slot: "blue" },
        { key: "banca", color_slot: "sky" },
        { key: "internal", color_slot: "slate" },
        { key: "income", color_slot: "lime" },
        { key: "otros", color_slot: "red" },
        { key: "trabajo", color_slot: "indigo" },
      ]);
      expect(new Set(groups.map((group) => group.color_slot)).size).toBe(14);

      const { rows: groupConstraint } = await query(
        c,
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conrelid = 'module_finances.category_groups'::regclass
            and conname = 'category_groups_color_slot_check'`,
      );
      const groupDefinition = String(groupConstraint[0]!.definition);
      for (const slot of [
        "teal",
        "cyan",
        "amber",
        "orange",
        "rose",
        "emerald",
        "violet",
        "fuchsia",
        "blue",
        "sky",
        "slate",
        "red",
        "indigo",
        "lime",
      ]) {
        expect(groupDefinition, slot).toContain(`'${slot}'`);
      }
      const { rows: envelopeConstraint } = await query(
        c,
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conrelid = 'module_finances.envelopes'::regclass
            and conname = 'envelopes_color_slot_check'`,
      );
      const envelopeDefinition = String(envelopeConstraint[0]!.definition);
      expect(envelopeDefinition).toContain("'teal'");
      expect(envelopeDefinition).not.toContain("'fuchsia'");

      const downSql = await readFile(resolve(ROOT, "sql/009-category-palette.down.sql"), "utf8");
      await c.query("set local search_path = module_finances, public");
      await c.query(downSql);
      const { rows: reverted } = await query(
        c,
        `select count(distinct color_slot)::int as slots,
                string_agg(color_slot, ',' order by key) as palette
           from module_finances.category_groups`,
      );
      expect(reverted[0]!.slots).toBe(8);
      expect(reverted[0]!.palette).toContain("slate");
      await c.query("savepoint palette_after_downgrade");
      await expect(
        query(
          c,
          "update module_finances.category_groups set color_slot = 'fuchsia' where key = 'home'",
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint palette_after_downgrade");
    });
  });

  it("upgrades a 1.12.0 catalogue to 1.14.0 with shopping and transfers leaves and reverses cleanly", async () => {
    await inRollback(async (c) => {
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as {
        version: string;
        migrations: { version: string }[];
        [key: string]: unknown;
      };
      const admin = await session(c, "admin", "shopping-admin");
      const superAdmin = await session(c, "super_admin", "shopping-super");
      const { rows: installed } = await query(
        c,
        "select 1 from public.module_registry where key = 'finances'",
      );
      if (installed[0]) {
        await uninstallModule(moduleDeps(c), superAdmin, "finances", manifest, true);
      }
      const previous = {
        ...manifest,
        version: "1.12.0",
        migrations: manifest.migrations.filter((migration) =>
          compareVersions(migration.version, "1.13.0") < 0,
        ),
      };
      await installModule(moduleDeps(c), admin, previous);
      await activateModule(moduleDeps(c), admin, "finances");
      const before = await query(
        c,
        "select count(*)::int as total from module_finances.categories",
      );
      expect(before.rows[0]!.total).toBe(60);

      const upgraded = await upgradeModule(moduleDeps(c), admin, "finances", manifest);
      expect(upgraded.version).toBe("1.14.0");
      const { rows: after } = await query(
        c,
        `select key, sort_order from module_finances.categories
          where group_key = 'shopping' order by sort_order`,
      );
      expect(after.map((row) => row.key)).toEqual([
        "shopping.clothing",
        "shopping.electronics",
        "shopping.personal_care",
        "shopping.home",
        "shopping.sports",
        "shopping.toys",
        "shopping.books",
        "shopping.gifts",
        "shopping.jewelry",
        "shopping.pets",
        "shopping.general",
      ]);
      // Existing rows keep their original sort_order; the new rows follow
      // personal_care inside shopping.
      const financeFees = await query(
        c,
        "select sort_order from module_finances.categories where key = 'finance.fees'",
      );
      expect(financeFees.rows[0]!.sort_order).toBe(38);
      expect(
        Number((await query(c, "select count(*)::int as total from module_finances.categories")).rows[0]!.total),
      ).toBe(69);
      // Re-running the up migration is idempotent.
      const upSql = await readFile(resolve(ROOT, "sql/014-shopping-categories.sql"), "utf8");
      await c.query("set local search_path = module_finances, public");
      await c.query(upSql);
      expect(
        Number((await query(c, "select count(*)::int as total from module_finances.categories")).rows[0]!.total),
      ).toBe(69);

      const transferLeaf = await query(
        c,
        "select key, label, sort_order from module_finances.categories where key = 'otros.transferencias'",
      );
      expect(transferLeaf.rows).toEqual([
        { key: "otros.transferencias", label: "Transfers", sort_order: 62 },
      ]);

      const downSql = await readFile(
        resolve(ROOT, "sql/014-shopping-categories.down.sql"),
        "utf8",
      );
      await c.query(downSql);
      expect(
        Number((await query(c, "select count(*)::int as total from module_finances.categories")).rows[0]!.total),
      ).toBe(61);
      const { rows: removed } = await query(
        c,
        `select count(*)::int as total from module_finances.categories
          where key in ('shopping.home', 'shopping.sports', 'shopping.toys', 'shopping.books',
                        'shopping.gifts', 'shopping.jewelry', 'shopping.pets', 'shopping.general')`,
      );
      expect(removed[0]!.total).toBe(0);

      const transferDown = await readFile(
        resolve(ROOT, "sql/015-other-transfers.down.sql"),
        "utf8",
      );
      await c.query(transferDown);
      expect(
        Number((await query(c, "select count(*)::int as total from module_finances.categories")).rows[0]!.total),
      ).toBe(60);
    });
  });
});
