import { afterEach, describe, expect, expectTypeOf, it } from "vitest";
import type { Caller } from "./types";
import type { QueryClient } from "./rate-limit-storage";
import {
  EVENT_LINK_MODULE_KEY,
  EventLinkError,
  createInMemoryEventLinkPort,
  registerEventLinkFactory,
  resolveEventLinkPort,
  unregisterEventLinkFactory,
  type EventLinkAdapter,
  type EventLinkErrorCode,
  type EventLinkInput,
  type EventLinkPort,
  type EventLinkSource,
  type EventLinkView,
  type EventReminderSpec,
  type EventReminderUnit,
} from "./event-links";

const SOURCE: EventLinkSource = {
  moduleKey: "papers",
  recordId: "doc-1",
  field: "expires_on",
};

const INPUT: EventLinkInput = {
  moduleKey: "papers",
  recordId: "doc-1",
  title: "Insurance",
  startsAt: "2027-01-15",
  reminders: [{ value: 7, unit: "days" }],
};

const sessionCaller: Caller = { kind: "session", userId: "user-1", role: "user" };
const adminCaller: Caller = { kind: "session", userId: "admin-1", role: "admin" };
const delegatedCaller: Caller = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["papers:read_write"],
  roleCap: "user",
  userId: "user-1",
};
const oauthCaller: Caller = {
  kind: "oauth",
  userId: "user-1",
  clientId: "client-1",
  scopes: ["papers:read_write"],
};
const anonCaller: Caller = { kind: "anon" };

type ModuleRow = { state: "installed" | "active" | "disabled"; isPublic: boolean };

interface AccessDbState {
  module: ModuleRow | null;
  grants: Record<string, boolean>;
  fail?: boolean;
}

/** Scripted QueryClient that answers the module access probe. */
function makeAccessDb(initial: Partial<AccessDbState> = {}): {
  db: QueryClient;
  state: AccessDbState;
  queries: { sql: string; params: unknown[] }[];
} {
  const state: AccessDbState = {
    module: { state: "active", isPublic: false },
    grants: {},
    ...initial,
  };
  const queries: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (state.fail) throw new Error("database unavailable");
      if (!sql.includes("public.module_registry")) return { rows: [] };
      const [moduleKey, admin, userId] = params as [string, boolean, string | null];
      if (moduleKey !== EVENT_LINK_MODULE_KEY || !state.module) return { rows: [] };
      if (state.module.state !== "active") return { rows: [] };
      const granted = userId !== null && state.grants[userId] === true;
      return state.module.isPublic || admin || granted ? { rows: [{ ok: 1 }] } : { rows: [] };
    },
  };
  return { db, state, queries };
}

function spyAdapter(overrides: Partial<EventLinkAdapter> = {}): {
  adapter: EventLinkAdapter;
  calls: { operation: string; args: unknown[] }[];
} {
  const calls: { operation: string; args: unknown[] }[] = [];
  const adapter: EventLinkAdapter = {
    async create(source, input) {
      calls.push({ operation: "create", args: [source, input] });
    },
    async update(source, input) {
      calls.push({ operation: "update", args: [source, input] });
    },
    async get(source) {
      calls.push({ operation: "get", args: [source] });
      return {
        eventId: "event-1",
        startsAt: "2027-01-15",
        title: "Insurance",
        reminders: [{ value: 7, unit: "days" }],
      };
    },
    async remove(source) {
      calls.push({ operation: "remove", args: [source] });
    },
    ...overrides,
  };
  return { adapter, calls };
}

async function rejectionCode(promise: Promise<unknown>): Promise<EventLinkErrorCode | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    expect(error).toBeInstanceOf(EventLinkError);
    return (error as EventLinkError).code;
  }
}

async function expectUnavailable(port: EventLinkPort): Promise<void> {
  expect(port).not.toBeNull();
  await expect(port.available()).resolves.toBe(false);
  await expect(rejectionCode(port.create(SOURCE, INPUT))).resolves.toBe("unavailable");
  await expect(rejectionCode(port.update(SOURCE, INPUT))).resolves.toBe("unavailable");
  await expect(rejectionCode(port.get(SOURCE))).resolves.toBe("unavailable");
  await expect(rejectionCode(port.remove(SOURCE))).resolves.toBe("unavailable");
}

afterEach(() => {
  unregisterEventLinkFactory(EVENT_LINK_MODULE_KEY);
});

