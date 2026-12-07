import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const connectionMock = vi.fn(async () => {});
const identityMock = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

vi.mock("next/server", () => ({
  connection: () => connectionMock(),
}));

vi.mock("@/lib/panel-guard", () => ({
  loadPanelIdentity: () => identityMock(),
}));

import { APP_LOGIN_PATH, requireAppSession } from "./session";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "es" as const,
  theme: "system" as const,
};

beforeEach(() => {
  redirectMock.mockClear();
  connectionMock.mockClear();
  identityMock.mockReset();
});

describe("requireAppSession", () => {
  it("waits for the request before reading the session", async () => {
    identityMock.mockResolvedValue({ kind: "user", user: USER });

    await requireAppSession();

    expect(connectionMock).toHaveBeenCalledTimes(1);
    expect(connectionMock.mock.invocationCallOrder[0]).toBeLessThan(
      identityMock.mock.invocationCallOrder[0] ?? Infinity,
    );
  });

  it("sends an anonymous visitor to the existing login", async () => {
    identityMock.mockResolvedValue({ kind: "anonymous" });

    await expect(requireAppSession()).rejects.toThrow(`NEXT_REDIRECT:${APP_LOGIN_PATH}`);
    expect(redirectMock).toHaveBeenCalledWith("/login");
  });

  it("clears a deactivated session through /logout instead of looping", async () => {
    identityMock.mockResolvedValue({ kind: "unusable" });

    await expect(requireAppSession()).rejects.toThrow(
      "NEXT_REDIRECT:/logout?reason=access_revoked",
    );
  });

  it("admits a plain user: the app has no administrative UI to protect", async () => {
    identityMock.mockResolvedValue({ kind: "user", user: USER });

    await expect(requireAppSession()).resolves.toEqual(USER);
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("admits an admin with the same profile shape", async () => {
    const admin = { ...USER, role: "admin" as const };
    identityMock.mockResolvedValue({ kind: "user", user: admin });

    await expect(requireAppSession()).resolves.toEqual(admin);
  });
});
