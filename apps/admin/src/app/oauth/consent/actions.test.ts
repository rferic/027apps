import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadPanelIdentity: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  approveAuthorization: vi.fn(),
  denyAuthorization: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

vi.mock("@/lib/panel-guard", () => ({ loadPanelIdentity: mocks.loadPanelIdentity }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));

import { consentAction } from "./actions";

const ID = "uebkycmori5udc66lmyam7yfnltzsodm";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function signedIn(): void {
  mocks.loadPanelIdentity.mockResolvedValue({
    kind: "user",
    user: { id: "user-1", email: "member@test.local", role: "user" },
  });
}

beforeEach(() => {
  signedIn();
  mocks.approveAuthorization.mockResolvedValue({
    data: { redirect_url: "https://client.example/callback?code=abc&state=xyz" },
    error: null,
  });
  mocks.denyAuthorization.mockResolvedValue({
    data: { redirect_url: "https://client.example/callback?error=access_denied&state=xyz" },
    error: null,
  });
  mocks.createSupabaseServerClient.mockResolvedValue({
    auth: { oauth: { approveAuthorization: mocks.approveAuthorization, denyAuthorization: mocks.denyAuthorization } },
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("consentAction", () => {
  it("approves for the signed-in user and follows Supabase's redirect URL", async () => {
    await expect(consentAction(form({ authorization_id: ID, decision: "approve" }))).rejects.toThrow(
      "NEXT_REDIRECT:https://client.example/callback?code=abc&state=xyz",
    );
    expect(mocks.approveAuthorization).toHaveBeenCalledWith(ID, { skipBrowserRedirect: true });
    expect(mocks.denyAuthorization).not.toHaveBeenCalled();
  });

  it("denies with the same endpoint and follows the error redirect", async () => {
    await expect(consentAction(form({ authorization_id: ID, decision: "deny" }))).rejects.toThrow(
      "NEXT_REDIRECT:https://client.example/callback?error=access_denied&state=xyz",
    );
    expect(mocks.denyAuthorization).toHaveBeenCalledWith(ID, { skipBrowserRedirect: true });
  });

  it("sends an anonymous visitor to login and back to the same request", async () => {
    mocks.loadPanelIdentity.mockResolvedValue({ kind: "anonymous" });

    await expect(consentAction(form({ authorization_id: ID, decision: "approve" }))).rejects.toThrow(
      `NEXT_REDIRECT:/login?redirect=${encodeURIComponent(`/oauth/consent?authorization_id=${ID}`)}`,
    );
    expect(mocks.approveAuthorization).not.toHaveBeenCalled();
  });

  it("clears an unusable session instead of looping on login", async () => {
    mocks.loadPanelIdentity.mockResolvedValue({ kind: "unusable" });

    await expect(consentAction(form({ authorization_id: ID, decision: "approve" }))).rejects.toThrow(
      "NEXT_REDIRECT:/logout?reason=access_revoked",
    );
  });

  it("refuses an unknown decision without calling Supabase", async () => {
    await expect(
      consentAction(form({ authorization_id: ID, decision: "maybe" })),
    ).rejects.toThrow(`NEXT_REDIRECT:/oauth/consent?authorization_id=${ID}&error=invalid_request`);
    expect(mocks.approveAuthorization).not.toHaveBeenCalled();
    expect(mocks.denyAuthorization).not.toHaveBeenCalled();
  });

  it("refuses a malformed authorization id", async () => {
    await expect(consentAction(form({ authorization_id: "../x", decision: "approve" }))).rejects.toThrow(
      "NEXT_REDIRECT:/panel&error=invalid_request",
    );
  });

  it("shows the failure when Supabase answers without a safe redirect", async () => {
    mocks.approveAuthorization.mockResolvedValue({ data: null, error: { message: "nope" } });

    await expect(consentAction(form({ authorization_id: ID, decision: "approve" }))).rejects.toThrow(
      `NEXT_REDIRECT:/oauth/consent?authorization_id=${ID}&error=consent_failed`,
    );
  });

  it("never follows a redirect that is not http(s)", async () => {
    mocks.approveAuthorization.mockResolvedValue({
      data: { redirect_url: "javascript:alert(1)" },
      error: null,
    });

    await expect(consentAction(form({ authorization_id: ID, decision: "approve" }))).rejects.toThrow(
      `NEXT_REDIRECT:/oauth/consent?authorization_id=${ID}&error=consent_failed`,
    );
  });
});
