import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import { enqueueEvent, publishPending, wireEvent, type RealtimeDeps } from "@027apps/core/realtime/service.js";

const email = (name: string) => `rt-${name}-${Date.now()}-${Math.random()}@test.local`;

async function inRollback(fn: (c: ClientBase) => Promise<void>): Promise<void> {
  await withClient(async (c) => {
    await c.query("BEGIN");
    await query(c, "delete from public.event_outbox");
    try {
      await fn(c);
    } finally {
      await c.query("ROLLBACK");
    }
  });
}

async function user(c: ClientBase, role: "admin" | "user" = "user") {
  return createTestUser(c, { email: email(role), role });
}

describe("event outbox", () => {
  it("enqueues and publishes the wire envelope without target metadata", async () => {
    await inRollback(async (c) => {
      const who = await user(c);
      const messages: { topic: string; message: unknown }[] = [];
      const deps: RealtimeDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
        realtime: {
          publish: async (topic, message) => {
            messages.push({ topic, message });
          },
        },
      };

      await enqueueEvent(deps.db, {
        type: "user.deactivated",
        target: "user",
        subject_id: who.id,
        resource: { id: who.id, display_name: "User" },
        payload: { reason: "test" },
      });

      const result = await publishPending(deps);
      expect(result).toEqual({ published: 1, retried: 0, failed: 0 });
      expect(messages).toHaveLength(1);
      expect(messages[0]!.topic).toBe(`user-${who.id}`);
      expect(messages[0]!.message).toEqual({
        type: "user.deactivated",
        resource: { id: who.id, display_name: "User" },
        payload: { reason: "test" },
      });
      expect(messages[0]!.message).not.toHaveProperty("target");

      const { rows } = await query(c, "select state, published_at from public.event_outbox");
      expect(rows[0]).toMatchObject({ state: "published" });
      expect(rows[0]!.published_at).not.toBeNull();

      // A published event is never claimed again.
      expect(await publishPending(deps)).toEqual({ published: 0, retried: 0, failed: 0 });
    });
  });

  it("sends push to the subject's devices only and revokes invalid tokens", async () => {
    await inRollback(async (c) => {
      const who = await user(c);
      const other = await user(c);
      await query(c, "insert into public.devices (user_id, platform, push_token) values ($1, 'android', 'fcm-subject')", [who.id]);
      await query(c, "insert into public.devices (user_id, platform, push_token) values ($1, 'android', 'fcm-other')", [other.id]);

      const sent: string[] = [];
      const deps: RealtimeDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
        realtime: { publish: async () => {} },
        push: {
          send: async (tokens) => {
            sent.push(...tokens);
            return tokens.map((token) => ({ token, error: token === "fcm-subject" ? ("UNREGISTERED" as const) : undefined }));
          },
        },
      };

      await enqueueEvent(deps.db, {
        type: "invitation.redeemed",
        target: "user",
        subject_id: who.id,
        resource: { id: "inv-1" },
        notify: ["push"],
      });
      await publishPending(deps);

      expect(sent).toEqual(["fcm-subject"]);
      const { rows } = await query(c, "select revoked_at from public.devices where push_token = 'fcm-subject'");
      expect(rows[0]!.revoked_at).not.toBeNull();
      const { rows: otherDevice } = await query(c, "select revoked_at from public.devices where push_token = 'fcm-other'");
      expect(otherDevice[0]!.revoked_at).toBeNull();
    });
  });

  it("skips a device with the master off or the kind muted, and sends to the rest", async () => {
    await inRollback(async (c) => {
      const who = await user(c);
      await query(
        c,
        "insert into public.devices (user_id, platform, push_token, push_enabled) values ($1, 'android', 'fcm-on-device', true)",
        [who.id],
      );
      await query(
        c,
        "insert into public.devices (user_id, platform, push_token, push_enabled) values ($1, 'android', 'fcm-off-device', false)",
        [who.id],
      );
      const { rows: muted } = await query(
        c,
        "insert into public.devices (user_id, platform, push_token) values ($1, 'android', 'fcm-muted-device') returning id",
        [who.id],
      );
      await query(
        c,
        "insert into public.device_notification_mutes (device_id, kind) values ($1, 'invitation.requested')",
        [muted[0]!.id],
      );

      const sent: string[] = [];
      const deps: RealtimeDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
        realtime: { publish: async () => {} },
        push: {
          send: async (tokens) => {
            sent.push(...tokens);
            return tokens.map((token) => ({ token }));
          },
        },
      };

      await enqueueEvent(deps.db, {
        type: "invitation.requested",
        target: "user",
        subject_id: who.id,
        resource: { places: 2 },
        notify: ["push"],
      });
      await publishPending(deps);

      expect(sent).toEqual(["fcm-on-device"]);
    });
  });

  // Regression: the channel members function lives in the module's own schema
  // (the installer grants a module nothing else), and the relay looked for it in
  // `public`, so every channel push went out to zero recipients.
  it("resolves a channel members function from the module schema", async () => {
    await inRollback(async (c) => {
      const who = await user(c);
      const moduleKey = `pushdemo-${Date.now()}`;
      const schema = `module_${moduleKey.replace(/-/g, "_")}`;
      await query(
        c,
        "insert into public.module_registry (key, name, version, state, manifest_digest) values ($1, $1, '1.0.0', 'active', 'sha256:0000000000000000000000000000000000000000000000000000000000000000')",
        [moduleKey],
      );
      await query(c, "insert into public.module_channels (module_key, pattern, members_fn) values ($1, 'pushdemo-group-{id}', 'channel_members')", [moduleKey]);
      await query(c, `create schema ${schema}`);
      await query(
        c,
        `create function ${schema}.channel_members(topic text) returns setof uuid language sql stable as $$
           select m.id from public.profiles m where topic = 'pushdemo-group-' || m.id::text
         $$`,
      );
      await query(c, "insert into public.devices (user_id, platform, push_token) values ($1, 'android', 'fcm-channel')", [who.id]);

      const sent: string[] = [];
      const deps: RealtimeDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
        realtime: { publish: async () => {} },
        push: {
          send: async (tokens) => {
            sent.push(...tokens);
            return tokens.map((token) => ({ token }));
          },
        },
      };

      await enqueueEvent(deps.db, {
        type: "pushdemo.created",
        target: `channel:pushdemo-group-${who.id}`,
        module_key: moduleKey,
        resource: { id: who.id, actor_id: who.id },
        notify: ["push"],
      });
      expect((await publishPending(deps)).published).toBe(1);
      // The actor's own change never pushes back to the actor.
      expect(sent).toEqual([]);

      await query(c, "delete from public.event_outbox");
      await enqueueEvent(deps.db, {
        type: "pushdemo.created",
        target: `channel:pushdemo-group-${who.id}`,
        module_key: moduleKey,
        resource: { id: who.id, actor_id: crypto.randomUUID() },
        notify: ["push"],
      });
      expect((await publishPending(deps)).published).toBe(1);
      expect(sent).toEqual(["fcm-channel"]);
    });
  });

  it("maps events.reminder push data and drops recipients without active module access", async () => {
    await inRollback(async (c) => {
      const admin = await user(c, "admin");
      const granted = await user(c);
      const revoked = await user(c);
      const withoutGrant = await user(c);
      await query(
        c,
        `insert into public.module_registry (key, name, version, state, is_public, manifest_digest)
         values ('events', 'Events', '1.0.0', 'active', false, $1)
         on conflict (key) do update set state = 'active', is_public = false`,
        [`sha256:${"0".repeat(64)}`],
      );
      await query(
        c,
        "insert into public.user_modules (user_id, module_key, granted_by) values ($1, 'events', $2)",
        [granted.id, admin.id],
      );
      await query(
        c,
        `insert into public.user_modules (user_id, module_key, granted_by, revoked_at)
         values ($1, 'events', $2, now())`,
        [revoked.id, admin.id],
      );
      const tokens = {
        granted: `fcm-granted-${crypto.randomUUID()}`,
        revoked: `fcm-revoked-${crypto.randomUUID()}`,
        withoutGrant: `fcm-no-grant-${crypto.randomUUID()}`,
      };
      await query(
        c,
        "insert into public.devices (user_id, platform, push_token) values ($1, 'android', $2)",
        [granted.id, tokens.granted],
      );
      await query(
        c,
        "insert into public.devices (user_id, platform, push_token) values ($1, 'android', $2)",
        [revoked.id, tokens.revoked],
      );
      await query(
        c,
        "insert into public.devices (user_id, platform, push_token) values ($1, 'android', $2)",
        [withoutGrant.id, tokens.withoutGrant],
      );

      const sent: { tokens: string[]; data: Record<string, string> }[] = [];
      const deps: RealtimeDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
        realtime: { publish: async () => {} },
        push: {
          send: async (recipientTokens, data) => {
            sent.push({ tokens: recipientTokens, data });
            return recipientTokens.map((token) => ({ token }));
          },
        },
      };
      const startsAt = "2026-12-25T09:00:00.000Z";
      const resource = {
        event_id: "ev-db-1",
        title: "Dentist",
        value: 2,
        unit: "hours",
        starts_at: startsAt,
      };
      for (const who of [granted, revoked, withoutGrant]) {
        await enqueueEvent(deps.db, {
          type: "events.reminder",
          target: "user",
          subject_id: who.id,
          module_key: "events",
          resource,
          notify: ["push"],
        });
      }

      expect((await publishPending(deps)).published).toBe(3);
      expect(sent).toEqual([
        {
          tokens: [tokens.granted],
          data: {
            key: "push.events_reminder",
            module: "events",
            resource_id: "ev-db-1",
            title: "Dentist",
            value: "2",
            unit: "hours",
            starts_at: startsAt,
          },
        },
      ]);
    });
  });

  it("retries with backoff and marks failed after the attempt budget", async () => {
    await inRollback(async (c) => {
      const deps: RealtimeDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
        realtime: { publish: async () => { throw new Error("transport down"); } },
        maxAttempts: 2,
      };

      await enqueueEvent(deps.db, {
        type: "module.installed",
        target: "admins",
        resource: { key: "demo" },
      });

      expect(await publishPending(deps)).toEqual({ published: 0, retried: 1, failed: 0 });
      const { rows: first } = await query(c, "select state, attempts, next_attempt_at from public.event_outbox");
      expect(first[0]).toMatchObject({ state: "pending", attempts: 1 });
      expect(first[0]!.next_attempt_at).not.toBeNull();

      await query(c, "update public.event_outbox set next_attempt_at = now() - interval '1 second'");
      expect(await publishPending(deps)).toEqual({ published: 0, retried: 0, failed: 1 });
      const { rows: second } = await query(c, "select state, failed_at from public.event_outbox");
      expect(second[0]!.state).toBe("failed");
      expect(second[0]!.failed_at).not.toBeNull();
    });
  });

  it("rejects an undeclared channel and a bad target", async () => {
    await inRollback(async (c) => {
      const deps: RealtimeDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
        realtime: { publish: async () => {} },
      };
      await expect(
        enqueueEvent(deps.db, { type: "x", target: "user", resource: {} }),
      ).rejects.toMatchObject({ code: "validation_failed" });

      await enqueueEvent(deps.db, {
        type: "expense.created",
        target: `channel:expense-group-${crypto.randomUUID()}`,
        resource: { id: "1" },
      });
      const result = await publishPending(deps);
      expect(result.published).toBe(0);
      const { rows } = await query(c, "select state from public.event_outbox");
      expect(rows[0]!.state).toBe("pending");
    });
  });

  it("validates the emitting module for channel events", async () => {
    await inRollback(async (c) => {
      const moduleKey = `demo-${Date.now()}`;
      await query(
        c,
        "insert into public.module_registry (key, name, version, state, manifest_digest) values ($1, $1, '1.0.0', 'active', 'sha256:0000000000000000000000000000000000000000000000000000000000000000')",
        [moduleKey],
      );
      const otherKey = `other-${Date.now()}`;
      await query(
        c,
        "insert into public.module_registry (key, name, version, state, manifest_digest) values ($1, $1, '1.0.0', 'active', 'sha256:0000000000000000000000000000000000000000000000000000000000000000')",
        [otherKey],
      );
      await query(c, "insert into public.module_channels (module_key, pattern, members_fn) values ($1, 'expense-group-{id}', 'test_members')", [moduleKey]);
      const topic = `expense-group-${crypto.randomUUID()}`;
      const messages: { topic: string }[] = [];
      const deps: RealtimeDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
        realtime: {
          publish: async (topicValue) => {
            messages.push({ topic: topicValue });
          },
        },
      };

      await enqueueEvent(deps.db, {
        type: "expense.created",
        target: `channel:${topic}`,
        module_key: otherKey,
        resource: { id: "1" },
      });
      expect((await publishPending(deps)).published).toBe(0);

      await query(c, "delete from public.event_outbox");
      await enqueueEvent(deps.db, {
        type: "expense.created",
        target: `channel:${topic}`,
        module_key: moduleKey,
        resource: { id: "1" },
      });
      expect((await publishPending(deps)).published).toBe(1);
      expect(messages[0]!.topic).toBe(topic);
    });
  });

  it("fails closed when the realtime transport is not configured", async () => {
    await inRollback(async (c) => {
      const deps: RealtimeDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
      };
      await enqueueEvent(deps.db, { type: "settings.updated", target: "admins", resource: {} });
      expect(await publishPending(deps)).toEqual({ published: 0, retried: 1, failed: 0 });
      expect(wireEvent({ type: "x", target: "admins", resource: { a: 1 }, payload: null, event_id: "1", request_id: null, module_key: null, subject_id: null, attempts: 0, notify: null, hook_applied: null })).toEqual({
        type: "x",
        resource: { a: 1 },
      });
    });
  });
});
