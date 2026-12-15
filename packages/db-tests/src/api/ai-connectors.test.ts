import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createSettingsEncryption } from "@027apps/core/crypto.js";
import {
  archiveAiConnector,
  createAiConnector,
  createPostgresAiConnectorStore,
  listAiConnectors,
  readAiConnectorKey,
  type AiConnectorDeps,
} from "@027apps/core/ai/connectors.js";
import {
  consumeAiUsage,
  createPostgresAiUsageStore,
  reserveAiUsage,
  type AiUsageDeps,
} from "@027apps/core/ai/usage.js";
import {
  createPostgresAiUsageReportReader,
  readAiUsageReport,
} from "@027apps/core/ai/usage-report.js";
import { query, withClient } from "../pg.js";

/**
 * The Postgres adapters of the AI connectors, exercised against the real
 * tables: the ciphertext is the only place the key rests, the masked view never
 * carries it, archiving keeps the connector and its ledger, and the cap
 * reservation refuses before the call while recording `cap_blocked`.
 */

const MASTER = Buffer.alloc(32, 11).toString("base64");
const KEY = "sk-live-0123456789abcdefwxyz";
const NOW = new Date("2026-12-14T10:00:00.000Z");

const RESERVATION_SELECTION = {
  model: "gpt-5-mini",
  inputPriceMicrosPerMtok: 3_000_000,
  outputPriceMicrosPerMtok: 15_000_000,
  maxInputTokens: 32000,
  maxOutputTokens: 8000,
};

function client(c: ClientBase) {
  return {
    async query(sql: string, params: unknown[] = []) {
      const result = await query(c, sql, params);
      return { rows: result.rows };
    },
  };
}

function connectorDeps(c: ClientBase): AiConnectorDeps {
  return {
    store: createPostgresAiConnectorStore(client(c)),
    encryption: createSettingsEncryption(MASTER),
    now: () => NOW,
  };
}

function usageDeps(c: ClientBase): AiUsageDeps {
  return {
    connectors: { store: createPostgresAiConnectorStore(client(c)) },
    usage: createPostgresAiUsageStore(client(c)),
    now: () => NOW,
  };
}

async function create(c: ClientBase, overrides: Record<string, unknown> = {}) {
  const deps = connectorDeps(c);
  const created = await createAiConnector(deps, {
    name: `Connector ${crypto.randomUUID()}`,
    provider: "openai",
    apiKey: KEY,
    ...overrides,
  });
  return { deps, ...created };
}

