import { describe, expect, it, vi } from "vitest";
import type { QueryClient } from "../api/rate-limit-storage.js";
import { publishPending, type PushPort, type RealtimePort } from "./service.js";

/**
 * The push data map (sprint 18, task 5): an `invitation.*` push carries
 * `key`/`module`, `state` for the resolved event and the seat count as
 * `seats` — never a name and never `amount`, which the app renders as money
 * (spec §10/R5, revised after the QA round). Business events (owe-no) keep
 * their description/group/actor/amount/currency unchanged.
 */

interface RecordedQuery {
  sql: string;
  params: unknown[];
}

function fakeDb(handlers: Record<string, (params: unknown[]) => unknown[]>): {
  db: QueryClient;
  queries: RecordedQuery[];
} {
  const queries: RecordedQuery[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      queries.push({ sql, params });
      for (const [needle, respond] of Object.entries(handlers)) {
        if (sql.includes(needle)) {
          return { rows: respond(params) as Record<string, unknown>[] };
        }
      }
      return { rows: [] };
    },
  };
  return { db, queries };
}

function claimedEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    event_id: "e-1",
    request_id: null,
    module_key: null,
    type: "invitation.request_resolved",
    target: "user",
    subject_id: "u-1",
    resource: { request_id: "req-1", state: "approved", amount: 3, places: 3 },
    payload: null,
    notify: ["push"],
    attempts: 1,
    hook_applied: null,
    ...overrides,
  };
}

function realtimePort(): RealtimePort {
  return { publish: vi.fn().mockResolvedValue(undefined) };
}

function pushPort(): PushPort {
  return { send: vi.fn().mockResolvedValue([]) };
}

/** Runs one claimed event through `publishPending` and returns the push data. */
async function pushDataFor(
  event: Record<string, unknown>,
): Promise<{ realtime: RealtimePort; push: PushPort; data: Record<string, string> }> {
  const realtime = realtimePort();
  const push = pushPort();
  const { db } = fakeDb({
    "set claimed_until = now()": () => [event],
    "select distinct d.push_token": () => [{ push_token: "tok-1" }],
    "set state = 'published'": () => [],
  });

  const result = await publishPending({ db, realtime, push }, 20);
  expect(result.published).toBe(1);
  expect(push.send).toHaveBeenCalledTimes(1);
  const [tokens, data] = (push.send as ReturnType<typeof vi.fn>).mock.calls[0] as [
    string[],
    Record<string, string>,
  ];
  expect(tokens).toEqual(["tok-1"]);
  return { realtime, push, data };
}

