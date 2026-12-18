import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ClientBase } from "pg";
import { count, createTestUser, impersonate, impersonateAnon, query, withClient } from "../pg.js";

/**
 * `public.ai_connectors` and `public.ai_usage` are instance infrastructure, not
 * module data (sprint 26, task 01). Migration 0051 creates them, keeps the
 * encrypted key the only place a secret rests, and closes both tables to every
 * client role: only the service pool reads or writes them. These tests pin the
 * migration (it applies and reverses), the closed boundary, the constraints
 * that keep a connector honest, and the spend index the monthly cap reads.
 */

const migrations = new URL("../../../../supabase/migrations/", import.meta.url);
const UP = readFileSync(fileURLToPath(new URL("0051_ai_connectors.sql", migrations)), "utf8");
const DOWN = readFileSync(fileURLToPath(new URL("down/0051_ai_connectors.sql", migrations)), "utf8");
const UP_PROVIDERS = readFileSync(
  fileURLToPath(new URL("0052_ai_provider_anthropic_openrouter.sql", migrations)),
  "utf8",
);
const DOWN_PROVIDERS = readFileSync(
  fileURLToPath(new URL("down/0052_ai_provider_anthropic_openrouter.sql", migrations)),
  "utf8",
);
const UP_MODEL = readFileSync(
  fileURLToPath(new URL("0053_ai_connector_model_selection.sql", migrations)),
  "utf8",
);
const DOWN_MODEL = readFileSync(
  fileURLToPath(new URL("down/0053_ai_connector_model_selection.sql", migrations)),
  "utf8",
);

/** The schema 0051 created (before 0053 removed model, prices and budgets). */
const CONNECTOR_COLUMNS_0051 = [
  "id",
  "name",
  "provider",
  "model",
  "api_key_encrypted",
  "api_key_last4",
  "key_status",
  "status",
  "status_changed_at",
  "last_test_at",
  "last_test_ok",
  "last_test_error",
  "input_price_micros_per_mtok",
  "output_price_micros_per_mtok",
  "max_input_tokens",
  "max_output_tokens",
  "monthly_cap_micros",
  "billing_currency",
  "zero_retention_confirmed_at",
  "zero_retention_confirmed_by",
  "sort_order",
  "archived_at",
  "created_by",
  "created_at",
  "updated_at",
];

const CONNECTOR_COLUMNS_CURRENT = CONNECTOR_COLUMNS_0051.filter(
  (column) =>
    ![
      "model",
      "input_price_micros_per_mtok",
      "output_price_micros_per_mtok",
      "max_input_tokens",
      "max_output_tokens",
    ].includes(column),
);

const USAGE_COLUMNS_0051 = [
  "id",
  "connector_id",
  "module_key",
  "operation",
  "input_tokens",
  "output_tokens",
  "estimated_micros",
  "cost_micros",
  "outcome",
  "created_at",
];

const USAGE_COLUMNS_CURRENT = [...USAGE_COLUMNS_0051, "model"];

const ENCRYPTED = "v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA==:ciphertext";

async function denies(c: ClientBase, run: () => Promise<unknown>, pattern: RegExp): Promise<void> {
  await c.query("SAVEPOINT denied");
  await expect(run()).rejects.toThrow(pattern);
  await c.query("ROLLBACK TO SAVEPOINT denied");
  await c.query("RELEASE SAVEPOINT denied");
}

function insertConnector(c: ClientBase, name = "Primary", overrides = "") {
  return query(
    c,
    `insert into public.ai_connectors
       (name, provider, api_key_encrypted, api_key_last4)
     values ($1, 'openai', $2, '1234') ${overrides}
     returning id`,
    [name, ENCRYPTED],
  );
}

