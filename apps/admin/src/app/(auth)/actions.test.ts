import { afterEach, describe, expect, it, vi } from "vitest";

const signOutMock = vi.fn();
const signInMock = vi.fn();
const getInfraMock = vi.fn();
const isSetupIncompleteMock = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { signOut: signOutMock, signInWithPassword: signInMock },
  }),
}));

vi.mock("@/lib/api/door", () => ({ getInfra: () => getInfraMock() }));
vi.mock("@027apps/core/instance/api.js", () => ({
  isSetupIncomplete: () => isSetupIncompleteMock(),
}));

import { signInAction, signOutAction } from "./actions";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

afterEach(() => {
  signOutMock.mockReset();
  signInMock.mockReset();
  getInfraMock.mockReset();
  getInfraMock.mockResolvedValue({ settingsDeps: {} });
  isSetupIncompleteMock.mockReset();
  isSetupIncompleteMock.mockResolvedValue(false);
});

describe("signOutAction", () => {
  it("ends only this browser's session", async () => {
    signOutMock.mockResolvedValue({ error: null });

    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
  });
});

describe("signInAction", () => {
  function signedIn(redirect: string | null = null) {
    signInMock.mockResolvedValue({ error: null });
    return form({ email: "ana@example.com", password: "secret", ...(redirect ? { redirect } : {}) });
  }

  it("sends a plain sign-in to the panel", async () => {
    await expect(signInAction(signedIn())).rejects.toThrow("NEXT_REDIRECT:/panel");
  });

  it("honours an app destination so the install journey does not end on the panel", async () => {
    await expect(signInAction(signedIn("/app/owe-no?new=expense"))).rejects.toThrow(
      "NEXT_REDIRECT:/app/owe-no?new=expense",
    );
  });

  it("rejects an off-site destination and keeps the panel", async () => {
    for (const redirect of ["https://evil.example/app", "//evil.example/app", "/\\evil.example"]) {
      await expect(signInAction(signedIn(redirect)), redirect).rejects.toThrow(
        "NEXT_REDIRECT:/panel",
      );
    }
  });

  it("lets the pending setup steps win over any destination", async () => {
    isSetupIncompleteMock.mockResolvedValue(true);

    await expect(signInAction(signedIn("/app"))).rejects.toThrow("NEXT_REDIRECT:/setup");
  });

  it("keeps the destination through a wrong password so the retry lands on the app", async () => {
    signInMock.mockResolvedValue({ error: { message: "invalid" } });

    await expect(
      signInAction(form({ email: "ana@example.com", password: "wrong", redirect: "/app" })),
    ).rejects.toThrow("NEXT_REDIRECT:/login?error=invalid_credentials&redirect=%2Fapp");
  });
});