describe("EventLinkPort contract types", () => {
  it("keeps the exact shape fixed by the spec", () => {
    expectTypeOf<EventReminderUnit>().toEqualTypeOf<"hours" | "days">();
    expectTypeOf<EventReminderSpec>().toEqualTypeOf<{ value: number; unit: EventReminderUnit }>();
    expectTypeOf<EventLinkSource>().toEqualTypeOf<{
      moduleKey: string;
      recordId: string;
      field: string;
    }>();
    expectTypeOf<EventLinkInput>().toEqualTypeOf<{
      moduleKey: string;
      recordId: string;
      title: string;
      startsAt: string;
      reminders: EventReminderSpec[];
    }>();
    expectTypeOf<EventLinkView>().toEqualTypeOf<{
      eventId: string;
      startsAt: string;
      title: string;
      reminders: EventReminderSpec[];
    }>();
    expectTypeOf<EventLinkErrorCode>().toEqualTypeOf<
      "unavailable" | "no_access" | "invalid_input" | "source_mismatch"
    >();
    expectTypeOf<EventLinkPort>().toEqualTypeOf<{
      available(): Promise<boolean>;
      create(source: EventLinkSource, input: EventLinkInput): Promise<void>;
      update(source: EventLinkSource, input: EventLinkInput): Promise<void>;
      get(source: EventLinkSource): Promise<EventLinkView | null>;
      remove(source: EventLinkSource): Promise<void>;
    }>();
    expectTypeOf(resolveEventLinkPort).parameters.toEqualTypeOf<
      [{ caller: Caller; db: QueryClient }]
    >();
    expectTypeOf(resolveEventLinkPort).returns.toEqualTypeOf<Promise<EventLinkPort>>();
  });

  it("pins the port to the dates module key the host adapter registers", () => {
    expect(EVENT_LINK_MODULE_KEY).toBe("dates");
  });

  it("carries the code in EventLinkError", () => {
    const error = new EventLinkError("source_mismatch");

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(EventLinkError);
    expect(error.name).toBe("EventLinkError");
    expect(error.message).toBe("source_mismatch");
    expect(error.code).toBe("source_mismatch");
  });
});