function insertProvider(c: ClientBase, name: string, provider: string) {
  return query(
    c,
    `insert into public.ai_connectors
       (name, provider, api_key_encrypted, api_key_last4)
     values ($1, $2, $3, '1234')
     returning id`,
    [name, provider, ENCRYPTED],
  );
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

describe("ai_connectors: the migration applies and reverses", () => {
  it("drops both tables and rebuilds them with the same columns, indexes and closed RLS", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query(DOWN);
        expect((await query(c, "select to_regclass('public.ai_connectors') as name")).rows[0]?.name).toBeNull();
        expect((await query(c, "select to_regclass('public.ai_usage') as name")).rows[0]?.name).toBeNull();

        await c.query(UP);

        expect((await query(c, "select to_regclass('public.ai_connectors') as name")).rows[0]?.name).toBe(
          "ai_connectors",
        );
        expect((await query(c, "select to_regclass('public.ai_usage') as name")).rows[0]?.name).toBe("ai_usage");

        await expect(columns(c, "ai_connectors")).resolves.toEqual(CONNECTOR_COLUMNS_0051);
        await expect(columns(c, "ai_usage")).resolves.toEqual(USAGE_COLUMNS_0051);

        const connectorIndexes = await query(
          c,
          `select indexname
             from pg_indexes
            where schemaname = 'public' and tablename = 'ai_connectors'
            order by indexname`,
        );
        expect(connectorIndexes.rows.map((row) => row.indexname)).toEqual([
          "ai_connectors_archived_idx",
          "ai_connectors_name_key",
          "ai_connectors_pkey",
        ]);

        const usageIndexes = await query(
          c,
          `select indexname
             from pg_indexes
            where schemaname = 'public' and tablename = 'ai_usage'
            order by indexname`,
        );
        expect(usageIndexes.rows.map((row) => row.indexname)).toEqual([
          "ai_usage_connector_created_idx",
          "ai_usage_pkey",
        ]);

        for (const table of ["ai_connectors", "ai_usage"]) {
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

describe("ai_connectors: migration 0052 widens the provider check", () => {
  it("accepts the five providers, rejects unknown ones and reverses honestly", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query(DOWN_PROVIDERS);
        await c.query("SET LOCAL ROLE service_role");
        await denies(
          c,
          () => insertProvider(c, "Before 0052", "anthropic"),
          /ai_connectors_provider_check/,
        );
        await c.query("RESET ROLE");

        await c.query(UP_PROVIDERS);
        await c.query("SET LOCAL ROLE service_role");
        for (const provider of ["openai", "gemini", "opencode_console", "anthropic", "openrouter"]) {
          await insertProvider(c, `Allowed ${provider}`, provider);
        }
        await denies(
          c,
          () => insertProvider(c, "Unknown provider", "cohere"),
          /ai_connectors_provider_check/,
        );
        await c.query("RESET ROLE");

        // The reversal refuses while a row still uses a provider it would drop.
        await denies(c, () => c.query(DOWN_PROVIDERS), /ai_connectors_provider_check/);
        await c.query(
          "DELETE FROM public.ai_connectors WHERE provider IN ('anthropic', 'openrouter')",
        );

        await c.query(DOWN_PROVIDERS);
        await c.query("SET LOCAL ROLE service_role");
        await denies(
          c,
          () => insertProvider(c, "After down 0052", "anthropic"),
          /ai_connectors_provider_check/,
        );
        await c.query("RESET ROLE");

        await c.query(UP_PROVIDERS);
        await c.query("SET LOCAL ROLE service_role");
        await insertProvider(c, "After up 0052 again", "anthropic");
        await c.query("RESET ROLE");
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("ai_connectors: migration 0053 separates connector from model selection", () => {
  it("drops model/prices/budgets from connectors, adds ai_usage.model and reverses restoring neutral defaults", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await expect(columns(c, "ai_connectors")).resolves.toEqual(CONNECTOR_COLUMNS_CURRENT);
        await expect(columns(c, "ai_usage")).resolves.toEqual(USAGE_COLUMNS_CURRENT);

        await c.query("SET LOCAL ROLE service_role");
        const created = await insertConnector(c, "Migration 0053 connector");
        const connectorId = String(created.rows[0]?.id);
        await query(
          c,
          `insert into public.ai_usage
             (connector_id, model, module_key, operation, estimated_micros, cost_micros, outcome)
           values ($1::uuid, 'gpt-5-nano', 'finances', 'extract_statement', 100, 50, 'ok')`,
          [connectorId],
        );
        await denies(
          c,
          () =>
            query(
              c,
              `insert into public.ai_usage
                 (connector_id, model, module_key, operation, outcome)
               values ($1::uuid, $2, 'finances', 'extract_statement', 'ok')`,
              [connectorId, "x".repeat(121)],
            ),
          /ai_usage_model_check/,
        );
        await c.query("RESET ROLE");

        await c.query(DOWN_MODEL);
        expect([...(await columns(c, "ai_connectors"))].sort()).toEqual(
          [...CONNECTOR_COLUMNS_0051].sort(),
        );
        expect([...(await columns(c, "ai_usage"))].sort()).toEqual(
          [...USAGE_COLUMNS_0051].sort(),
        );
        const restored = await query(
          c,
          `select model, input_price_micros_per_mtok, output_price_micros_per_mtok,
                  max_input_tokens, max_output_tokens
             from public.ai_connectors where id = $1::uuid`,
          [connectorId],
        );
        expect(restored.rows[0]).toEqual({
          model: "gpt-4.1-mini",
          input_price_micros_per_mtok: 0,
          output_price_micros_per_mtok: 0,
          max_input_tokens: 32000,
          max_output_tokens: 8000,
        });

        await c.query(UP_MODEL);
        expect(await columns(c, "ai_connectors")).toEqual(CONNECTOR_COLUMNS_CURRENT);
        expect(await columns(c, "ai_usage")).toEqual(USAGE_COLUMNS_CURRENT);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("ai_connectors: client roles cannot reach either table", () => {
  it("refuses anon and authenticated, and keeps the service role as the only writer", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const admin = await createTestUser(c, {
          email: `rls-ai-connectors-${Date.now()}@test.local`,
          displayName: "AI Connectors RLS",
          role: "admin",
        });

        await impersonate(c, admin.id);
        await denies(c, () => count(c, "select count(*) from public.ai_connectors"), /permission denied/i);
        await denies(c, () => insertConnector(c), /permission denied/i);
        await denies(c, () => count(c, "select count(*) from public.ai_usage"), /permission denied/i);
        await c.query("RESET ROLE");

        await impersonateAnon(c);
        await denies(c, () => count(c, "select count(*) from public.ai_usage"), /permission denied/i);
        await c.query("RESET ROLE");

        const privileges = await query(
          c,
          `select
             has_table_privilege('anon', 'public.ai_connectors', 'select') as anon_connectors_select,
             has_table_privilege('authenticated', 'public.ai_connectors', 'insert') as auth_connectors_insert,
             has_table_privilege('anon', 'public.ai_usage', 'select') as anon_usage_select,
             has_table_privilege('authenticated', 'public.ai_usage', 'insert') as auth_usage_insert,
             has_table_privilege('service_role', 'public.ai_connectors', 'select') as service_connectors_select,
             has_table_privilege('service_role', 'public.ai_connectors', 'insert') as service_connectors_insert,
             has_table_privilege('service_role', 'public.ai_usage', 'select') as service_usage_select,
             has_table_privilege('service_role', 'public.ai_usage', 'insert') as service_usage_insert`,
        );
        expect(privileges.rows[0]).toEqual({
          anon_connectors_select: false,
          auth_connectors_insert: false,
          anon_usage_select: false,
          auth_usage_insert: false,
          service_connectors_select: true,
          service_connectors_insert: true,
          service_usage_select: true,
          service_usage_insert: true,
        });

        await c.query("SET LOCAL ROLE service_role");
        const created = await insertConnector(c, "Service Primary");
        const connectorId = created.rows[0]?.id;
        await query(
          c,
          `insert into public.ai_usage
             (connector_id, module_key, operation, input_tokens, output_tokens,
              estimated_micros, cost_micros, outcome)
           values ($1::uuid, 'finances', 'extract_statement', 10, 5, 216000, 180000, 'ok')`,
          [connectorId],
        );
        await expect(count(c, "select count(*) from public.ai_usage")).resolves.toBe(1);
        await c.query("RESET ROLE");
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("ai_connectors: constraints that keep a connector honest", () => {
  it("rejects an unknown provider, a malformed key, and a reversed token budget", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");

        await denies(
          c,
          () =>
            query(
              c,
              `insert into public.ai_connectors
                 (name, provider, api_key_encrypted, api_key_last4)
               values ('Unknown provider', 'cohere', $1, '1234')`,
              [ENCRYPTED],
            ),
          /ai_connectors_provider_check/,
        );

        await denies(
          c,
          () =>
            query(
              c,
              `insert into public.ai_connectors
                 (name, provider, api_key_encrypted, api_key_last4)
               values ('Plain key', 'openai', 'sk-plain-text', '1234')`,
            ),
          /ai_connectors_api_key_encrypted_check/,
        );

        const created = await insertConnector(c, "Usage constraints");
        const connectorId = String(created.rows[0]?.id);
        await denies(
          c,
          () =>
            query(
              c,
              `insert into public.ai_usage
                 (connector_id, module_key, operation, outcome)
               values ($1::uuid, 'finances', 'extract_statement', 'pending')`,
              [connectorId],
            ),
          /ai_usage_outcome_check/,
        );
        await denies(
          c,
          () =>
            query(
              c,
              `insert into public.ai_usage
                 (connector_id, module_key, operation, outcome)
               values (gen_random_uuid(), 'finances', 'extract_statement', 'ok')`,
            ),
          /ai_usage_connector_id_fkey/,
        );
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });

  it("archives without deleting and keeps the spend row when the connector is archived", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");
        const created = await insertConnector(c, "Archivable");
        const id = String(created.rows[0]?.id);

        await query(c, "update public.ai_connectors set archived_at = now() where id = $1::uuid", [id]);
        await query(
          c,
          `insert into public.ai_usage (connector_id, module_key, operation, estimated_micros, cost_micros, outcome)
           values ($1::uuid, 'finances', 'extract_statement', 216000, 180000, 'ok')`,
          [id],
        );

        // The usage row must survive a hypothetical delete: the FK has no cascade.
        await denies(c, () => query(c, "delete from public.ai_connectors where id = $1::uuid", [id]), /foreign key/i);
        expect(await count(c, "select count(*) from public.ai_usage where connector_id = $1::uuid", [id])).toBe(1);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});