describe("push data map", () => {
  it("invitation.request_resolved sends key, module, state and the seat count", async () => {
    const { data } = await pushDataFor(claimedEvent());

    expect(data).toEqual({
      key: "push.invitation_request_resolved",
      module: "027apps",
      state: "approved",
      seats: "3",
    });
    expect(data).not.toHaveProperty("amount");
    expect(data).not.toHaveProperty("places");
    expect(data).not.toHaveProperty("actor");
    expect(data).not.toHaveProperty("description");
  });

  it("invitation.requested names the seat count, never a name or a money amount", async () => {
    const { data } = await pushDataFor(
      claimedEvent({
        type: "invitation.requested",
        target: "admins",
        subject_id: null,
        resource: { request_id: "req-1", actor_name: "Eric", amount: 5, places: 5, level: 1, remaining: 0 },
      }),
    );

    expect(data).toEqual({
      key: "push.invitation_requested",
      module: "027apps",
      seats: "5",
    });
    expect(data).not.toHaveProperty("actor");
    expect(data).not.toHaveProperty("places");
    expect(data).not.toHaveProperty("amount");
    expect(data).not.toHaveProperty("description");
  });

  it("keeps description, actor and amount for a non-invitation push", async () => {
    const { data } = await pushDataFor(
      claimedEvent({
        type: "expense.created",
        resource: {
          description: "Dinner",
          actor_name: "Ada",
          amount_minor: 1000,
          currency: "EUR",
        },
      }),
    );

    expect(data.key).toBe("push.expense_created");
    expect(data.module).toBe("027apps");
    expect(data).toMatchObject({
      description: "Dinner",
      actor: "Ada",
      amount: "1000",
      currency: "EUR",
    });
  });

  it("carries the month and group target for a Finances missing-statement reminder", async () => {
    const { data } = await pushDataFor(
      claimedEvent({
        type: "finances.statement_missing",
        module_key: "finances",
        target: "user",
        subject_id: "u-owner",
        resource: {
          bank_account_id: "b-1",
          bank_account_name: "Nómina",
          description: "Nómina",
          group_id: "g-1",
          group_name: "Familia",
          month: "2026-11",
          actor_id: null,
          actor_name: "",
        },
      }),
    );

    expect(data).toEqual({
      key: "push.finances_statement_missing",
      module: "finances",
      description: "Nómina",
      group: "Familia",
      target: "g-1",
      month: "2026-11",
    });
  });

  it("filters dates.reminder pushes by the dates.reminder kind", async () => {
    const queries: ReturnType<typeof fakeDb>["queries"] = [];
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        if (sql.includes("set claimed_until = now()")) {
          return {
            rows: [
              claimedEvent({
                type: "dates.reminder",
                module_key: "dates",
                target: "user",
                subject_id: "u-1",
                resource: { event_id: "ev-1", title: "Birthday" },
              }),
            ],
          };
        }
        if (sql.includes("select distinct d.push_token")) return { rows: [{ push_token: "tok-1" }] };
        return { rows: [] };
      },
    };

    await publishPending({ db, realtime: realtimePort(), push: pushPort() }, 20);

    const recipients = queries.find((query) => query.sql.includes("device_notification_mutes"));
    expect(recipients?.params).toContain("dates.reminder");
  });

  it("dates.reminder sends the event id, title, offset and start", async () => {
    const { data } = await pushDataFor(
      claimedEvent({
        type: "dates.reminder",
        module_key: "dates",
        target: "user",
        subject_id: "u-1",
        resource: {
          event_id: "ev-123",
          title: "Dentist",
          value: 2,
          unit: "hours",
          starts_at: "2026-12-25T09:00:00.000Z",
        },
      }),
    );

    expect(data).toEqual({
      key: "push.dates_reminder",
      module: "dates",
      resource_id: "ev-123",
      title: "Dentist",
      value: "2",
      unit: "hours",
      starts_at: "2026-12-25T09:00:00.000Z",
    });
  });

  it("drops target:user recipients without active access to the dates module", async () => {
    const queries: ReturnType<typeof fakeDb>["queries"] = [];
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        if (sql.includes("set claimed_until = now()")) {
          return {
            rows: [
              claimedEvent({
                type: "dates.reminder",
                module_key: "dates",
                target: "user",
                subject_id: "u-revoked",
                resource: { event_id: "ev-1", title: "Birthday", value: 1, unit: "days", starts_at: "2026-12-25T09:00:00.000Z" },
              }),
            ],
          };
        }
        if (sql.includes("select distinct d.push_token")) {
          // Emulates the database: only a recipient holding an active grant
          // passes the module access filter.
          const filtersAccess = sql.includes("public.user_modules") && sql.includes("revoked_at is null");
          return { rows: filtersAccess ? [] : [{ push_token: "tok-revoked" }] };
        }
        return { rows: [] };
      },
    };
    const push = pushPort();

    const result = await publishPending({ db, realtime: realtimePort(), push }, 20);

    expect(result.published).toBe(1);
    expect(push.send).not.toHaveBeenCalled();
    const recipients = queries.find((query) => query.sql.includes("select distinct d.push_token"));
    expect(recipients?.sql).toContain("public.module_registry");
    expect(recipients?.sql).toContain("public.user_modules");
    expect(recipients?.params).toContain("dates");
  });

  it("keeps core user notices independent of module grants", async () => {
    await pushDataFor(
      claimedEvent({
        type: "user.deactivated",
        module_key: null,
        target: "user",
        subject_id: "u-1",
        resource: { id: "u-1", display_name: "User" },
      }),
    );
  });

  it("splits FCM tokens and web push subscriptions by the device platform", async () => {
    const queries: ReturnType<typeof fakeDb>["queries"] = [];
    const subscription = JSON.stringify({
      endpoint: "https://push.example.test/sub",
      keys: { p256dh: "x", auth: "y" },
    });
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        if (sql.includes("set claimed_until = now()")) return { rows: [claimedEvent()] };
        if (sql.includes("select distinct d.push_token")) {
          return {
            rows: [
              { push_token: "fcm-1", platform: "android" },
              { push_token: subscription, platform: "web" },
            ],
          };
        }
        return { rows: [] };
      },
    };
    const realtime = realtimePort();
    const send = vi.fn().mockResolvedValue([]);
    const sendWeb = vi.fn().mockResolvedValue([]);
    const push: PushPort = { send, sendWeb };

    const result = await publishPending({ db, realtime, push }, 20);

    expect(result.published).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(["fcm-1"], expect.objectContaining({ key: "push.invitation_request_resolved" }));
    expect(sendWeb).toHaveBeenCalledTimes(1);
    expect(sendWeb).toHaveBeenCalledWith([subscription], expect.objectContaining({
      key: "push.invitation_request_resolved",
    }));
    const recipients = queries.find((query) => query.sql.includes("select distinct d.push_token"));
    expect(recipients?.sql).toContain("d.platform");
  });

  it("skips web subscriptions when no web sender is configured and never sends an empty FCM batch", async () => {
    const subscription = JSON.stringify({
      endpoint: "https://push.example.test/sub",
      keys: { p256dh: "x", auth: "y" },
    });
    const db: QueryClient = {
      async query(sql: string) {
        if (sql.includes("set claimed_until = now()")) return { rows: [claimedEvent()] };
        if (sql.includes("select distinct d.push_token")) {
          return { rows: [{ push_token: subscription, platform: "web" }] };
        }
        return { rows: [] };
      },
    };
    const send = vi.fn().mockResolvedValue([]);

    const result = await publishPending({ db, realtime: realtimePort(), push: { send } }, 20);

    expect(result.published).toBe(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("revokes a web subscription the push service reports as gone", async () => {
    const queries: ReturnType<typeof fakeDb>["queries"] = [];
    const subscription = JSON.stringify({
      endpoint: "https://push.example.test/gone",
      keys: { p256dh: "x", auth: "y" },
    });
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        if (sql.includes("set claimed_until = now()")) return { rows: [claimedEvent()] };
        if (sql.includes("select distinct d.push_token")) {
          return { rows: [{ push_token: subscription, platform: "web" }] };
        }
        return { rows: [] };
      },
    };
    const sendWeb = vi.fn().mockResolvedValue([{ token: subscription, error: "UNREGISTERED" }]);

    const result = await publishPending(
      { db, realtime: realtimePort(), push: { send: vi.fn(), sendWeb } },
      20,
    );

    expect(result.published).toBe(1);
    const revoke = queries.find((query) =>
      query.sql.includes("update public.devices set revoked_at = now() where push_token = any"),
    );
    expect(revoke?.params[0]).toEqual([subscription]);
  });

  it("does not send to a device that turned its notifications off (recipient filter)", async () => {
    const queries: ReturnType<typeof fakeDb>["queries"] = [];
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        if (sql.includes("set claimed_until = now()")) return { rows: [claimedEvent()] };
        // A real database applies `d.push_enabled` and returns no row for a
        // device with the master switch off; emulate that answer here.
        if (sql.includes("select distinct d.push_token")) return { rows: [] };
        return { rows: [] };
      },
    };
    const send = vi.fn().mockResolvedValue([]);
    const sendWeb = vi.fn().mockResolvedValue([]);

    await publishPending({ db, realtime: realtimePort(), push: { send, sendWeb } }, 20);

    expect(send).not.toHaveBeenCalled();
    expect(sendWeb).not.toHaveBeenCalled();
    const recipients = queries.find((query) => query.sql.includes("select distinct d.push_token"));
    expect(recipients?.sql).toContain("d.push_enabled");
    expect(recipients?.sql).toContain("d.push_token is not null and d.revoked_at is null");
  });

  it("carries the request id an actionable notification answers against", async () => {
    const { data } = await pushDataFor(
      claimedEvent({
        type: "todo.request_created",
        module_key: "todo",
        target: "user",
        subject_id: "u-2",
        resource: {
          request_id: "req-9",
          task_id: "task-1",
          description: "Sacar la basura",
          group_name: "Casa",
          actor_name: "Luis",
          group_id: "g-1",
        },
      }),
    );

    expect(data).toMatchObject({
      key: "push.todo_request_created",
      module: "todo",
      description: "Sacar la basura",
      group: "Casa",
      actor: "Luis",
      target: "g-1",
      request_id: "req-9",
      // The web client opens the task from the notification tap.
      task_id: "task-1",
    });
  });
});