describe("resolveEventLinkPort", () => {
  it("returns the null implementation when the module is not installed", async () => {
    const { db } = makeAccessDb({ module: null });
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);

    await expectUnavailable(await resolveEventLinkPort({ caller: sessionCaller, db }));
  });

  it("returns the null implementation when the module is installed but not active", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);

    for (const state of ["installed", "disabled"] as const) {
      const { db } = makeAccessDb({ module: { state, isPublic: true } });
      await expectUnavailable(await resolveEventLinkPort({ caller: adminCaller, db }));
    }
  });

  it("returns the null implementation when the caller has no access", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);
    const { db } = makeAccessDb({ module: { state: "active", isPublic: false }, grants: {} });

    await expectUnavailable(await resolveEventLinkPort({ caller: sessionCaller, db }));
    await expectUnavailable(await resolveEventLinkPort({ caller: delegatedCaller, db }));
    await expectUnavailable(await resolveEventLinkPort({ caller: oauthCaller, db }));
  });

  it("ignores a revoked grant", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);
    const { db } = makeAccessDb({
      module: { state: "active", isPublic: false },
      grants: { "user-1": false },
    });

    await expectUnavailable(await resolveEventLinkPort({ caller: sessionCaller, db }));
  });

  it("returns the null implementation for an anonymous caller without querying", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);
    const { db, queries } = makeAccessDb({ module: { state: "active", isPublic: true } });

    await expectUnavailable(await resolveEventLinkPort({ caller: anonCaller, db }));
    expect(queries).toHaveLength(0);
  });

  it("returns the null implementation when the module is active but no implementation is registered", async () => {
    const { db } = makeAccessDb({ module: { state: "active", isPublic: true } });

    await expectUnavailable(await resolveEventLinkPort({ caller: sessionCaller, db }));
  });

  it("probes an active module, the public flag or a live grant for the dates key", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);
    const { db, queries } = makeAccessDb({
      module: { state: "active", isPublic: false },
      grants: { "user-1": true },
    });

    await resolveEventLinkPort({ caller: sessionCaller, db });

    expect(queries).toHaveLength(1);
    expect(queries[0]?.sql).toContain("from public.module_registry");
    expect(queries[0]?.sql).toContain("m.key = $1");
    expect(queries[0]?.sql).toContain("m.state = 'active'");
    expect(queries[0]?.sql).toContain("m.is_public");
    expect(queries[0]?.sql).toContain("public.user_modules");
    expect(queries[0]?.sql).toContain("revoked_at is null");
    expect(queries[0]?.params).toEqual([EVENT_LINK_MODULE_KEY, false, "user-1"]);
  });

  it("resolves the registered implementation for a granted user", async () => {
    const { adapter, calls } = spyAdapter();
    let seenCaller: Caller | null = null;
    let seenDb: QueryClient | null = null;
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, (deps) => {
      seenCaller = deps.caller;
      seenDb = deps.db;
      return adapter;
    });
    const { db, queries } = makeAccessDb({
      module: { state: "active", isPublic: false },
      grants: { "user-1": true },
    });

    const port = await resolveEventLinkPort({ caller: sessionCaller, db });

    await expect(port.available()).resolves.toBe(true);
    expect(queries[0]?.params[0]).toBe(EVENT_LINK_MODULE_KEY);
    await port.create(SOURCE, INPUT);
    await port.update(SOURCE, { ...INPUT, startsAt: "2027-02-01" });
    await expect(port.get(SOURCE)).resolves.toEqual({
      eventId: "event-1",
      startsAt: "2027-01-15",
      title: "Insurance",
      reminders: [{ value: 7, unit: "days" }],
    });
    await port.remove(SOURCE);

    expect(calls).toEqual([
      { operation: "create", args: [SOURCE, INPUT] },
      { operation: "update", args: [SOURCE, { ...INPUT, startsAt: "2027-02-01" }] },
      { operation: "get", args: [SOURCE] },
      { operation: "remove", args: [SOURCE] },
    ]);
    expect(seenCaller).toBe(sessionCaller);
    expect(seenDb).toBe(db);
  });

  it("grants access to a public active module, an admin and a delegated or oauth user with a grant", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);

    const publicDb = makeAccessDb({ module: { state: "active", isPublic: true } });
    await expect(
      (await resolveEventLinkPort({ caller: sessionCaller, db: publicDb.db })).available(),
    ).resolves.toBe(true);

    const adminDb = makeAccessDb({ module: { state: "active", isPublic: false } });
    await expect(
      (await resolveEventLinkPort({ caller: adminCaller, db: adminDb.db })).available(),
    ).resolves.toBe(true);

    const grantedDb = makeAccessDb({
      module: { state: "active", isPublic: false },
      grants: { "user-1": true },
    });
    await expect(
      (await resolveEventLinkPort({ caller: delegatedCaller, db: grantedDb.db })).available(),
    ).resolves.toBe(true);
    await expect(
      (await resolveEventLinkPort({ caller: oauthCaller, db: grantedDb.db })).available(),
    ).resolves.toBe(true);
  });

  it("returns null from get when the adapter reports the event missing", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter({ get: async () => null }).adapter);
    const { db } = makeAccessDb({ module: { state: "active", isPublic: true } });
    const port = await resolveEventLinkPort({ caller: sessionCaller, db });

    await expect(port.get(SOURCE)).resolves.toBeNull();
  });

  it("reflects a module state change after resolving and behaves as the null implementation", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);
    const { db, state } = makeAccessDb({ module: { state: "active", isPublic: true } });
    const port = await resolveEventLinkPort({ caller: sessionCaller, db });
    await expect(port.available()).resolves.toBe(true);

    state.module = { state: "disabled", isPublic: true };

    await expect(port.available()).resolves.toBe(false);
    await expect(rejectionCode(port.get(SOURCE))).resolves.toBe("unavailable");
    await expect(rejectionCode(port.create(SOURCE, INPUT))).resolves.toBe("unavailable");
    await expect(rejectionCode(port.update(SOURCE, INPUT))).resolves.toBe("unavailable");
    await expect(rejectionCode(port.remove(SOURCE))).resolves.toBe("unavailable");

    state.module = { state: "active", isPublic: true };
    await expect(port.available()).resolves.toBe(true);
    await expect(port.create(SOURCE, INPUT)).resolves.toBeUndefined();
  });

  it("reports unavailable when the probe query fails instead of throwing", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);
    const { db, state } = makeAccessDb({ module: { state: "active", isPublic: true } });

    state.fail = true;
    const port = await resolveEventLinkPort({ caller: sessionCaller, db });

    await expectUnavailable(port);
  });

  it("unregistering the implementation turns an already resolved port unavailable", async () => {
    registerEventLinkFactory(EVENT_LINK_MODULE_KEY, () => spyAdapter().adapter);
    const { db } = makeAccessDb({ module: { state: "active", isPublic: true } });
    const port = await resolveEventLinkPort({ caller: sessionCaller, db });

    unregisterEventLinkFactory(EVENT_LINK_MODULE_KEY);

    await expect(port.available()).resolves.toBe(false);
    await expect(rejectionCode(port.create(SOURCE, INPUT))).resolves.toBe("unavailable");
  });
});

