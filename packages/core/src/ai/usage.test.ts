import { describe, expect, it } from "vitest";
import { createAiConnector, createInMemoryAiConnectorStore, type AiConnectorStore } from "./connectors";
import { createSettingsEncryption } from "../crypto";
import {
  aiUsageMaxCallCostMicros,
  consumeAiUsage,
  createInMemoryAiUsageStore,
  reserveAiUsage,
  type AiUsageStore,
} from "./usage";
import {
  createInMemoryAiUsageReportReader,
  readAiUsageReport,
} from "./usage-report";

const MASTER = Buffer.alloc(32, 5).toString("base64");
const MONTH_START = new Date("2026-12-01T00:00:00.000Z");
const NOW = new Date("2026-12-14T10:00:00.000Z");

/** A connector at 3 €/Mtok in and 15 €/Mtok out with the default maximums. */
const PRICES = {
  inputPriceMicrosPerMtok: 3_000_000,
  outputPriceMicrosPerMtok: 15_000_000,
};

const SELECTION = {
  model: "gpt-5-mini",
  ...PRICES,
  maxInputTokens: 32000,
  maxOutputTokens: 8000,
};

async function connector(
  store: AiConnectorStore,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const { view } = await createAiConnector(
    {
      store,
      encryption: createSettingsEncryption(MASTER),
      now: () => NOW,
    },
    {
      name: "OpenAI",
      provider: "openai",
      apiKey: "sk-live-0123456789abcdefwxyz",
      ...overrides,
    },
  );
  return view.id;
}

function usageDeps(connectors: AiConnectorStore, usage: AiUsageStore) {
  return { connectors: { store: connectors }, usage, now: () => NOW, monthStart: () => MONTH_START };
}

describe("aiUsageMaxCallCostMicros", () => {
  it("reserves the connector maximums, not an average", () => {
    expect(
      aiUsageMaxCallCostMicros({
        inputPriceMicrosPerMtok: 3_000_000,
        outputPriceMicrosPerMtok: 15_000_000,
        maxInputTokens: 32000,
        maxOutputTokens: 8000,
      }),
    ).toBe(216000);
  });

  it("rounds each term up, so the reservation is always an upper bound", () => {
    expect(
      aiUsageMaxCallCostMicros({
        inputPriceMicrosPerMtok: 1,
        outputPriceMicrosPerMtok: 1,
        maxInputTokens: 1000,
        maxOutputTokens: 101,
      }),
    ).toBe(2);
  });
});

describe("reserveAiUsage", () => {
  it("allows a call whose maximum fits under the monthly cap", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const usage = createInMemoryAiUsageStore();
    const id = await connector(connectors, { monthlyCapMicros: 500000 });

    const reservation = await reserveAiUsage(usageDeps(connectors, usage), {
      connectorId: id,
      moduleKey: "finances",
      operation: "extract_statement",
      ...SELECTION,
    });

    expect(reservation).toMatchObject({
      connectorId: id,
      estimatedMicros: 216000,
      spentMicros: 0,
      remainingMicros: 500000,
    });
    expect(reservation.reservationId).toEqual(expect.any(String));
    // A pending reservation is written at the estimated cost so concurrent
    // callers see the budget before the provider answers.
    expect(usage.rows()).toHaveLength(1);
    expect(usage.rows()[0]).toMatchObject({
      id: reservation.reservationId,
      estimatedMicros: 216000,
      costMicros: 216000,
      outcome: "error",
    });
  });

  it("refuses a call over the cap before it happens and records cap_blocked", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const usage = createInMemoryAiUsageStore();
    const id = await connector(connectors, { monthlyCapMicros: 400000 });
    await consumeAiUsage(usageDeps(connectors, usage), {
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 30000,
      outputTokens: 7000,
      estimatedMicros: 216000,
      costMicros: 200000,
      outcome: "ok",
    });

    let called = false;
    await expect(
      (async () => {
        await reserveAiUsage(usageDeps(connectors, usage), {
          connectorId: id,
          moduleKey: "finances",
          operation: "extract_statement",
          ...SELECTION,
        });
        called = true;
      })(),
    ).rejects.toMatchObject({ code: "conflict", details: { reason: "ai_cap_exceeded" } });

    expect(called).toBe(false);
    const last = usage.rows().at(-1);
    expect(last).toMatchObject({ outcome: "cap_blocked", estimatedMicros: 216000, costMicros: 0 });
  });

  it("leaves an uncapped connector unlimited but still returns the reservation bound", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const usage = createInMemoryAiUsageStore();
    const id = await connector(connectors);

    const reservation = await reserveAiUsage(usageDeps(connectors, usage), {
      connectorId: id,
      moduleKey: "finances",
      operation: "extract_statement",
      ...SELECTION,
    });

    expect(reservation).toMatchObject({ estimatedMicros: 216000, spentMicros: 0, remainingMicros: null });
  });

  it("counts only the current month's spend", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const usage = createInMemoryAiUsageStore();
    const id = await connector(connectors, { monthlyCapMicros: 500000 });
    usage.seed({
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 216000,
      costMicros: 400000,
      outcome: "ok",
      createdAt: new Date("2026-11-30T23:59:59.000Z"),
    });
    await consumeAiUsage(usageDeps(connectors, usage), {
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 216000,
      costMicros: 100000,
      outcome: "ok",
    });

    const reservation = await reserveAiUsage(usageDeps(connectors, usage), {
      connectorId: id,
      moduleKey: "finances",
      operation: "extract_statement",
      ...SELECTION,
    });

    expect(reservation.spentMicros).toBe(100000);
    expect(reservation.remainingMicros).toBe(400000);
  });
});