describe("ai_connectors: the Postgres store", () => {
  it("stores only the encrypted key and returns it to the Core, never the API", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");
        const { deps, view } = await create(c);

        const stored = await query(c, "select api_key_encrypted, api_key_last4 from public.ai_connectors where id = $1::uuid", [
          view.id,
        ]);
        expect(stored.rows[0]?.api_key_encrypted).not.toContain(KEY);
        expect(stored.rows[0]?.api_key_last4).toBe("wxyz");

        const read = await readAiConnectorKey(deps, view.id);
        expect(read.apiKey).toBe(KEY);
        expect(read.connector).not.toHaveProperty("apiKeyEncrypted");
        expect(JSON.stringify(await listAiConnectors(deps))).not.toContain(KEY);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });

  it("fails closed and marks the connector unreadable when the master key changed", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");
        const { view } = await create(c);

        await expect(
          readAiConnectorKey(
            { ...connectorDeps(c), encryption: createSettingsEncryption(Buffer.alloc(32, 12).toString("base64")) },
            view.id,
          ),
        ).rejects.toMatchObject({ code: "conflict", details: { reason: "ai_key_unavailable" } });

        const stored = await query(c, "select key_status from public.ai_connectors where id = $1::uuid", [view.id]);
        expect(stored.rows[0]?.key_status).toBe("unreadable");
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });

  it("archives without deleting, keeps the ledger and reports the references", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");
        const { deps, view } = await create(c);
        await consumeAiUsage(usageDeps(c), {
          connectorId: view.id,
          model: "gpt-5-mini",
          moduleKey: "finances",
          operation: "extract_statement",
          inputTokens: 10,
          outputTokens: 5,
          estimatedMicros: 216000,
          costMicros: 180000,
          outcome: "ok",
        });

        const archived = await archiveAiConnector(
          { ...deps, references: async () => ({ primary: false, fallbacks: [view.id] }) },
          view.id,
        );

        expect(archived.connector.archivedAt).toBe(NOW.toISOString());
        expect(archived.inUse).toBe(true);
        expect(
          await query(c, "select count(*)::int as rows from public.ai_usage where connector_id = $1::uuid", [view.id]),
        ).toMatchObject({ rows: [{ rows: 1 }] });
        expect(
          await query(c, "select count(*)::int as rows from public.ai_connectors where id = $1::uuid", [view.id]),
        ).toMatchObject({ rows: [{ rows: 1 }] });
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("ai_usage: the Postgres ledger and the cap", () => {
  it("sums the month's real cost and lets a call whose maximum fits", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");
        const { view } = await create(c, { monthlyCapMicros: 500000 });
        await consumeAiUsage(usageDeps(c), {
          connectorId: view.id,
          model: "gpt-5-mini",
          moduleKey: "finances",
          operation: "extract_statement",
          inputTokens: 10,
          outputTokens: 5,
          estimatedMicros: 216000,
          costMicros: 200000,
          outcome: "ok",
        });

        const reservation = await reserveAiUsage(usageDeps(c), {
          connectorId: view.id,
          moduleKey: "finances",
          operation: "extract_statement",
          ...RESERVATION_SELECTION,
        });

        expect(reservation).toMatchObject({ estimatedMicros: 216000, spentMicros: 200000, remainingMicros: 300000 });
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });

  it("refuses over the cap before the call and records cap_blocked", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");
        const { view } = await create(c, { monthlyCapMicros: 400000 });
        await consumeAiUsage(usageDeps(c), {
          connectorId: view.id,
          model: "gpt-5-mini",
          moduleKey: "finances",
          operation: "extract_statement",
          estimatedMicros: 216000,
          costMicros: 300000,
          outcome: "ok",
        });

        await expect(
          reserveAiUsage(usageDeps(c), {
            connectorId: view.id,
            moduleKey: "finances",
            operation: "extract_statement",
            ...RESERVATION_SELECTION,
          }),
        ).rejects.toMatchObject({ code: "conflict", details: { reason: "ai_cap_exceeded" } });

        const blocked = await query(
          c,
          `select outcome, estimated_micros, cost_micros
             from public.ai_usage
            where connector_id = $1::uuid and outcome = 'cap_blocked'`,
          [view.id],
        );
        expect(blocked.rows[0]).toMatchObject({ outcome: "cap_blocked", estimated_micros: "216000", cost_micros: "0" });
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });

  it("prunes rows past thirteen months on the next insert", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");
        const { view } = await create(c);
        await query(
          c,
          `insert into public.ai_usage
             (connector_id, module_key, operation, estimated_micros, cost_micros, outcome, created_at)
           values ($1::uuid, 'finances', 'extract_statement', 0, 1, 'ok', now() - interval '14 months')`,
          [view.id],
        );

        await consumeAiUsage(usageDeps(c), {
          connectorId: view.id,
          model: "gpt-5-mini",
          moduleKey: "finances",
          operation: "extract_statement",
          estimatedMicros: 216000,
          costMicros: 1,
          outcome: "ok",
        });

        const remaining = await query(c, "select count(*)::int as rows from public.ai_usage where connector_id = $1::uuid", [
          view.id,
        ]);
        expect(remaining.rows[0]?.rows).toBe(1);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("ai_usage: the Postgres admin report", () => {
  it("reads metadata rows, filters and monthly totals without touching the key", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE service_role");
        const { view } = await create(c, { name: "Report OpenAI" });
        await consumeAiUsage(usageDeps(c), {
          connectorId: view.id,
          model: "gpt-5-mini",
          moduleKey: "finances",
          operation: "extract_statement",
          inputTokens: 1200,
          outputTokens: 300,
          estimatedMicros: 216000,
          costMicros: 150000,
          outcome: "ok",
        });
        await consumeAiUsage(usageDeps(c), {
          connectorId: view.id,
          model: "gpt-5-mini",
          moduleKey: "notnow",
          operation: "suggest",
          estimatedMicros: 216000,
          costMicros: 0,
          outcome: "cap_blocked",
        });

        const reader = createPostgresAiUsageReportReader(client(c));
        const report = await readAiUsageReport(reader, { moduleKey: "finances" }, NOW);

        expect(report.total).toBe(1);
        expect(report.rows[0]).toMatchObject({
          connectorId: view.id,
          model: "gpt-5-mini",
          connectorName: "Report OpenAI",
          connectorProvider: "openai",
          billingCurrency: "EUR",
          moduleKey: "finances",
          operation: "extract_statement",
          inputTokens: 1200,
          outputTokens: 300,
          estimatedMicros: 216000,
          costMicros: 150000,
          outcome: "ok",
        });
        expect(report.modules).toEqual(["finances", "notnow"]);
        expect(report.connectors).toEqual([
          { id: view.id, name: "Report OpenAI", provider: "openai" },
        ]);
        expect(report.monthly.byConnector[0]).toMatchObject({
          connectorId: view.id,
          calls: 2,
          costMicros: 150000,
        });
        expect(JSON.stringify(report)).not.toContain("wxyz");
        expect(JSON.stringify(report)).not.toContain("apiKey");
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});
