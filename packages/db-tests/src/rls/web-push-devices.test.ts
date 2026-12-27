import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ClientBase } from "pg";
import { count, createTestUser, query, withClient } from "../pg.js";

/**
 * `public.devices` accepts `web` as a device platform for Web Push
 * subscriptions (sprint 22, task 12). Migration 0056 widens the platform
 * constraint and its `down` restores the mobile-only one, dropping web rows so
 * the rollback cannot fail on existing subscriptions. These tests pin both
 * directions in a rolled-back transaction, independent of the database's
 * current migration state.
 */

const migrations = new URL("../../../../supabase/migrations/", import.meta.url);
const UP = readFileSync(
  fileURLToPath(new URL("0056_web_push_devices.sql", migrations)),
  "utf8",
);
const DOWN = readFileSync(
  fileURLToPath(new URL("down/0056_web_push_devices.sql", migrations)),
  "utf8",
);

const SUBSCRIPTION = JSON.stringify({
  endpoint: "https://fcm.googleapis.com/fcm/send/device-token",
  keys: { p256dh: "p256dh-key", auth: "auth-key" },
});

async function platformCheck(c: ClientBase): Promise<string> {
  const result = await query(
    c,
    `select pg_get_constraintdef(oid) as definition
       from pg_constraint
      where conrelid = 'public.devices'::regclass
        and conname = 'devices_platform_check'`,
  );
  return String(result.rows[0]?.definition ?? "");
}

async function denies(c: ClientBase, run: () => Promise<unknown>, pattern: RegExp): Promise<void> {
  await c.query("SAVEPOINT denied");
  await expect(run()).rejects.toThrow(pattern);
  await c.query("ROLLBACK TO SAVEPOINT denied");
  await c.query("RELEASE SAVEPOINT denied");
}

function insertDevice(c: ClientBase, userId: string, platform: string, token: string) {
  return query(
    c,
    "insert into public.devices (user_id, platform, push_token) values ($1, $2, $3)",
    [userId, platform, token],
  );
}

describe("web push devices migration: platform check", () => {
  it("widens the platform check with web, reverts it and drops web rows on down", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const owner = await createTestUser(c, {
          email: `web-push-device-${Date.now()}@test.local`,
          role: "user",
        });

        await c.query(UP);
        const widened = await platformCheck(c);
        expect(widened).toContain("'android'");
        expect(widened).toContain("'ios'");
        expect(widened).toContain("'web'");

        await insertDevice(c, owner.id, "android", "fcm-web-push-android");
        await insertDevice(c, owner.id, "web", SUBSCRIPTION);
        await expect(
          count(c, "select count(*) from public.devices where platform = 'web'"),
        ).resolves.toBe(1);

        await c.query(DOWN);
        const reverted = await platformCheck(c);
        expect(reverted).toContain("'android'");
        expect(reverted).toContain("'ios'");
        expect(reverted).not.toContain("'web'");
        await expect(
          count(c, "select count(*) from public.devices where platform = 'web'"),
        ).resolves.toBe(0);
        await expect(
          count(c, "select count(*) from public.devices where platform = 'android'"),
        ).resolves.toBe(1);
        await denies(
          c,
          () => insertDevice(c, owner.id, "web", SUBSCRIPTION),
          /devices_platform_check/,
        );

        await c.query(UP);
        expect(await platformCheck(c)).toContain("'web'");
        await insertDevice(c, owner.id, "web", SUBSCRIPTION);
        await expect(
          count(c, "select count(*) from public.devices where platform = 'web'"),
        ).resolves.toBe(1);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});