describe("routines push data", () => {
  it("routines.take maps routine, title, time, date, scheduled_at and category without notes", async () => {
    const { data } = await pushDataFor(
      claimedEvent({
        type: "routines.take",
        module_key: "routines",
        target: "user",
        subject_id: "u-1",
        resource: {
          routine_id: "routine-1",
          title: "Medication",
          time: "09:00",
          date: "2026-04-12",
          scheduled_at: "2026-04-12T07:00:00.000Z",
          category: "medication",
          notes: "secret note",
        },
      }),
    );
    expect(data).toEqual({
      key: "push.routines_take",
      module: "routines",
      resource_id: "routine-1",
      routine_id: "routine-1",
      title: "Medication",
      time: "09:00",
      date: "2026-04-12",
      scheduled_at: "2026-04-12T07:00:00.000Z",
      category: "medication",
    });
    expect(data).not.toHaveProperty("notes");
  });

  it("routines.courtesy maps actor, state, title, time and date without notes", async () => {
    const { data } = await pushDataFor(
      claimedEvent({
        type: "routines.courtesy",
        module_key: "routines",
        target: "user",
        subject_id: "u-2",
        resource: {
          routine_id: "routine-1",
          title: "Medication",
          date: "2026-04-12",
          time: "09:00",
          state: "done",
          actor_name: "Ana",
          notes: "secret note",
        },
      }),
    );
    expect(data).toEqual({
      key: "push.routines_courtesy",
      module: "routines",
      resource_id: "routine-1",
      routine_id: "routine-1",
      title: "Medication",
      time: "09:00",
      date: "2026-04-12",
      state: "done",
      actor: "Ana",
      actor_name: "Ana",
    });
    expect(data).not.toHaveProperty("notes");
  });

  it("routes web subscriptions to sendWeb and native tokens to send by platform", async () => {
    const realtime = realtimePort();
    const push: PushPort = {
      send: vi.fn().mockResolvedValue([]),
      sendWeb: vi.fn().mockResolvedValue([]),
    };
    const db: QueryClient = {
      async query(sql: string) {
        if (sql.includes("set claimed_until = now()")) {
          return {
            rows: [
              claimedEvent({
                type: "routines.take",
                module_key: "routines",
                target: "user",
                subject_id: "u-1",
                resource: { routine_id: "routine-1", title: "Vitamin", time: "09:00", date: "2026-04-12" },
              }),
            ],
          };
        }
        if (sql.includes("select distinct d.push_token") && sql.includes("d.user_id = $1")) {
          return {
            rows: [
              { push_token: "web-subscription", platform: "web" },
              { push_token: "android-token", platform: "android" },
            ],
          };
        }
        return { rows: [] };
      },
    };
    await publishPending({ db, realtime, push }, 20);
    expect(push.send).toHaveBeenCalledWith(["android-token"], expect.objectContaining({ key: "push.routines_take" }));
    expect(push.sendWeb).toHaveBeenCalledWith(
      ["web-subscription"],
      expect.objectContaining({ key: "push.routines_take" }),
    );
  });

  it("filters routines notices by their notification kind and module access", async () => {
    const queries: ReturnType<typeof fakeDb>["queries"] = [];
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        if (sql.includes("set claimed_until = now()")) {
          return {
            rows: [
              claimedEvent({
                type: "routines.courtesy",
                module_key: "routines",
                target: "user",
                subject_id: "u-2",
                resource: { routine_id: "routine-1", title: "Vitamin", state: "done" },
              }),
            ],
          };
        }
        if (sql.includes("select distinct d.push_token")) return { rows: [] };
        return { rows: [] };
      },
    };
    await publishPending({ db, realtime: realtimePort(), push: pushPort() }, 20);
    const recipients = queries.find((query) => query.sql.includes("device_notification_mutes"));
    expect(recipients?.params).toContain("routines.courtesy");
    expect(recipients?.params).toContain("routines");
    expect(recipients?.sql).toContain("public.user_modules");
  });
});