describe("createInMemoryEventLinkPort", () => {
  it("creates a projection and returns its view", async () => {
    const port = createInMemoryEventLinkPort();

    await expect(port.available()).resolves.toBe(true);
    await port.create(SOURCE, INPUT);

    const view = await port.get(SOURCE);
    expect(view).toEqual({
      eventId: expect.any(String),
      startsAt: "2027-01-15",
      title: "Insurance",
      reminders: [{ value: 7, unit: "days" }],
    });
    expect(view?.eventId.length).toBeGreaterThan(0);
  });

  it("accepts both a calendar date and an ISO instant for startsAt", async () => {
    const port = createInMemoryEventLinkPort();
    const instant = "2027-03-10T09:30:00.000Z";

    await port.create(SOURCE, INPUT);
    await port.create({ ...SOURCE, recordId: "doc-2" }, {
      ...INPUT,
      recordId: "doc-2",
      startsAt: instant,
    });

    await expect(port.get(SOURCE)).resolves.toMatchObject({ startsAt: "2027-01-15" });
    await expect(port.get({ ...SOURCE, recordId: "doc-2" })).resolves.toMatchObject({
      startsAt: instant,
    });
  });

  it("is idempotent per source and keeps the first create values", async () => {
    const port = createInMemoryEventLinkPort();

    await port.create(SOURCE, INPUT);
    const first = await port.get(SOURCE);
    await port.create(SOURCE, {
      ...INPUT,
      title: "Other title",
      startsAt: "2028-05-01",
      reminders: [{ value: 1, unit: "hours" }],
    });

    await expect(port.get(SOURCE)).resolves.toEqual(first);
  });

  it("update rewrites startsAt and the validated reminders while ignoring the title", async () => {
    const port = createInMemoryEventLinkPort();
    await port.create(SOURCE, INPUT);

    await port.update(SOURCE, {
      ...INPUT,
      title: "",
      startsAt: "2027-02-20",
      reminders: [{ value: 30, unit: "days" }, { value: 7, unit: "hours" }],
    });

    await expect(port.get(SOURCE)).resolves.toMatchObject({
      startsAt: "2027-02-20",
      title: "Insurance",
      reminders: [{ value: 30, unit: "days" }, { value: 7, unit: "hours" }],
    });

    await expect(
      rejectionCode(
        port.update(SOURCE, {
          ...INPUT,
          startsAt: "2027-02-20",
          reminders: [{ value: 0, unit: "days" }],
        }),
      ),
    ).resolves.toBe("invalid_input");
  });

  it("rejects update for a source that does not exist", async () => {
    const port = createInMemoryEventLinkPort();

    await expect(rejectionCode(port.update(SOURCE, INPUT))).resolves.toBe("invalid_input");
  });

  it("rejects a source mismatch in create and update", async () => {
    const port = createInMemoryEventLinkPort();

    await expect(
      rejectionCode(port.create(SOURCE, { ...INPUT, moduleKey: "other" })),
    ).resolves.toBe("source_mismatch");
    await expect(
      rejectionCode(port.create(SOURCE, { ...INPUT, recordId: "doc-2" })),
    ).resolves.toBe("source_mismatch");
    await port.create(SOURCE, INPUT);
    await expect(
      rejectionCode(
        port.update(SOURCE, { ...INPUT, moduleKey: "other", startsAt: "2027-02-20" }),
      ),
    ).resolves.toBe("source_mismatch");
    await expect(
      rejectionCode(port.update(SOURCE, { ...INPUT, recordId: "doc-2", startsAt: "2027-02-20" })),
    ).resolves.toBe("source_mismatch");
  });

  it("rejects an invalid title, startsAt or reminders with invalid_input", async () => {
    const port = createInMemoryEventLinkPort();
    const invalidInputs: EventLinkInput[] = [
      { ...INPUT, title: "" },
      { ...INPUT, title: "   " },
      { ...INPUT, title: "a".repeat(121) },
      { ...INPUT, startsAt: "2027-02-30" },
      { ...INPUT, startsAt: "2027-02-29" },
      { ...INPUT, startsAt: "2027-01-15T10:00:00" },
      { ...INPUT, startsAt: "2027-01-15T10:00:00+02:00" },
      { ...INPUT, startsAt: "not-a-date" },
      { ...INPUT, reminders: [{ value: 0, unit: "days" }] },
      { ...INPUT, reminders: [{ value: 366, unit: "days" }] },
      { ...INPUT, reminders: [{ value: 1.5, unit: "hours" }] },
      { ...INPUT, reminders: [{ value: 1, unit: "minutes" as EventReminderUnit }] },
      { ...INPUT, reminders: [{ value: 1, unit: "hours" }, { value: 1, unit: "hours" }] },
      {
        ...INPUT,
        reminders: Array.from({ length: 11 }, (_, index) => ({
          value: index + 1,
          unit: "days" as const,
        })),
      },
    ];

    for (const input of invalidInputs) {
      await expect(rejectionCode(port.create(SOURCE, input))).resolves.toBe("invalid_input");
    }
    await expect(port.get(SOURCE)).resolves.toBeNull();
  });

  it("accepts a leap day and rejects an invalid calendar day", async () => {
    const port = createInMemoryEventLinkPort();

    await port.create(SOURCE, { ...INPUT, startsAt: "2028-02-29" });
    await expect(port.get(SOURCE)).resolves.toMatchObject({ startsAt: "2028-02-29" });
    await expect(
      rejectionCode(
        port.create({ ...SOURCE, recordId: "doc-2" }, { ...INPUT, recordId: "doc-2", startsAt: "2028-04-31" }),
      ),
    ).resolves.toBe("invalid_input");
  });

  it("returns null from get when the projection does not exist and remove is idempotent", async () => {
    const port = createInMemoryEventLinkPort();
    const other = { ...SOURCE, recordId: "doc-2" };

    await expect(port.get(SOURCE)).resolves.toBeNull();
    await expect(port.remove(SOURCE)).resolves.toBeUndefined();
    await port.create(SOURCE, INPUT);
    await port.remove(SOURCE);
    await expect(port.get(SOURCE)).resolves.toBeNull();
    await expect(port.remove(SOURCE)).resolves.toBeUndefined();
    await expect(port.get(other)).resolves.toBeNull();
  });

  it("treats a dismissed projection as hidden, frozen and removable", async () => {
    const port = createInMemoryEventLinkPort();
    await port.create(SOURCE, INPUT);
    const original = await port.get(SOURCE);

    port.dismiss(SOURCE);

    await expect(port.get(SOURCE)).resolves.toBeNull();
    await port.create(SOURCE, { ...INPUT, title: "Retry title" });
    await port.update(SOURCE, { ...INPUT, startsAt: "2027-03-01" });
    await expect(port.get(SOURCE)).resolves.toBeNull();

    await port.remove(SOURCE);
    await port.create(SOURCE, INPUT);
    const regenerated = await port.get(SOURCE);
    expect(regenerated).toMatchObject({
      startsAt: original?.startsAt,
      title: original?.title,
      reminders: original?.reminders,
    });
    expect(regenerated?.eventId).not.toBe(original?.eventId);
  });

  it("rejects every operation with unavailable while unavailable", async () => {
    const port = createInMemoryEventLinkPort({ available: false });

    await expectUnavailable(port);

    port.setAvailable(true);
    await expect(port.available()).resolves.toBe(true);
    await expect(port.create(SOURCE, INPUT)).resolves.toBeUndefined();
  });
});

describe("fake papers consumer", () => {
  it("links, moves and unlinks a paper date only through the port", async () => {
    const port = createInMemoryEventLinkPort();
    const document = { id: "doc-1", expiresOn: "2027-01-15" };
    const source = (): EventLinkSource => ({
      moduleKey: "papers",
      recordId: document.id,
      field: "expires_on",
    });
    const input = (): EventLinkInput => ({
      moduleKey: "papers",
      recordId: document.id,
      title: "Insurance",
      startsAt: document.expiresOn,
      reminders: [{ value: 30, unit: "days" }],
    });

    await port.create(source(), input());
    expect(await port.get(source())).toMatchObject({ startsAt: "2027-01-15" });

    document.expiresOn = "2027-03-01";
    await port.update(source(), { ...input(), title: "User renamed title" });
    expect(await port.get(source())).toMatchObject({
      startsAt: "2027-03-01",
      title: "Insurance",
    });

    await port.remove(source());
    expect(await port.get(source())).toBeNull();
  });
});
