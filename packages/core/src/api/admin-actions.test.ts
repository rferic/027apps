import { describe, expect, it } from "vitest";
import {
  ADMIN_ACTION_RETENTION_DAYS,
  createInMemoryAdminActionStore,
  createPostgresAdminActionStore,
  type AdminActionInput,
} from "./admin-actions";
import type { QueryClient } from "./rate-limit-storage";

const input: AdminActionInput = {
  actorKind: "service",
  actorId: "key-1",
  actorRole: "admin",
  action: "module.update",
  moduleKey: "todo",
  targetKind: "module",
  targetId: "todo",
  payloadHash: "a".repeat(64),
  via: "mcp",
  requestId: "req-1",
};

/** Scripted query client: answers by which statement the store issued. */
function scriptedClient(responses: {
  claim?: Record<string, unknown>[];
  read?: Record<string, unknown>[];
  complete?: Record<string, unknown>[];
}): QueryClient & { calls: { head: string; params: unknown[] }[] } {
  const calls: { head: string; params: unknown[] }[] = [];
  return {
    calls,
    async query(sql: string, params: unknown[] = []) {
      const normalized = sql.trim();
      calls.push({ head: normalized.split(/\s+/).slice(0, 2).join(" "), params });
      if (normalized.startsWith("INSERT INTO public.admin_actions")) return { rows: responses.claim ?? [] };
      if (normalized.startsWith("SELECT id")) return { rows: responses.read ?? [] };
      if (normalized.startsWith("UPDATE public.admin_actions")) return { rows: responses.complete ?? [] };
      return { rows: [] };
    },
  };
}

function call(client: ReturnType<typeof scriptedClient>, head: string) {
  const found = client.calls.find((entry) => entry.head === head);
  if (!found) throw new Error(`no "${head}" statement was issued`);
  return found;
}

describe("createInMemoryAdminActionStore", () => {
  it("claims a pending row and returns its id", async () => {
    const store = createInMemoryAdminActionStore();

    await expect(store.claim(input)).resolves.toEqual({ status: "claimed", id: expect.any(String) });
    expect(store.rows()).toHaveLength(1);
    expect(store.rows()[0]).toMatchObject({ action: "module.update", outcome: "pending", completedAt: null });
  });

  it("claims a previewed row for an irreversible action", async () => {
    const store = createInMemoryAdminActionStore();

    await store.claim(input, { state: "previewed" });

    expect(store.rows()[0].outcome).toBe("previewed");
  });

  it("cannot claim the same id twice", async () => {
    const store = createInMemoryAdminActionStore();

    const first = await store.claim(input, { id: crypto.randomUUID() });
    const second = await store.claim(input, { id: first.id });

    expect(first.status).toBe("claimed");
    expect(second).toEqual({ status: "already_claimed", id: first.id });
    expect(store.rows()).toHaveLength(1);
  });

  it("records the outcome once and refuses a second completion", async () => {
    const store = createInMemoryAdminActionStore();
    const { id } = await store.claim(input);

    await expect(store.complete(id, "succeeded", { targetId: "module-2" })).resolves.toBe(true);
    await expect(store.complete(id, "failed", { errorCode: "boom" })).resolves.toBe(false);

    expect(store.rows()[0]).toMatchObject({
      outcome: "succeeded",
      targetId: "module-2",
      errorCode: null,
      completedAt: expect.any(Date),
    });
  });

  it("completes a preview into its resolution", async () => {
    const store = createInMemoryAdminActionStore();
    const { id } = await store.claim(input, { state: "previewed" });

    await expect(store.complete(id, "expired")).resolves.toBe(true);

    expect(store.rows()[0].outcome).toBe("expired");
  });

  it("refuses to complete an unknown id", async () => {
    const store = createInMemoryAdminActionStore();

    await expect(store.complete(crypto.randomUUID(), "failed")).resolves.toBe(false);
  });
});

describe("createPostgresAdminActionStore", () => {
  it("claims through one insert and prunes past the retention window", async () => {
    const client = scriptedClient({ claim: [{ id: "row-1" }] });
    const store = createPostgresAdminActionStore(client);

    await expect(store.claim(input)).resolves.toEqual({ status: "claimed", id: "row-1" });

    const insert = call(client, "INSERT INTO");
    expect(insert.params.slice(1, 11)).toEqual([
      "service",
      "key-1",
      "admin",
      "module.update",
      "todo",
      "module",
      "todo",
      "a".repeat(64),
      "mcp",
      "req-1",
    ]);
    expect(insert.params[11]).toBe("pending");

    const prune = call(client, "DELETE FROM");
    expect(prune.params).toEqual([ADMIN_ACTION_RETENTION_DAYS]);
    expect(ADMIN_ACTION_RETENTION_DAYS).toBe(365);
  });

  it("reports a repeated id as already claimed without a second row", async () => {
    const client = scriptedClient({ claim: [], read: [{ id: "row-1" }] });
    const store = createPostgresAdminActionStore(client);

    await expect(store.claim(input, { id: "row-1" })).resolves.toEqual({
      status: "already_claimed",
      id: "row-1",
    });
    expect(client.calls.some((call) => call.head === "DELETE FROM")).toBe(false);
  });

  it("completes only while the row is unresolved", async () => {
    const client = scriptedClient({ complete: [{ id: "row-1" }] });
    const store = createPostgresAdminActionStore(client);

    await expect(store.complete("row-1", "failed", { errorCode: "boom" })).resolves.toBe(true);

    const update = call(client, "UPDATE public.admin_actions");
    expect(update.params).toEqual(["row-1", "failed", null, "boom"]);
  });

  it("reports false when no unresolved row matches", async () => {
    const client = scriptedClient({ complete: [] });
    const store = createPostgresAdminActionStore(client);

    await expect(store.complete("row-1", "succeeded")).resolves.toBe(false);
  });
});
