import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVapidKeys } from "@027apps/core/push/web-push.js";
import { diagnosePush, outboxDepsFromSettings } from "@/lib/realtime";

// Every test starts with web push unconfigured; the web cases set the env.
beforeEach(() => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "");
  vi.stubEnv("VAPID_PRIVATE_KEY", "");
  vi.stubEnv("VAPID_SUBJECT", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const SERVICE_ACCOUNT = JSON.stringify({
  project_id: "demo-project",
  client_email: "push@demo-project.iam.gserviceaccount.com",
  private_key: "-----BEGIN PRIVATE KEY-----\nnot-a-real-key\n-----END PRIVATE KEY-----\n",
});

function dbWith(rows: Array<Record<string, unknown>>) {
  return {
    async query() {
      return { rows };
    },
  };
}

describe("outboxDepsFromSettings", () => {
  // Regression: the write hook published realtime without push, so a movement
  // reached the app's open screen but never the notification shade.
  it("carries the push port when the service account is configured", async () => {
    const deps = await outboxDepsFromSettings({
      db: dbWith([{ value_encrypted: "v1:iv:tag:cipher" }]),
      encryption: { async decrypt() { return SERVICE_ACCOUNT; } },
      url: "https://example.test",
      serviceKey: "service-key",
    });

    expect(deps.realtime).toBeDefined();
    expect(typeof deps.push?.send).toBe("function");
  });

  it("stays realtime-only when no service account is stored", async () => {
    const deps = await outboxDepsFromSettings({
      db: dbWith([]),
      encryption: { async decrypt() { return SERVICE_ACCOUNT; } },
      url: "https://example.test",
      serviceKey: "service-key",
    });

    expect(deps.realtime).toBeDefined();
    expect(deps.push).toBeUndefined();
  });

  it("stays realtime-only when the master key is unusable", async () => {
    const deps = await outboxDepsFromSettings({
      db: dbWith([{ value_encrypted: "v1:iv:tag:cipher" }]),
      encryption: null,
      url: "https://example.test",
      serviceKey: "service-key",
    });

    expect(deps.push).toBeUndefined();
  });
});

describe("diagnosePush", () => {
  const encrypted = [{ value_encrypted: "v1:iv:tag:cipher", provider: "fcm" }];

  it("says ok when the account decrypts into something usable", async () => {
    expect(
      await diagnosePush(dbWith(encrypted), {
        async decrypt() {
          return SERVICE_ACCOUNT;
        },
      }),
    ).toBe("ok");
  });

  it("says not_configured when there is no account or the provider is not fcm", async () => {
    expect(await diagnosePush(dbWith([]), null)).toBe("not_configured");
    expect(
      await diagnosePush(dbWith([{ value_encrypted: "x", provider: "none" }]), {
        async decrypt() {
          return SERVICE_ACCOUNT;
        },
      }),
    ).toBe("not_configured");
  });

  it("says unreadable when the master key cannot open it", async () => {
    expect(await diagnosePush(dbWith(encrypted), null)).toBe("unreadable");
    expect(
      await diagnosePush(dbWith(encrypted), {
        async decrypt() {
          return null;
        },
      }),
    ).toBe("unreadable");
  });

  it("says invalid when the decrypted value is not a service account", async () => {
    expect(
      await diagnosePush(dbWith(encrypted), {
        async decrypt() {
          return JSON.stringify({ hello: "world" });
        },
      }),
    ).toBe("invalid");
  });
});


describe("web push from the environment", () => {
  function withVapid() {
    const keys = generateVapidKeys();
    vi.stubEnv("VAPID_PUBLIC_KEY", keys.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@example.test");
    return keys;
  }

  it("builds a web-only sender when there is no FCM account", async () => {
    withVapid();
    const deps = await outboxDepsFromSettings({
      db: dbWith([]),
      encryption: null,
      url: "https://example.test",
      serviceKey: "service-key",
    });

    expect(deps.push).toBeDefined();
    expect(typeof deps.push?.sendWeb).toBe("function");
    await expect(deps.push!.send(["fcm-token"], { key: "push.x" })).resolves.toEqual([]);
  });

  it("carries both senders when FCM and VAPID are configured", async () => {
    withVapid();
    const deps = await outboxDepsFromSettings({
      db: dbWith([{ value_encrypted: "v1:iv:tag:cipher" }]),
      encryption: { async decrypt() { return SERVICE_ACCOUNT; } },
      url: "https://example.test",
      serviceKey: "service-key",
    });

    expect(typeof deps.push?.send).toBe("function");
    expect(typeof deps.push?.sendWeb).toBe("function");
  });

  it("reports push ok when only VAPID is configured", async () => {
    expect(await diagnosePush(dbWith([]), null)).toBe("not_configured");
    withVapid();
    expect(await diagnosePush(dbWith([]), null)).toBe("ok");
  });

  it("ignores a half-configured VAPID pair", async () => {
    const keys = generateVapidKeys();
    vi.stubEnv("VAPID_PUBLIC_KEY", keys.publicKey);
    const deps = await outboxDepsFromSettings({
      db: dbWith([]),
      encryption: null,
      url: "https://example.test",
      serviceKey: "service-key",
    });

    expect(deps.push).toBeUndefined();
    expect(await diagnosePush(dbWith([]), null)).toBe("not_configured");
  });
});
