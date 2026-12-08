import { describe, expect, it, vi } from "vitest";
import {
  createPostgresIdempotencyStore,
  fingerprintOf,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyScope,
  type IdempotencyStore,
} from "./idempotency";
import type { QueryClient } from "./rate-limit-storage";

const scope: IdempotencyScope = {
  callerKind: "service",
  callerId: "key-1",
  endpoint: "mcp/notnow/notnow_create_task",
  key: "retry-key-0001",
};

describe("parseIdempotencyKey", () => {
  it("treats an absent or blank header as no key", () => {
    expect(parseIdempotencyKey(null)).toBeNull();
    expect(parseIdempotencyKey(undefined)).toBeNull();
    expect(parseIdempotencyKey("   ")).toBeNull();
  });

  it("trims the key and rejects one past the column bound", () => {
    expect(parseIdempotencyKey("  abc  ")).toBe("abc");
    expect(() => parseIdempotencyKey("k".repeat(201))).toThrow(/at most 200/);
  });
});

describe("fingerprintOf", () => {
  it("is stable across key order and distinguishes payloads", () => {
    expect(fingerprintOf({ a: 1, b: 2 })).toBe(fingerprintOf({ b: 2, a: 1 }));
    expect(fingerprintOf({ a: 1 })).not.toBe(fingerprintOf({ a: 2 }));
    expect(fingerprintOf(null)).toBe(fingerprintOf(null));
  });
});

/** Scripted query client: answers by which statement the store issued. */
function scriptedClient(responses: {
  claim?: Record<string, unknown>[];
  read?: Record<string, unknown>[];
  takeover?: Record<string, unknown>[];
}): QueryClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async query(sql: string) {
      const normalized = sql.trim();
      calls.push(normalized.split(/\s+/).slice(0, 3).join(" "));
      if (normalized.startsWith("INSERT INTO public.api_idempotency")) {
        return { rows: responses.claim ?? [] };
      }
      if (normalized.startsWith("SELECT endpoint")) {
        return { rows: responses.read ?? [] };
      }
      if (normalized.startsWith("UPDATE public.api_idempotency") && normalized.includes("created_at = now()")) {
        return { rows: responses.takeover ?? [] };
      }
      return { rows: [{ key: "ok" }] };
    },
  };
}

describe("createPostgresIdempotencyStore", () => {
  it("claims the key when the insert wins", async () => {
    const client = scriptedClient({ claim: [{ key: "retry-key-0001" }] });
    const store = createPostgresIdempotencyStore(client);

    await expect(store.claim(scope, "hash-1")).resolves.toEqual({ status: "claimed" });
  });

  it("replays the stored answer of a completed claim", async () => {
    const client = scriptedClient({
      read: [
        {
          endpoint: scope.endpoint,
          request_hash: "hash-1",
          status: "completed",
          response: { id: "task-1" },
          created_at: new Date(),
        },
      ],
    });
    const store = createPostgresIdempotencyStore(client);

    await expect(store.claim(scope, "hash-1")).resolves.toEqual({
      status: "replay",
      response: { id: "task-1" },
    });
  });

  it("refuses the same key for another payload", async () => {
    const client = scriptedClient({
      read: [
        {
          endpoint: scope.endpoint,
          request_hash: "hash-1",
          status: "completed",
          response: {},
          created_at: new Date(),
        },
      ],
    });
    const store = createPostgresIdempotencyStore(client);

    await expect(store.claim(scope, "hash-2")).resolves.toEqual({
      status: "conflict",
      reason: "payload_mismatch",
    });
  });

  it("refuses the same key for another endpoint", async () => {
    const client = scriptedClient({
      read: [
        {
          endpoint: "mcp/notnow/notnow_complete_task",
          request_hash: "hash-1",
          status: "completed",
          response: {},
          created_at: new Date(),
        },
      ],
    });
    const store = createPostgresIdempotencyStore(client);

    await expect(store.claim(scope, "hash-1")).resolves.toEqual({
      status: "conflict",
      reason: "endpoint_mismatch",
    });
  });

  it("answers in_flight while another request still owns a fresh claim", async () => {
    const client = scriptedClient({
      read: [
        {
          endpoint: scope.endpoint,
          request_hash: "hash-1",
          status: "pending",
          response: null,
          created_at: new Date(),
        },
      ],
    });
    const store = createPostgresIdempotencyStore(client);

    await expect(store.claim(scope, "hash-1")).resolves.toEqual({
      status: "conflict",
      reason: "in_flight",
    });
  });

  it("takes over a claim a crashed process left behind", async () => {
    const client = scriptedClient({
      read: [
        {
          endpoint: scope.endpoint,
          request_hash: "hash-1",
          status: "pending",
          response: null,
          created_at: new Date(Date.now() - 5 * 60_000),
        },
      ],
      takeover: [{ key: "retry-key-0001" }],
    });
    const store = createPostgresIdempotencyStore(client);

    await expect(store.claim(scope, "hash-1")).resolves.toEqual({ status: "claimed" });
  });
});

describe("withIdempotency", () => {
  function store(claim: Awaited<ReturnType<IdempotencyStore["claim"]>>): IdempotencyStore & {
    complete: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
  } {
    return {
      claim: vi.fn(async () => claim),
      complete: vi.fn(async () => undefined),
      release: vi.fn(async () => undefined),
    };
  }

  it("runs and stores the answer when it owns the claim", async () => {
    const port = store({ status: "claimed" });
    const run = vi.fn(async () => ({ id: "task-1" }));

    await expect(withIdempotency(port, scope, { name: "x" }, run)).resolves.toEqual({ id: "task-1" });
    expect(port.complete).toHaveBeenCalledWith(scope, fingerprintOf({ name: "x" }), { id: "task-1" });
  });

  it("replays instead of running a second time", async () => {
    const port = store({ status: "replay", response: { id: "task-1" } });
    const run = vi.fn(async () => ({ id: "task-2" }));

    await expect(withIdempotency(port, scope, {}, run)).resolves.toEqual({ id: "task-1" });
    expect(run).not.toHaveBeenCalled();
  });

  it("turns a conflict into the domain envelope without running", async () => {
    const port = store({ status: "conflict", reason: "payload_mismatch" });
    const run = vi.fn(async () => ({ id: "task-2" }));

    await expect(withIdempotency(port, scope, {}, run)).rejects.toMatchObject({
      code: "conflict",
      details: { idempotency: "payload_mismatch" },
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("releases the claim when the write failed, so a retry can run", async () => {
    const port = store({ status: "claimed" });
    const failure = new Error("boom");

    await expect(
      withIdempotency(port, scope, {}, async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(port.release).toHaveBeenCalledTimes(1);
    expect(port.complete).not.toHaveBeenCalled();
  });
});
