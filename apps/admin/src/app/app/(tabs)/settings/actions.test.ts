import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  redirect: vi.fn(),
  cookies: vi.fn(),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  currentSessionId: vi.fn(),
  saveProfileAppearance: vi.fn(),
  removeNotificationDevice: vi.fn(),
  endOtherSessions: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  getInfra: vi.fn(),
  revokeOauthGrant: vi.fn(),
  revokeGrant: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/sessions", () => ({ currentSessionId: mocks.currentSessionId }));
vi.mock("@/lib/app/settings", () => ({
  saveProfileAppearance: mocks.saveProfileAppearance,
  removeNotificationDevice: mocks.removeNotificationDevice,
  endOtherSessions: mocks.endOtherSessions,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("@/lib/api/door", () => ({ getInfra: mocks.getInfra }));
vi.mock("@027apps/core/mcp/grants.js", () => ({
  revokeOauthGrant: mocks.revokeOauthGrant,
}));

import {
  removeDeviceAction,
  revokeConnectionAction,
  revokeOtherSessionsAction,
  saveAppearanceAction,
  signOutAction,
} from "./actions";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "es" as const,
  theme: "system" as const,
};
const DEVICE = "22222222-2222-4222-8222-222222222222";

const cookieStore = {
  set: vi.fn(),
  delete: vi.fn(),
  getAll: vi.fn(),
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  cookieStore.set.mockReset();
  cookieStore.delete.mockReset();
  cookieStore.getAll.mockReset();
  cookieStore.getAll.mockReturnValue([]);
  mocks.cookies.mockResolvedValue(cookieStore);
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.getInfra.mockResolvedValue({ settingsDeps: { db: { query: vi.fn() } } });
  mocks.revokeOauthGrant.mockResolvedValue(true);
  mocks.revokeGrant.mockResolvedValue({ error: null });
  mocks.createSupabaseServerClient.mockResolvedValue({
    auth: { oauth: { revokeGrant: mocks.revokeGrant } },
  });
});

describe("saveAppearanceAction", () => {
  it("persists the pair and aligns both preference cookies", async () => {
    const result = await saveAppearanceAction("dark", "gl");

    expect(result).toEqual({ ok: true });
    expect(mocks.saveProfileAppearance).toHaveBeenCalledWith(USER, {
      theme: "dark",
      locale: "gl",
    });
    expect(cookieStore.set).toHaveBeenCalledWith(
      "027_theme",
      "dark",
      expect.objectContaining({ path: "/", sameSite: "lax" }),
    );
    expect(cookieStore.set).toHaveBeenCalledWith(
      "027_locale",
      "gl",
      expect.objectContaining({ path: "/", sameSite: "lax" }),
    );
    // The re-render travels in the action's response: no browser reload.
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a language or theme the product does not ship", async () => {
    expect(await saveAppearanceAction("dark", "xx")).toEqual({ ok: false });
    expect(await saveAppearanceAction("sepia", "es")).toEqual({ ok: false });

    expect(mocks.saveProfileAppearance).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("does not claim success when the profile write fails", async () => {
    mocks.saveProfileAppearance.mockRejectedValue(new Error("db down"));

    expect(await saveAppearanceAction("light", "es")).toEqual({ ok: false });
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("signOutAction", () => {
  it("ends the session and expires every Supabase cookie", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue({
      auth: { signOut: vi.fn().mockResolvedValue({ error: null }) },
    });
    cookieStore.getAll.mockReturnValue([
      { name: "sb-abc-auth-token", value: "x" },
      { name: "027_theme", value: "dark" },
    ]);

    await signOutAction();

    expect(cookieStore.delete).toHaveBeenCalledWith("sb-abc-auth-token");
    expect(cookieStore.delete).not.toHaveBeenCalledWith("027_theme");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });

  it("still clears the cookies when the server sign-out fails", async () => {
    mocks.createSupabaseServerClient.mockRejectedValue(new Error("network"));
    cookieStore.getAll.mockReturnValue([{ name: "sb-project-token", value: "x" }]);

    await signOutAction();

    expect(cookieStore.delete).toHaveBeenCalledWith("sb-project-token");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });
});

describe("removeDeviceAction", () => {
  it("unregisters the device from notifications and refreshes the list", async () => {
    expect(await removeDeviceAction(DEVICE)).toEqual({ ok: true });

    expect(mocks.removeNotificationDevice).toHaveBeenCalledWith(USER, DEVICE);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a malformed id before touching the use case", async () => {
    expect(await removeDeviceAction("not-a-uuid")).toEqual({ ok: false });
    expect(mocks.removeNotificationDevice).not.toHaveBeenCalled();
  });

  it("reports a failure without refreshing", async () => {
    mocks.removeNotificationDevice.mockRejectedValue(new Error("not found"));

    expect(await removeDeviceAction(DEVICE)).toEqual({ ok: false });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("revokeOtherSessionsAction", () => {
  it("keeps the current session and ends the rest", async () => {
    mocks.currentSessionId.mockResolvedValue("session-keep");

    expect(await revokeOtherSessionsAction()).toEqual({ ok: true });

    expect(mocks.endOtherSessions).toHaveBeenCalledWith(USER, "session-keep");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the cookie token has no session id", async () => {
    mocks.currentSessionId.mockResolvedValue(null);

    expect(await revokeOtherSessionsAction()).toEqual({ ok: false });
    expect(mocks.endOtherSessions).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("revokeConnectionAction", () => {
  const CLIENT = "80d3f593-152e-4df3-b354-d69e63e24d18";

  it("revokes the instance grant and the authorization server's grant", async () => {
    expect(await revokeConnectionAction(CLIENT)).toEqual({ ok: true });

    expect(mocks.revokeOauthGrant).toHaveBeenCalledWith(expect.anything(), USER.id, CLIENT);
    expect(mocks.revokeGrant).toHaveBeenCalledWith({ clientId: CLIENT });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("still succeeds when Supabase cannot revoke: the instance gate already closed", async () => {
    mocks.revokeGrant.mockRejectedValue(new Error("oauth server disabled"));

    expect(await revokeConnectionAction(CLIENT)).toEqual({ ok: true });
    expect(mocks.revokeOauthGrant).toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a malformed client id without touching the database", async () => {
    expect(await revokeConnectionAction("../etc/passwd")).toEqual({ ok: false });
    expect(mocks.revokeOauthGrant).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("does not claim success when the grant cannot be written", async () => {
    mocks.revokeOauthGrant.mockRejectedValue(new Error("db down"));

    expect(await revokeConnectionAction(CLIENT)).toEqual({ ok: false });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("respects the maintenance write block", async () => {
    mocks.appWriteBlock.mockResolvedValue("maintenance");

    expect(await revokeConnectionAction(CLIENT)).toEqual({ ok: false });
    expect(mocks.revokeOauthGrant).not.toHaveBeenCalled();
  });
});
