import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadPanelIdentity: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  getInfra: vi.fn(),
  saveOauthGrant: vi.fn(),
  revokeOauthGrant: vi.fn(),
  getAuthorizationDetails: vi.fn(),
  approveAuthorization: vi.fn(),
  denyAuthorization: vi.fn(),
  mcpModuleInfos: vi.fn(),
  moduleMcpAccessForCaller: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

vi.mock("@/lib/panel-guard", () => ({ loadPanelIdentity: mocks.loadPanelIdentity }));
vi.mock("@/lib/api/door", () => ({ getInfra: mocks.getInfra }));
vi.mock("@027apps/core/mcp/grants.js", () => ({
  saveOauthGrant: mocks.saveOauthGrant,
  revokeOauthGrant: mocks.revokeOauthGrant,
}));
vi.mock("@/lib/mcp/module-info", () => ({ mcpModuleInfos: mocks.mcpModuleInfos }));
vi.mock("@027apps/core/modules/service.js", () => ({
  moduleMcpAccessForCaller: mocks.moduleMcpAccessForCaller,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));

import { consentAction } from "./actions";

const ID = "uebkycmori5udc66lmyam7yfnltzsodm";
const CLIENT = "client-1";

function form(fields: Record<string, string>, scopes: string[] = []): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  for (const scope of scopes) data.append("scope", scope);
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
  mocks.getInfra.mockResolvedValue({ settingsDeps: { db: { query: vi.fn() } } });
  // What the consent screen renders for a plain member: both modules exposed
  // read/write. A scope outside this list was never shown.
  mocks.mcpModuleInfos.mockResolvedValue([
    { key: "todo", slug: "notnow", name: "NotNow", description: "Tasks." },
    { key: "owe-no", slug: "oweno", name: "OweNo", description: "Expenses." },
  ]);
  mocks.moduleMcpAccessForCaller.mockResolvedValue({
    mcp_exposed: "read_write",
    scopes: [],
    mcp_tools_optional_enabled: [],
  });
  mocks.saveOauthGrant.mockResolvedValue(undefined);
  mocks.revokeOauthGrant.mockResolvedValue(true);
  mocks.getAuthorizationDetails.mockResolvedValue({
    data: {
      authorization_id: ID,
      redirect_uri: "https://client.example/callback",
      client: { id: CLIENT, name: "Claude" },
      scope: "openid email",
    },
    error: null,
  });
  mocks.approveAuthorization.mockResolvedValue({
    data: { redirect_url: "https://client.example/callback?code=abc&state=xyz" },
    error: null,
  });
  mocks.denyAuthorization.mockResolvedValue({
    data: { redirect_url: "https://client.example/callback?error=access_denied&state=xyz" },
    error: null,
  });
  mocks.createSupabaseServerClient.mockResolvedValue({
    auth: {
      oauth: {
        getAuthorizationDetails: mocks.getAuthorizationDetails,
        approveAuthorization: mocks.approveAuthorization,
        denyAuthorization: mocks.denyAuthorization,
      },
    },
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("consentAction", () => {
  it("saves the chosen module scopes and then approves with Supabase", async () => {
    await expect(
      consentAction(
        form({ authorization_id: ID, decision: "approve" }, ["todo:read", "owe-no:read_write"]),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:https://client.example/callback?code=abc&state=xyz");

    expect(mocks.saveOauthGrant).toHaveBeenCalledWith(expect.anything(), "user-1", CLIENT, [
      "todo:read",
      "owe-no:read_write",
    ]);
    expect(mocks.approveAuthorization).toHaveBeenCalledWith(ID, { skipBrowserRedirect: true });
    expect(mocks.denyAuthorization).not.toHaveBeenCalled();
  });

  it("collapses duplicate scopes that the screen showed", async () => {
    await expect(
      consentAction(
        form({ authorization_id: ID, decision: "approve" }, ["todo:read", "todo:read"]),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:");

    expect(mocks.saveOauthGrant).toHaveBeenCalledWith(expect.anything(), "user-1", CLIENT, [
      "todo:read",
    ]);
  });

  it("refuses a scope the screen never showed, without writing the grant", async () => {
    await expect(
      consentAction(
        form({ authorization_id: ID, decision: "approve" }, [
          "todo:read",
          "admin:write",
          "../../etc/passwd",
        ]),
      ),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/oauth/consent?authorization_id=${ID}&error=invalid_scope`,
    );

    expect(mocks.saveOauthGrant).not.toHaveBeenCalled();
    expect(mocks.approveAuthorization).not.toHaveBeenCalled();
  });

  it("refuses read_write for a module the instance exposes read-only", async () => {
    mocks.moduleMcpAccessForCaller.mockImplementation(async (_deps, _caller, key) => ({
      mcp_exposed: key === "todo" ? "read" : "read_write",
      scopes: [],
      mcp_tools_optional_enabled: [],
    }));

    await expect(
      consentAction(
        form({ authorization_id: ID, decision: "approve" }, ["todo:read", "todo:read_write"]),
      ),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/oauth/consent?authorization_id=${ID}&error=invalid_scope`,
    );

    expect(mocks.saveOauthGrant).not.toHaveBeenCalled();
    expect(mocks.approveAuthorization).not.toHaveBeenCalled();
  });

  it("saves a grant with no module access when nothing is ticked", async () => {
    await expect(
      consentAction(form({ authorization_id: ID, decision: "approve" })),
    ).rejects.toThrow("NEXT_REDIRECT:");

    expect(mocks.saveOauthGrant).toHaveBeenCalledWith(expect.anything(), "user-1", CLIENT, []);
  });

  it("denies without writing a grant", async () => {
    await expect(consentAction(form({ authorization_id: ID, decision: "deny" }))).rejects.toThrow(
      "NEXT_REDIRECT:https://client.example/callback?error=access_denied&state=xyz",
    );

    expect(mocks.denyAuthorization).toHaveBeenCalledWith(ID, { skipBrowserRedirect: true });
    expect(mocks.saveOauthGrant).not.toHaveBeenCalled();
    // Nothing to validate against when the answer is no.
    expect(mocks.moduleMcpAccessForCaller).not.toHaveBeenCalled();
  });

  it("rolls the grant back when Supabase refuses to approve", async () => {
    mocks.approveAuthorization.mockResolvedValue({ data: null, error: { message: "nope" } });

    await expect(
      consentAction(form({ authorization_id: ID, decision: "approve" }, ["todo:read"])),
    ).rejects.toThrow(`NEXT_REDIRECT:/oauth/consent?authorization_id=${ID}&error=consent_failed`);

    expect(mocks.revokeOauthGrant).toHaveBeenCalledWith(expect.anything(), "user-1", CLIENT);
  });

  it("never approves when the grant cannot be saved", async () => {
    mocks.saveOauthGrant.mockRejectedValue(new Error("db down"));

    await expect(
      consentAction(form({ authorization_id: ID, decision: "approve" }, ["todo:read"])),
    ).rejects.toThrow(`NEXT_REDIRECT:/oauth/consent?authorization_id=${ID}&error=consent_failed`);

    expect(mocks.approveAuthorization).not.toHaveBeenCalled();
  });

  it("follows an already-approved request without writing a second grant", async () => {
    mocks.getAuthorizationDetails.mockResolvedValue({
      data: { redirect_url: "https://client.example/callback?code=abc" },
      error: null,
    });

    await expect(
      consentAction(form({ authorization_id: ID, decision: "approve" }, ["todo:read"])),
    ).rejects.toThrow("NEXT_REDIRECT:https://client.example/callback?code=abc");

    expect(mocks.saveOauthGrant).not.toHaveBeenCalled();
    expect(mocks.approveAuthorization).not.toHaveBeenCalled();
  });

  it("sends an anonymous visitor to login and back to the same request", async () => {
    mocks.loadPanelIdentity.mockResolvedValue({ kind: "anonymous" });

    await expect(consentAction(form({ authorization_id: ID, decision: "approve" }))).rejects.toThrow(
      `NEXT_REDIRECT:/login?redirect=${encodeURIComponent(`/oauth/consent?authorization_id=${ID}`)}`,
    );
    expect(mocks.getAuthorizationDetails).not.toHaveBeenCalled();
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
    expect(mocks.getAuthorizationDetails).not.toHaveBeenCalled();
  });

  it("refuses a malformed authorization id", async () => {
    await expect(consentAction(form({ authorization_id: "../x", decision: "approve" }))).rejects.toThrow(
      "NEXT_REDIRECT:/panel&error=invalid_request",
    );
  });

  it("never follows a redirect that is not http(s)", async () => {
    mocks.approveAuthorization.mockResolvedValue({
      data: { redirect_url: "javascript:alert(1)" },
      error: null,
    });

    await expect(
      consentAction(form({ authorization_id: ID, decision: "approve" }, ["todo:read"])),
    ).rejects.toThrow(`NEXT_REDIRECT:/oauth/consent?authorization_id=${ID}&error=consent_failed`);
  });
});
