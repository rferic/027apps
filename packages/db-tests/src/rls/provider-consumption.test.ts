import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ClientBase } from "pg";
import { count, createTestUser, impersonate, impersonateAnon, query, withClient } from "../pg.js";

/**
 * `public.provider_credentials` and `public.provider_usage_cache` are instance
 * infrastructure for the provider consumption section (sprint 22, task 15).
 * Migration 0057 creates them, keeps the encrypted token the only place a
 * secret rests and closes both tables to every client role: only the service
 * pool reads or writes them. These tests pin the migration (it applies and
 * reverses), the closed boundary and the constraints that keep a row honest.
 */

const migrations = new URL("../../../../supabase/migrations/", import.meta.url);
const UP = readFileSync(fileURLToPath(new URL("0057_provider_consumption.sql", migrations)), "utf8");
const DOWN = readFileSync(
  fileURLToPath(new URL("down/0057_provider_consumption.sql", migrations)),
  "utf8",
);

const ENCRYPTED = "v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA==:ciphertext";

const CREDENTIAL_COLUMNS = [
  "provider",
  "token_encrypted",
  "token_suffix",
  "updated_at",
  "updated_by",
];

const CACHE_COLUMNS = [
  "provider",
  "outcome",
  "read_at",
  "currency",
  "charges",
  "metrics",
  "error_code",
];

async function denies(c: ClientBase, run: () => Promise<unknown>, pattern: RegExp): Promise<void> {
  await c.query("SAVEPOINT denied");
  await expect(run()).rejects.toThrow(pattern);
  await c.query("ROLLBACK TO SAVEPOINT denied");
  await c.query("RELEASE SAVEPOINT denied");
}

async function columns(c: ClientBase, table: string): Promise<string[]> {
  const result = await query(
    c,
    `select column_name
       from information_schema.columns
      where table_schema = 'public' and table_name = $1
      order by ordinal_position`,
    [table],
  );
  return result.rows.map((row) => String(row.column_name));
}

function insertCredential(c: ClientBase, provider = "vercel", encrypted = ENCRYPTED) {
  return query(
    c,
    `insert into public.provider_credentials (provider, token_encrypted, token_suffix)
     values ($1, $2, '1234')
     returning provider`,
    [provider, encrypted],
  );
}

function insertCache(c: ClientBase, overrides: Record<string, unknown> = {}) {
  return query(
    c,
    `insert into public.provider_usage_cache
       (provider, outcome, read_at, currency, charges, metrics, error_code)
     values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
     returning provider`,
    [
      overrides.provider ?? "vercel",
      overrides.outcome ?? "ok",
      overrides.read_at ?? new Date().toISOString(),
      overrides.currency ?? "USD",
      JSON.stringify(overrides.charges ?? [{ date: "2026-12-25", amountMicros: 1250000 }]),
      JSON.stringify(overrides.metrics ?? [{ key: "function_invocations", value: 3, unit: "count" }]),
      overrides.error_code ?? null,
    ],
  );
}

describe("provider consumption tables: the migration applies and reverses", () => {
  it("drops both tables and rebuilds them with the same columns and closed RLS", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("DELETE FROM public.provider_usage_cache");
        await c.query("DELETE FROM public.provider_credentials");
        await c.query(DOWN);
        expect((await query(c, "select to_regclass('public.provider_credentials') as name")).rows[0]?.name).toBeNull();
        expect((await query(c, "select to_regclass('public.provider_usage_cache') as name")).rows[0]?.name).toBeNull();

        await c.query(UP);

        expect((await query(c, "select to_regclass('public.provider_credentials') as name")).rows[0]?.name).toBe(
          "provider_credentials",
        );
        expect((await query(c, "select to_regclass('public.provider_usage_cache') as name")).rows[0]?.name).toBe(
          "provider_usage_cache",
        );
        await expect(columns(c, "provider_credentials")).resolves.toEqual(CREDENTIAL_COLUMNS);
        await expect(columns(c, "provider_usage_cache")).resolves.toEqual(CACHE_COLUMNS);

        for (const table of ["provider_credentials", "provider_usage_cache"]) {
          const rls = await query(c, "select relrowsecurity from pg_class where oid = $1::regclass", [
            `public.${table}`,
          ]);
          expect(rls.rows[0]?.relrowsecurity).toBe(true);
          expect(
            await count(c, "select count(*) from pg_policies where schemaname = 'public' and tablename = $1", [
              table,
            ]),
          ).toBe(0);
        }
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("provider consumption tables: closed RLS boundary", () => {
  it("keeps both tables service-only for read and write", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const owner = await createTestUser(c, { email: `provider-${Date.now()}@test.local`, role: "super_admin" });
        await c.query("SET LOCAL ROLE service_role");
        await insertCredential(c);
        await insertCache(c);
        await c.query("RESET ROLE");

        await impersonate(c, owner.id, "authenticated");
        await denies(
          c,
          () => count(c, "select count(*) from public.provider_credentials"),
          /permission denied/,
        );
        await denies(
          c,
          () => count(c, "select count(*) from public.provider_usage_cache"),
          /permission denied/,
        );
        await denies(
          c,
          () => insertCredential(c, "vercel", ENCRYPTED),
          /permission denied/,
        );
        await denies(
          c,
          () =>
            c.query(
              "insert into public.provider_usage_cache (provider, outcome, read_at) values ('vercel', 'ok', now())",
            ),
          /permission denied/,
        );
        await c.query("RESET ROLE");

        await impersonateAnon(c);
        await denies(
          c,
          () => count(c, "select count(*) from public.provider_credentials"),
          /permission denied/,
        );
        await denies(
          c,
          () => count(c, "select count(*) from public.provider_usage_cache"),
          /permission denied/,
        );
        await c.query("RESET ROLE");
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("provider consumption tables: constraints", () => {
  it("rejects unknown providers, malformed ciphertext and unknown outcomes", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");
        await denies(c, () => insertCredential(c, "other"), /provider_credentials_provider_check/);
        await denies(
          c,
          () => insertCredential(c, "vercel", "plaintext-token"),
          /provider_credentials_token_encrypted_check/,
        );
        await insertCache(c, { outcome: "ok", currency: "EUR", charges: [], metrics: [] });
        await denies(c, () => insertCache(c, { provider: "other" }), /provider_usage_cache_provider_check/);
        await denies(c, () => insertCache(c, { outcome: "broken" }), /provider_usage_cache_outcome_check/);
        await query(c, "delete from public.provider_usage_cache where provider = 'vercel'");
        await denies(
          c,
          () =>
            query(
              c,
              "insert into public.provider_usage_cache (provider, outcome, read_at, charges) values ('vercel', 'ok', now(), '{}'::jsonb)",
            ),
          /provider_usage_cache_charges_check/,
        );
        await c.query("RESET ROLE");
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});
