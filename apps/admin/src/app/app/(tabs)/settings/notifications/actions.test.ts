import { createECDH } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  subscribeWebPushDevice: vi.fn(),
  unsubscribeWebPushDevice: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/settings", () => ({
  subscribeWebPushDevice: mocks.subscribeWebPushDevice,
  unsubscribeWebPushDevice: mocks.unsubscribeWebPushDevice,
}));

import { subscribeWebPushAction, unsubscribeWebPushAction } from "./actions";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

const USER_AGENT = createECDH("prime256v1");
USER_AGENT.generateKeys();

const SUBSCRIPTION = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  expirationTime: null,
  keys: {
    p256dh: USER_AGENT.getPublicKey().toString("base64url"),
    auth: Buffer.alloc(16, 2).toString("base64url"),
  },
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.subscribeWebPushDevice.mockResolvedValue({ id: "d-1" });
  mocks.unsubscribeWebPushDevice.mockResolvedValue(undefined);
});

describe("subscribeWebPushAction", () => {
  it("registers the browser subscription for the signed-in member and refreshes", async () => {
    const result = await subscribeWebPushAction(SUBSCRIPTION);

    expect(result).toEqual({ ok: true });
    expect(mocks.subscribeWebPushDevice).toHaveBeenCalledWith(USER, {
      endpoint: SUBSCRIPTION.endpoint,
      keys: SUBSCRIPTION.keys,
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a malformed subscription, a rate-limited write or a failed use case", async () => {
    expect(await subscribeWebPushAction({ endpoint: "http://insecure.test/x" })).toEqual({ ok: false });
    expect(mocks.subscribeWebPushDevice).not.toHaveBeenCalled();

    mocks.appWriteBlock.mockResolvedValue("maintenance");
    expect(await subscribeWebPushAction(SUBSCRIPTION)).toEqual({ ok: false });
    expect(mocks.subscribeWebPushDevice).not.toHaveBeenCalled();

    mocks.appWriteBlock.mockResolvedValue(null);
    mocks.subscribeWebPushDevice.mockRejectedValue(new Error("db down"));
    expect(await subscribeWebPushAction(SUBSCRIPTION)).toEqual({ ok: false });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("unsubscribeWebPushAction", () => {
  it("removes the device for that endpoint and refreshes", async () => {
    const result = await unsubscribeWebPushAction(SUBSCRIPTION.endpoint);

    expect(result).toEqual({ ok: true });
    expect(mocks.unsubscribeWebPushDevice).toHaveBeenCalledWith(USER, SUBSCRIPTION.endpoint);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("rejects a non-https endpoint and does not touch the use case", async () => {
    expect(await unsubscribeWebPushAction("http://push.example.test/x")).toEqual({ ok: false });
    expect(await unsubscribeWebPushAction("not a url")).toEqual({ ok: false });
    expect(mocks.unsubscribeWebPushDevice).not.toHaveBeenCalled();
  });

  it("reports a failure without refreshing", async () => {
    mocks.unsubscribeWebPushDevice.mockRejectedValue(new Error("db down"));
    expect(await unsubscribeWebPushAction(SUBSCRIPTION.endpoint)).toEqual({ ok: false });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
