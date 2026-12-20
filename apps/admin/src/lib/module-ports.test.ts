import { describe, expect, it } from "vitest";
import {
  EVENT_LINK_MODULE_KEY,
  resolveEventLinkPort,
  unregisterEventLinkFactory,
} from "@027apps/core/api/event-links.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { createEventLinkAdapter } from "@027apps/events/port.js";
import { MODULE_PORTS, registerModulePorts } from "./module-ports";

const caller: Caller = { kind: "session", userId: "user-1", role: "user" };

function accessDb(): QueryClient {
  return {
    async query(sql) {
      if (sql.includes("public.module_registry")) return { rows: [{ ok: 1 }] };
      return { rows: [] };
    },
  };
}

describe("host module ports", () => {
  it("maps the events module to the events adapter", () => {
    expect(MODULE_PORTS.events).toBe(createEventLinkAdapter);
  });

  it("registers the events EventLinkPort factory for Core resolution", async () => {
    unregisterEventLinkFactory(EVENT_LINK_MODULE_KEY);
    const before = await resolveEventLinkPort({ caller, db: accessDb() });
    await expect(before.available()).resolves.toBe(false);

    registerModulePorts();
    const port = await resolveEventLinkPort({ caller, db: accessDb() });
    await expect(port.available()).resolves.toBe(true);
    await expect(
      port.get({ moduleKey: "fixture", recordId: "doc-1", field: "expires_on" }),
    ).resolves.toBeNull();
  });
});