describe("atomic reservation", () => {
  it("lets only one of two concurrent reservations through when the cap fits one call", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const usage = createInMemoryAiUsageStore();
    const id = await connector(connectors, { monthlyCapMicros: 300000 });
    const deps = usageDeps(connectors, usage);

    const results = await Promise.allSettled([
      reserveAiUsage(deps, {
        connectorId: id,
        moduleKey: "finances",
        operation: "extract_statement",
        ...SELECTION,
      }),
      reserveAiUsage(deps, {
        connectorId: id,
        moduleKey: "finances",
        operation: "extract_statement",
        ...SELECTION,
      }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected?.reason).toMatchObject({
      code: "conflict",
      details: { reason: "ai_cap_exceeded" },
    });
    const pending = usage.rows().filter((row) => row.outcome === "error");
    const blocked = usage.rows().filter((row) => row.outcome === "cap_blocked");
    expect(pending).toHaveLength(1);
    expect(blocked).toHaveLength(1);
    expect(pending[0]?.costMicros).toBe(216000);
    expect(blocked[0]?.costMicros).toBe(0);
  });

  it("settles a pending reservation row to the real cost and outcome", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const usage = createInMemoryAiUsageStore();
    const id = await connector(connectors, { monthlyCapMicros: 500000 });
    const deps = usageDeps(connectors, usage);

    const reservation = await reserveAiUsage(deps, {
      connectorId: id,
      moduleKey: "finances",
      operation: "extract_statement",
      ...SELECTION,
    });
    await consumeAiUsage(deps, {
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 1200,
      outputTokens: 300,
      estimatedMicros: reservation.estimatedMicros,
      costMicros: 8100,
      outcome: "ok",
      reservationId: reservation.reservationId,
    });

    expect(usage.rows()).toHaveLength(1);
    expect(usage.rows()[0]).toMatchObject({
      id: reservation.reservationId,
      inputTokens: 1200,
      outputTokens: 300,
      costMicros: 8100,
      outcome: "ok",
    });
  });
});

describe("consumeAiUsage", () => {
  it("records the real cost of the call with its tokens and outcome", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const usage = createInMemoryAiUsageStore();
    const id = await connector(connectors);

    const row = await consumeAiUsage(usageDeps(connectors, usage), {
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 1234,
      outputTokens: 567,
      estimatedMicros: 216000,
      costMicros: 180000,
      outcome: "ok",
    });

    expect(row).toMatchObject({
      connectorId: id,
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 1234,
      outputTokens: 567,
      estimatedMicros: 216000,
      costMicros: 180000,
      outcome: "ok",
    });
    expect(usage.rows()).toHaveLength(1);
  });

  it("prunes spend rows past thirteen months lazily on insert", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const usage = createInMemoryAiUsageStore();
    const id = await connector(connectors);
    usage.seed({
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 0,
      costMicros: 1,
      outcome: "ok",
      createdAt: new Date("2025-10-01T00:00:00.000Z"),
    });

    await consumeAiUsage(usageDeps(connectors, usage), {
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 1,
      outputTokens: 1,
      estimatedMicros: 216000,
      costMicros: 1,
      outcome: "ok",
    });

    expect(usage.rows()).toHaveLength(1);
  });
});

describe("readAiUsageReport", () => {
  it("returns metadata rows, filters and monthly totals for the admin view", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const usage = createInMemoryAiUsageStore();
    const id = await connector(connectors, { name: "OpenAI" });
    usage.seed({
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 1000,
      outputTokens: 200,
      estimatedMicros: 216000,
      costMicros: 120000,
      outcome: "ok",
      createdAt: "2026-12-10T10:00:00.000Z",
    });
    usage.seed({
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "notnow",
      operation: "suggest",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 50000,
      costMicros: 0,
      outcome: "rate_limited",
      createdAt: "2026-12-11T10:00:00.000Z",
    });
    usage.seed({
      connectorId: id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 0,
      costMicros: 90000,
      outcome: "ok",
      createdAt: "2026-11-30T10:00:00.000Z",
    });
    const reader = createInMemoryAiUsageReportReader(usage, connectors);

    const report = await readAiUsageReport(
      reader,
      {
        moduleKey: "finances",
        outcome: "ok",
        from: new Date("2026-12-01T00:00:00.000Z"),
        to: new Date("2026-12-31T23:59:59.999Z"),
        limit: 1,
        offset: 0,
      },
      NOW,
    );

    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]).toMatchObject({
      connectorId: id,
      connectorName: "OpenAI",
      connectorProvider: "openai",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 1000,
      outputTokens: 200,
      estimatedMicros: 216000,
      costMicros: 120000,
      outcome: "ok",
      billingCurrency: "EUR",
    });
    expect(report.total).toBe(1);
    expect(report.modules).toEqual(["finances", "notnow"]);
    expect(report.connectors).toEqual([{ id, name: "OpenAI", provider: "openai" }]);
    expect(report.monthly.since).toBe("2026-12-01T00:00:00.000Z");
    expect(report.monthly.byConnector).toEqual([
      expect.objectContaining({ connectorName: "OpenAI", calls: 2, costMicros: 120000 }),
    ]);
    expect(report.monthly.byModule).toEqual([
      expect.objectContaining({ moduleKey: "finances", calls: 1, costMicros: 120000 }),
      expect.objectContaining({ moduleKey: "notnow", calls: 1, costMicros: 0 }),
    ]);
  });

  it("clamps an oversized page request instead of returning an unbounded list", async () => {
    const connectors = createInMemoryAiConnectorStore();
    const reader = createInMemoryAiUsageReportReader(createInMemoryAiUsageStore(), connectors);

    const report = await readAiUsageReport(reader, { limit: 9999, offset: -5 }, NOW);

    expect(report.rows).toEqual([]);
    expect(report.total).toBe(0);
  });
});
