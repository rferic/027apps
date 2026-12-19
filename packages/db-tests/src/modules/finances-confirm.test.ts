import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";
import { confirmImport, type ConfirmImportRowInput } from "@027apps/finances/confirm.js";
import { extractStatement } from "@027apps/finances/extraction.js";
import type { ReviewRow, StatementReview } from "@027apps/finances/extraction/types.js";

/** Real Finances confirmation use case against the local Postgres stack. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../finances");
const MASTER_KEY = Buffer.alloc(32, 3).toString("base64");
const NOW = new Date("2026-11-08T10:00:00.000Z");
const email = (name: string) => `finances-confirm-${name}-${Date.now()}-${Math.random()}@test.local`;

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

function dbOf(c: ClientBase) {
  return { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
}

function moduleDeps(c: ClientBase): ModulesDeps {
  const db = dbOf(c);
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

function useCaseDeps(c: ClientBase, now: () => Date = () => NOW) {
  const db = dbOf(c);
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint finances_confirm");
      try {
        const result = await fn(db);
        await c.query("release savepoint finances_confirm");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint finances_confirm");
        throw error;
      }
    },
    settingsEncryptionKey: MASTER_KEY,
    now,
  };
}

async function session(
  c: ClientBase,
  role: "super_admin" | "admin" | "user",
  name: string,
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
    await uninstallModule(moduleDeps(c), superAdmin, "finances", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "finances");

  const owner = await session(c, "user", "owner");
  const { rows: accounts } = await query(
    c,
    `insert into module_finances.accounts (name, base_currency, created_by)
     values ('Familia', 'EUR', $1) returning id`,
    [owner.userId],
  );
  const accountId = String(accounts[0]!.id);
  await query(
    c,
    `insert into module_finances.members (account_id, user_id, role, state, joined_at)
     values ($1, $2, 'owner', 'active', now())`,
    [accountId, owner.userId],
  );
  const { rows: banks } = await query(
    c,
    `insert into module_finances.bank_accounts (account_id, name, kind, currency)
     values ($1, 'Cuenta nómina', 'checking', 'EUR') returning id`,
    [accountId],
  );
  return { accountId, bankAccountId: String(banks[0]!.id), owner, admin, superAdmin };
}

async function extract(
  c: ClientBase,
  ids: { accountId: string; bankAccountId: string; userId: string },
  csv: string,
): Promise<StatementReview> {
  return extractStatement(
    {
      db: dbOf(c),
      settingsEncryptionKey: MASTER_KEY,
      now: () => NOW,
    },
    {
      accountId: ids.accountId,
      bankAccountId: ids.bankAccountId,
      userId: ids.userId,
      file: { bytes: Buffer.from(csv, "utf8"), name: "extracto.csv", mime: "text/csv" },
    },
  );
}

function confirmRows(
  rows: ReviewRow[],
  overrides: (row: ReviewRow, index: number) => Partial<ConfirmImportRowInput> = () => ({}),
): ConfirmImportRowInput[] {
  return rows.map((row, index) => ({
    row_id: row.row_id,
    occurred_on: row.occurred_on,
    amount_minor: row.amount_minor,
    concept: row.concept,
    category_key: row.category_key ?? "otros.varios",
    nature: row.nature ?? "one_off",
    recurring: row.recurring ?? "no",
    cost_type: row.cost_type ?? "variable",
    beneficiary: row.beneficiary ?? "household",
    reimbursable: row.reimbursable ?? "no",
    envelope_id: row.envelope_id ?? null,
    occurrence: row.occurrence,
    ...overrides(row, index),
  }));
}

const DUPLICATE_CSV = [
  "Fecha;Concepto;Importe",
  "03/11/2026;CAFE CENTRAL;-3,50",
  "03/11/2026;CAFE CENTRAL;-3,50",
  "",
].join("\n");

const BALANCED_CAFE_CSV = [
  "Saldo inicial;1.000,00",
  "Fecha;Concepto;Importe;Saldo",
  "03/11/2026;CAFE CENTRAL;-3,50;996,50",
  "04/11/2026;CAFE CENTRAL;-4,00;992,50",
  "Saldo final;992,50",
  "",
].join("\n");

const BROKEN_TOTAL_CSV = [
  "Saldo inicial;1.000,00",
  "Fecha;Concepto;Importe;Saldo",
  "03/11/2026;COMPRA TARJETA MERCADONA;-25,00;975,00",
  "04/11/2026;FARMACIA;-25,00;950,00",
  "Saldo final;900,00",
  "",
].join("\n");

async function counts(c: ClientBase, accountId: string) {
  const { rows } = await query(
    c,
    `select
       (select count(*)::int from module_finances.imports where account_id = $1) as imports,
       (select count(*)::int from module_finances.movements where account_id = $1) as movements,
       (select count(*)::int from module_finances.rules where account_id = $1) as rules`,
    [accountId],
  );
  return rows[0] as { imports: number; movements: number; rules: number };
}

function testDedupeKey(input: {
  accountId: string;
  bankAccountId: string;
  occurredOn: string;
  amountMinor: number;
  concept: string;
}): string {
  const material = [
    input.accountId,
    input.bankAccountId,
    input.occurredOn,
    String(input.amountMinor),
    input.concept.trim().toLowerCase().replace(/\s+/g, " "),
  ].join("|");
  return createHash("sha256").update(material).digest("hex");
}

describe("finances import confirmation", () => {
  it("creates two movements from two identical rows with occurrence 1 and 2", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const review = await extract(c, ids, DUPLICATE_CSV);
      expect(review.rows).toHaveLength(2);
      expect(review.rows.every((row) => row.identical_in_batch)).toBe(true);
      expect(review.checksum_ok).toBeNull();

      const rows = confirmRows(review.rows, () => ({ category_key: "food.cafes" }));
      const deps = useCaseDeps(c);

      await expect(
        confirmImport(deps, owner.userId, {
          review_token: review.review_token,
          rows,
        }),
      ).rejects.toMatchObject({
        code: "conflict",
        details: { reason: "checksum_ack_required", expected_reason: "unverifiable" },
      });
      expect(await counts(c, accountId)).toEqual({ imports: 0, movements: 0, rules: 0 });

      const result = await confirmImport(deps, owner.userId, {
        review_token: review.review_token,
        rows,
        acknowledge_checksum: true,
        reason: "unverifiable",
      });
      expect(result.created).toBe(2);
      expect(result.skipped).toEqual([]);

      const { rows: movements } = await query(
        c,
        `select id, import_id, account_id, bank_account_id, occurred_on, amount_minor,
                currency, concept, normalized_concept, dedupe_concept, dedupe_key,
                occurrence, category_key, beneficiary, reimbursable, created_by
           from module_finances.movements
          where account_id = $1
          order by occurrence`,
        [accountId],
      );
      expect(movements).toHaveLength(2);
      expect(movements.map((row) => Number(row.occurrence))).toEqual([1, 2]);
      expect(String(movements[0]!.id)).not.toBe(String(movements[1]!.id));
      expect(String(movements[0]!.dedupe_key)).toHaveLength(64);
      expect(String(movements[0]!.dedupe_key)).toBe(String(movements[1]!.dedupe_key));
      expect(movements[0]).toMatchObject({
        import_id: result.import_id,
        account_id: accountId,
        bank_account_id: bankAccountId,
        currency: "EUR",
        normalized_concept: "cafe central",
        dedupe_concept: "cafe central",
        category_key: "food.cafes",
        beneficiary: "household",
        reimbursable: "no",
        created_by: owner.userId,
      });

      const { rows: imports } = await query(
        c,
        `select account_id, bank_account_id, period_start, period_end, currency,
                movements_created, movements_skipped, checksum_ok, checksum_ack_reason,
                ai_connector_id, created_by
           from module_finances.imports where id = $1`,
        [result.import_id],
      );
      expect(imports).toHaveLength(1);
      expect(imports[0]).toMatchObject({
        account_id: accountId,
        bank_account_id: bankAccountId,
        currency: "EUR",
        movements_created: 2,
        movements_skipped: 0,
        checksum_ok: null,
        checksum_ack_reason: "unverifiable",
        ai_connector_id: null,
        created_by: owner.userId,
      });

      const { rows: rules } = await query(
        c,
        `select id, account_id, bank_account_id, origin, pattern, match, amount_minor,
                category_key, hits, learned_from
           from module_finances.rules where account_id = $1`,
        [accountId],
      );
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({
        account_id: accountId,
        bank_account_id: null,
        origin: "confirmation",
        pattern: "cafe central",
        match: "exact",
        amount_minor: null,
        category_key: "food.cafes",
      });
      // Both identical rows learn the same rule: the first creates it and the
      // second updates it (same signature), so the final traceability is the
      // second row's hit on the already-created rule.
      expect(rules[0]!.hits).toBe(1);
      expect(rules[0]!.learned_from).toMatchObject({
        occurred_on: "2026-11-03",
        matched_rule_id: String(rules[0]!.id),
        changed_destination: false,
      });
    });
  });

  it("re-importing the same file returns no review rows and cannot be confirmed again", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const deps = useCaseDeps(c);
      const firstReview = await extract(c, ids, DUPLICATE_CSV);
      const rows = confirmRows(firstReview.rows, () => ({ category_key: "food.cafes" }));
      const first = await confirmImport(deps, owner.userId, {
        review_token: firstReview.review_token,
        rows,
        acknowledge_checksum: true,
        reason: "unverifiable",
      });
      expect(first.created).toBe(2);

      const secondReview = await extract(c, ids, DUPLICATE_CSV);
      expect(secondReview.rows).toEqual([]);
      expect(secondReview.row_count).toBe(0);
      expect(secondReview.already_imported_count).toBe(2);
      expect(secondReview.already_imported_all).toBe(true);

      await expect(
        confirmImport(deps, owner.userId, {
          review_token: secondReview.review_token,
          rows: [],
          acknowledge_checksum: true,
          reason: "unverifiable",
        }),
      ).rejects.toMatchObject({
        code: "validation_failed",
        details: { reason: "invalid_rows" },
      });

      // A zero-row token cannot confirm a row crafted by the client either.
      await expect(
        confirmImport(deps, owner.userId, {
          review_token: secondReview.review_token,
          rows: rows.slice(0, 1),
          acknowledge_checksum: true,
          reason: "unverifiable",
        }),
      ).rejects.toMatchObject({
        code: "validation_failed",
        details: { reason: "invalid_rows" },
      });

      expect(await counts(c, accountId)).toEqual({ imports: 1, movements: 2, rules: 1 });
      const { rows: movements } = await query(
        c,
        "select occurrence from module_finances.movements where account_id = $1 order by occurrence",
        [accountId],
      );
      expect(movements.map((row) => Number(row.occurrence))).toEqual([1, 2]);
    });
  });

  it("keeps the new identical row when the database already has one of the pair", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const deps = useCaseDeps(c);
      const singleCafeCsv = [
        "Fecha;Concepto;Importe",
        "03/11/2026;CAFE CENTRAL;-3,50",
        "",
      ].join("\n");
      const firstReview = await extract(c, ids, singleCafeCsv);
      expect(firstReview.rows).toHaveLength(1);
      const first = await confirmImport(deps, owner.userId, {
        review_token: firstReview.review_token,
        rows: confirmRows(firstReview.rows, () => ({ category_key: "food.cafes" })),
        acknowledge_checksum: true,
        reason: "unverifiable",
      });
      expect(first.created).toBe(1);

      const secondReview = await extract(c, ids, DUPLICATE_CSV);
      expect(secondReview.rows).toHaveLength(1);
      expect(secondReview.rows[0]).toMatchObject({
        concept: "CAFE CENTRAL",
        occurrence: 2,
        identical_in_batch: false,
      });
      expect(secondReview.already_imported_count).toBe(1);
      expect(secondReview.already_imported_all).toBe(false);

      const second = await confirmImport(deps, owner.userId, {
        review_token: secondReview.review_token,
        rows: confirmRows(secondReview.rows, () => ({ category_key: "food.cafes" })),
        acknowledge_checksum: true,
        reason: "unverifiable",
      });
      expect(second.created).toBe(1);
      expect(second.skipped).toEqual([]);

      expect(await counts(c, accountId)).toEqual({ imports: 2, movements: 2, rules: 1 });
      const { rows: movements } = await query(
        c,
        "select occurrence from module_finances.movements where account_id = $1 order by occurrence",
        [accountId],
      );
      expect(movements.map((row) => Number(row.occurrence))).toEqual([1, 2]);
    });
  });

  it("omits at confirm a movement imported between extraction and confirmation", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const deps = useCaseDeps(c);
      const review = await extract(c, ids, BALANCED_CAFE_CSV);
      expect(review.rows).toHaveLength(2);
      expect(review.rows.map((row) => row.occurrence)).toEqual([1, 1]);

      const racedKey = testDedupeKey({
        accountId,
        bankAccountId,
        occurredOn: "2026-11-03",
        amountMinor: -350,
        concept: "CAFE CENTRAL",
      });
      await query(
        c,
        `insert into module_finances.movements
           (account_id, bank_account_id, occurred_on, amount_minor, currency, concept,
            normalized_concept, dedupe_concept, normalization_version, category_key,
            nature, recurring, cost_type, beneficiary, reimbursable, dedupe_key,
            occurrence, created_by)
         values ($1, $2, '2026-11-03', -350, 'EUR', 'CAFE CENTRAL', 'cafe central',
                 'cafe central', 1, 'food.cafes', 'one_off', 'no', 'variable',
                 'household', 'no', $3, 1, $4)`,
        [accountId, bankAccountId, racedKey, owner.userId],
      );

      const result = await confirmImport(deps, owner.userId, {
        review_token: review.review_token,
        rows: confirmRows(review.rows, () => ({ category_key: "food.cafes" })),
      });
      expect(result.created).toBe(1);
      expect(result.skipped).toEqual([
        { row_id: review.rows[0]!.row_id, reason: "already_imported" },
      ]);
      const { rows: movements } = await query(
        c,
        `select concept, occurred_on::text as occurred_on, amount_minor, occurrence
           from module_finances.movements where account_id = $1 order by occurred_on`,
        [accountId],
      );
      expect(movements.map((row) => [row.concept, row.occurred_on, Number(row.amount_minor), Number(row.occurrence)])).toEqual([
        ["CAFE CENTRAL", "2026-11-03", -350, 1],
        ["CAFE CENTRAL", "2026-11-04", -400, 1],
      ]);
    });
  });

  it("keeps identical rows distinct when a race inserted the first occurrence", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const deps = useCaseDeps(c);
      const review = await extract(c, ids, DUPLICATE_CSV);
      expect(review.rows.map((row) => row.occurrence)).toEqual([1, 2]);

      const racedKey = testDedupeKey({
        accountId,
        bankAccountId,
        occurredOn: "2026-11-03",
        amountMinor: -350,
        concept: "CAFE CENTRAL",
      });
      await query(
        c,
        `insert into module_finances.movements
           (account_id, bank_account_id, occurred_on, amount_minor, currency, concept,
            normalized_concept, dedupe_concept, normalization_version, category_key,
            nature, recurring, cost_type, beneficiary, reimbursable, dedupe_key,
            occurrence, created_by)
         values ($1, $2, '2026-11-03', -350, 'EUR', 'CAFE CENTRAL', 'cafe central',
                 'cafe central', 1, 'food.cafes', 'one_off', 'no', 'variable',
                 'household', 'no', $3, 1, $4)`,
        [accountId, bankAccountId, racedKey, owner.userId],
      );

      const result = await confirmImport(deps, owner.userId, {
        review_token: review.review_token,
        rows: confirmRows(review.rows, () => ({ category_key: "food.cafes" })),
        acknowledge_checksum: true,
        reason: "unverifiable",
      });
      expect(result.created).toBe(1);
      expect(result.skipped).toEqual([
        { row_id: review.rows[0]!.row_id, reason: "already_imported" },
      ]);
      const { rows: movements } = await query(
        c,
        "select occurrence from module_finances.movements where account_id = $1 order by occurrence",
        [accountId],
      );
      expect(movements.map((row) => Number(row.occurrence))).toEqual([1, 2]);
    });
  });

  it("rejects an invalid row and writes no import, movement or rule", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const review = await extract(c, ids, BALANCED_CAFE_CSV);
      const rows = confirmRows(review.rows, () => ({ category_key: "food.cafes" }));
      rows[1]!.category_key = "not.a.category";

      await expect(
        confirmImport(useCaseDeps(c), owner.userId, {
          review_token: review.review_token,
          rows,
        }),
      ).rejects.toMatchObject({
        code: "validation_failed",
        details: { reason: "invalid_rows", row_ids: [rows[1]!.row_id] },
      });
      expect(await counts(c, accountId)).toEqual({ imports: 0, movements: 0, rules: 0 });

      const zeroAmount = confirmRows(review.rows, () => ({ category_key: "food.cafes" }));
      zeroAmount[0]!.amount_minor = 0;
      await expect(
        confirmImport(useCaseDeps(c), owner.userId, {
          review_token: review.review_token,
          rows: zeroAmount,
        }),
      ).rejects.toMatchObject({ code: "validation_failed", details: { reason: "invalid_rows" } });

      const uncategorised = confirmRows(review.rows, () => ({
        category_key: null,
        nature: null,
        recurring: null,
        cost_type: null,
        beneficiary: null,
        reimbursable: null,
      }));
      await expect(
        confirmImport(useCaseDeps(c), owner.userId, {
          review_token: review.review_token,
          rows: uncategorised,
        }),
      ).rejects.toMatchObject({
        code: "conflict",
        details: {
          reason: "uncategorised_movements",
          row_ids: uncategorised.map((row) => row.row_id),
        },
      });
      expect(await counts(c, accountId)).toEqual({ imports: 0, movements: 0, rules: 0 });
    });
  });

  it("rolls back the import and movements when a mid-transaction insert fails", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const teaKey = testDedupeKey({
        accountId,
        bankAccountId,
        occurredOn: "2026-11-03",
        amountMinor: -200,
        concept: "TE MATUTINO",
      });
      for (const occurrence of [1, 3]) {
        await query(
          c,
          `insert into module_finances.movements
             (account_id, bank_account_id, occurred_on, amount_minor, currency, concept,
              normalized_concept, dedupe_concept, normalization_version, category_key,
              nature, recurring, cost_type, beneficiary, reimbursable, dedupe_key,
              occurrence, created_by)
           values ($1, $2, '2026-11-03', -200, 'EUR', 'TE MATUTINO', 'te matutino',
                   'te matutino', 1, 'otros.varios', 'one_off', 'no', 'variable',
                   'household', 'no', $3, $4, $5)`,
          [accountId, bankAccountId, teaKey, occurrence, owner.userId],
        );
      }
      const csv = [
        "Fecha;Concepto;Importe",
        "03/11/2026;CAFE CENTRAL;-3,50",
        "03/11/2026;TE MATUTINO;-2,00",
        "03/11/2026;TE MATUTINO;-2,00",
        "03/11/2026;TE MATUTINO;-2,00",
        "",
      ].join("\n");
      const review = await extract(c, ids, csv);
      const rows = confirmRows(review.rows, () => ({ category_key: "otros.varios" }));

      await expect(
        confirmImport(useCaseDeps(c), owner.userId, {
          review_token: review.review_token,
          rows,
          acknowledge_checksum: true,
          reason: "unverifiable",
        }),
      ).rejects.toThrow();

      expect(await counts(c, accountId)).toEqual({ imports: 0, movements: 2, rules: 0 });
      const { rows: inserted } = await query(
        c,
        "select 1 from module_finances.movements where account_id = $1 and concept = 'CAFE CENTRAL'",
        [accountId],
      );
      expect(inserted).toHaveLength(0);
    });
  });

  it("replays the answer for the same Idempotency-Key and creates one import", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const deps = useCaseDeps(c);
      const review = await extract(c, ids, DUPLICATE_CSV);
      const rows = confirmRows(review.rows, () => ({ category_key: "food.cafes" }));
      const payload = {
        review_token: review.review_token,
        rows,
        acknowledge_checksum: true,
        reason: "unverifiable" as const,
        idempotency_key: "finances-confirm-key-1",
      };

      const first = await confirmImport(deps, owner.userId, payload);
      const second = await confirmImport(deps, owner.userId, payload);

      expect(second).toEqual(first);
      expect(await counts(c, accountId)).toEqual({ imports: 1, movements: 2, rules: 1 });

      const { rows: idempotency } = await query(
        c,
        `select caller_kind, caller_id, endpoint, status, response
           from public.api_idempotency
          where caller_id = $1 and key = $2`,
        [owner.userId, payload.idempotency_key],
      );
      expect(idempotency).toHaveLength(1);
      expect(idempotency[0]).toMatchObject({
        caller_kind: "delegated",
        caller_id: owner.userId,
        endpoint: "finances/imports",
        status: "completed",
        response: first,
      });

      await expect(
        confirmImport(deps, owner.userId, {
          ...payload,
          rows: rows.map((row, index) =>
            index === 0 ? { ...row, concept: "CAFE CENTRAL DOS" } : row,
          ),
        }),
      ).rejects.toMatchObject({
        code: "conflict",
        details: { idempotency: "payload_mismatch" },
      });
      expect(await counts(c, accountId)).toEqual({ imports: 1, movements: 2, rules: 1 });
    });
  });

  it("refuses an expired review token with review_expired", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const review = await extract(c, ids, BALANCED_CAFE_CSV);
      const rows = confirmRows(review.rows, () => ({ category_key: "food.cafes" }));
      const expiredNow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000 + 1000);

      await expect(
        confirmImport(useCaseDeps(c, () => expiredNow), owner.userId, {
          review_token: review.review_token,
          rows,
        }),
      ).rejects.toMatchObject({
        code: "conflict",
        details: { reason: "review_expired" },
      });
      expect(await counts(c, accountId)).toEqual({ imports: 0, movements: 0, rules: 0 });
    });
  });

  it("refuses a mismatched checksum without acknowledgement and stores the ack when given", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const resume = useCaseDeps(c);
      const review = await extract(c, ids, BROKEN_TOTAL_CSV);
      expect(review.checksum_ok).toBe(false);
      const rows = confirmRows(review.rows, (_row, index) => ({
        category_key: index === 0 ? "food.groceries" : "health.pharmacy",
      }));

      await expect(
        confirmImport(resume, owner.userId, {
          review_token: review.review_token,
          rows,
        }),
      ).rejects.toMatchObject({
        code: "conflict",
        details: { reason: "checksum_ack_required", expected_reason: "mismatch" },
      });
      await expect(
        confirmImport(resume, owner.userId, {
          review_token: review.review_token,
          rows,
          acknowledge_checksum: true,
          reason: "unverifiable",
        }),
      ).rejects.toMatchObject({
        code: "conflict",
        details: { reason: "checksum_ack_required", expected_reason: "mismatch" },
      });
      expect(await counts(c, accountId)).toEqual({ imports: 0, movements: 0, rules: 0 });

      const result = await confirmImport(resume, owner.userId, {
        review_token: review.review_token,
        rows,
        acknowledge_checksum: true,
        reason: "mismatch",
      });
      expect(result.created).toBe(2);
      const { rows: imports } = await query(
        c,
        `select checksum_ok, checksum_ack_reason
           from module_finances.imports where id = $1`,
        [result.import_id],
      );
      expect(imports[0]).toMatchObject({
        checksum_ok: false,
        checksum_ack_reason: "mismatch",
      });
    });
  });

  it("updates the rule when a confirmed row changes category and leaves earlier movements untouched", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const deps = useCaseDeps(c);

      const firstReview = await extract(c, ids, BALANCED_CAFE_CSV);
      const firstResult = await confirmImport(deps, owner.userId, {
        review_token: firstReview.review_token,
        rows: confirmRows([firstReview.rows[0]!], () => ({ category_key: "food.cafes" })),
      });
      expect(firstResult.created).toBe(1);

      const { rows: beforeRows } = await query(
        c,
        `select id, category_key, nature, recurring, cost_type, beneficiary, reimbursable,
                envelope_id, matched_rule_id, updated_at
           from module_finances.movements where account_id = $1`,
        [accountId],
      );
      expect(beforeRows).toHaveLength(1);
      const firstMovement = beforeRows[0]!;
      const { rows: ruleRows } = await query(
        c,
        `select id, category_key, hits from module_finances.rules where account_id = $1`,
        [accountId],
      );
      expect(ruleRows).toHaveLength(1);
      const ruleId = String(ruleRows[0]!.id);
      expect(ruleRows[0]).toMatchObject({ category_key: "food.cafes", hits: 0 });

      const secondReview = await extract(c, ids, BALANCED_CAFE_CSV);
      // The first movement already exists; only the new row reaches the review.
      expect(secondReview.rows).toHaveLength(1);
      expect(secondReview.already_imported_count).toBe(1);
      // The learned rule proposes food.cafes; the user changes the remaining
      // movement's category, which must update the rule for the future.
      expect(secondReview.rows[0]!.category_key).toBe("food.cafes");
      const secondResult = await confirmImport(deps, owner.userId, {
        review_token: secondReview.review_token,
        rows: confirmRows([secondReview.rows[0]!], () => ({
          category_key: "food.restaurants",
          nature: "one_off",
          recurring: "no",
          cost_type: "variable",
          beneficiary: "household",
          reimbursable: "no",
        })),
      });
      expect(secondResult.created).toBe(1);

      const { rows: afterRows } = await query(
        c,
        `select id, category_key, nature, recurring, cost_type, beneficiary, reimbursable,
                envelope_id, matched_rule_id, updated_at
           from module_finances.movements
          where account_id = $1 order by created_at, id`,
        [accountId],
      );
      expect(afterRows).toHaveLength(2);
      const untouched = afterRows.find((row) => String(row.id) === String(firstMovement.id))!;
      expect(untouched).toEqual(firstMovement);
      const changed = afterRows.find((row) => String(row.id) !== String(firstMovement.id))!;
      expect(changed).toMatchObject({
        category_key: "food.restaurants",
        matched_rule_id: ruleId,
      });

      const { rows: rules } = await query(
        c,
        `select id, category_key, hits, learned_from
           from module_finances.rules where account_id = $1`,
        [accountId],
      );
      expect(rules).toHaveLength(1);
      expect(String(rules[0]!.id)).toBe(ruleId);
      expect(rules[0]).toMatchObject({ category_key: "food.restaurants", hits: 1 });
      expect(rules[0]!.learned_from).toMatchObject({
        movement_id: String(changed.id),
        occurred_on: "2026-11-04",
        matched_rule_id: ruleId,
        changed_destination: true,
      });
    });
  });

  it("learns one rule when several confirmed movements share a concept", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const review = await extract(c, ids, BALANCED_CAFE_CSV);
      expect(review.rows).toHaveLength(2);
      const result = await confirmImport(useCaseDeps(c), owner.userId, {
        review_token: review.review_token,
        rows: confirmRows(review.rows, () => ({
          category_key: "food.cafes",
          learn_rule: true,
        })),
      });
      expect(result.created).toBe(2);
      expect(await counts(c, accountId)).toEqual({ imports: 1, movements: 2, rules: 1 });
      const { rows: rules } = await query(
        c,
        `select pattern, category_key, match, origin, bank_account_id
           from module_finances.rules where account_id = $1`,
        [accountId],
      );
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({
        pattern: "cafe central",
        category_key: "food.cafes",
        match: "exact",
        origin: "confirmation",
        bank_account_id: null,
      });
    });
  });

  it("creates no rule from rows marked do-not-remember or variable", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const review = await extract(c, ids, BALANCED_CAFE_CSV);
      const result = await confirmImport(useCaseDeps(c), owner.userId, {
        review_token: review.review_token,
        rows: confirmRows(review.rows, () => ({
          category_key: "food.cafes",
          learn_rule: false,
        })),
      });
      expect(result.created).toBe(2);
      expect(await counts(c, accountId)).toEqual({ imports: 1, movements: 2, rules: 0 });
    });
  });

  it("does not overwrite one concept rule with conflicting destinations", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const review = await extract(c, ids, BALANCED_CAFE_CSV);
      const result = await confirmImport(useCaseDeps(c), owner.userId, {
        review_token: review.review_token,
        rows: confirmRows(review.rows, (row, index) => ({
          category_key: index === 0 ? "food.cafes" : "food.restaurants",
          learn_rule: true,
        })),
      });
      expect(result.created).toBe(2);
      expect(await counts(c, accountId)).toEqual({ imports: 1, movements: 2, rules: 0 });
    });
  });

  it("creates the rule from a changed category when no rule matched yet", async () => {
    await inRollback(async (c) => {
      const { accountId, bankAccountId, owner } = await setup(c);
      const ids = { accountId, bankAccountId, userId: owner.userId };
      const review = await extract(c, ids, BALANCED_CAFE_CSV);
      const changedRow = review.rows[0]!;
      expect(changedRow.category_key).toBeNull();
      const result = await confirmImport(useCaseDeps(c), owner.userId, {
        review_token: review.review_token,
        rows: confirmRows([changedRow], () => ({ category_key: "food.restaurants" })),
      });
      expect(result.created).toBe(1);
      const { rows: rules } = await query(
        c,
        `select pattern, category_key, origin, bank_account_id, learned_from
           from module_finances.rules where account_id = $1`,
        [accountId],
      );
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({
        pattern: "cafe central",
        category_key: "food.restaurants",
        origin: "confirmation",
        bank_account_id: null,
      });
      expect(rules[0]!.learned_from).toMatchObject({
        occurred_on: "2026-11-03",
        matched_rule_id: null,
        changed_destination: false,
      });
    });
  });
});
