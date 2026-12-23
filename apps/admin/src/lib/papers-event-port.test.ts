import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EVENT_LINK_MODULE_KEY,
  EventLinkError,
  unregisterEventLinkFactory,
} from "@027apps/core/api/event-links.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { DocumentsDeps } from "@027apps/papers/service.js";

const infra = vi.hoisted(() => ({
  db: { query: async () => ({ rows: [] }) } as QueryClient,
}));

const door = vi.hoisted(() => ({
  withDoor: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => ({ kind: "session", userId: "user-1", role: "user" }),
    deps: {},
    settingsDeps: { db: infra.db },
  }),
  runInTransaction: async (fn: (db: QueryClient) => Promise<unknown>) => fn(infra.db),
}));

vi.mock("@027apps/core/api/door.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/core/api/door.js")>()),
  withDoor: door.withDoor,
}));

import { documentsDeps, handleDocuments, json } from "./papers";

const caller: Caller = { kind: "session", userId: "user-1", role: "user" };

function accessDb(): QueryClient {
  return {
    async query(sql) {
      if (sql.includes("public.module_registry")) return { rows: [{ ok: 1 }] };
      return { rows: [] };
    },
  };
}

beforeEach(() => {
  door.withDoor.mockReset();
  unregisterEventLinkFactory(EVENT_LINK_MODULE_KEY);
});

describe("papers host event link port", () => {
  it("re-registers and resolves the Dates adapter through documentsDeps", async () => {
    const { documents } = await documentsDeps();
    expect(documents.resolveEventLinkPort).toBeTypeOf("function");

    const port = await documents.resolveEventLinkPort!({ caller, db: accessDb() });
    await expect(port.available()).resolves.toBe(true);

    const error = await port
      .create(
        { moduleKey: "", recordId: "", field: "" },
        {
          moduleKey: "",
          recordId: "",
          title: "Renew",
          startsAt: "2026-12-20",
          reminders: [],
        },
      )
      .catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(EventLinkError);
    expect((error as EventLinkError).code).toBe("invalid_input");
  });

  it("gives every handleDocuments use case the same host resolver", async () => {
    let captured: DocumentsDeps | undefined;
    door.withDoor.mockImplementationOnce(
      async (
        _req: Request,
        _options: unknown,
        _deps: unknown,
        fn: (ctx: Record<string, unknown>) => Promise<unknown>,
      ) => {
        const body = await fn({
          caller,
          searchParams: new URLSearchParams(),
          body: undefined,
          requestId: "test",
        });
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    );

    await handleDocuments(
      new Request("http://door.internal/api/v1/papers/doc-1/event", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
      { scopes: ["papers:read_write"], rateLimit: { identity: "user", limit: 60 } },
      async ({ documents }) => {
        captured = documents;
        return json({ ok: true });
      },
    );

    expect(captured?.resolveEventLinkPort).toBeTypeOf("function");
    const port = await captured!.resolveEventLinkPort!({ caller, db: accessDb() });
    await expect(port.available()).resolves.toBe(true);
  });
});
