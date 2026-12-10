import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET } from "./route";

/**
 * RFC 9728 protected resource metadata: the document an MCP client fetches
 * before it authorizes. Every MCP endpoint has its own URL, all built from one
 * shape, and an endpoint OAuth never reaches has no document at all.
 */

async function metadata(path: string[] = []): Promise<Response> {
  return GET(new Request("https://family.example.com/.well-known/oauth-protected-resource", { method: "GET" }), {
    params: Promise.resolve(path.length > 0 ? { path } : {}),
  });
}

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.MCP_OAUTH_ISSUER;
  delete process.env.MCP_PUBLIC_URL;
  process.env.MCP_OAUTH_ISSUER = "https://project.supabase.co/auth/v1";
});

afterEach(() => {
  delete process.env.MCP_OAUTH_ISSUER;
  delete process.env.MCP_PUBLIC_URL;
});

describe("protected resource metadata", () => {
  it("describes the platform endpoint at the root well-known URL", async () => {
    const response = await metadata();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      resource: "https://family.example.com/mcp",
      authorization_servers: ["https://project.supabase.co/auth/v1"],
      scopes_supported: ["openid", "email", "profile", "offline_access"],
      bearer_methods_supported: ["header"],
    });
    expect(response.headers.get("cache-control")).toContain("max-age=300");
  });

  it("advertises only the scopes the authorization server accepts", async () => {
    const body = (await (await metadata()).json()) as { scopes_supported: string[] };

    // Supabase Auth refuses anything outside the OIDC set at /oauth/authorize
    // (`unsupported scope: todo:read`), so announcing a module scope here sends
    // every client into a broken authorization. Module permissions are the
    // consent screen's grant, never a scope of this document.
    const oidc = ["openid", "email", "profile", "phone", "offline_access"];
    expect(body.scopes_supported).toEqual(["openid", "email", "profile", "offline_access"]);
    for (const scope of body.scopes_supported) {
      expect(oidc).toContain(scope);
      expect(scope).not.toContain(":");
    }
  });

  it("names /mcp explicitly when the client uses the path-inserted URL", async () => {
    expect(await (await metadata(["mcp"])).json()).toMatchObject({
      resource: "https://family.example.com/mcp",
    });
  });

  it("describes one module endpoint by its public slug", async () => {
    const notnow = (await (await metadata(["mcp", "notnow"])).json()) as { resource: string };
    const oweno = (await (await metadata(["mcp", "oweno"])).json()) as { resource: string };

    expect(notnow.resource).toBe("https://family.example.com/mcp/notnow");
    expect(oweno.resource).toBe("https://family.example.com/mcp/oweno");
  });

  it("answers 404 for a module OAuth never reaches and for a slug that does not exist", async () => {
    expect((await metadata(["mcp", "admin"])).status).toBe(404);
    expect((await metadata(["mcp", "nope"])).status).toBe(404);
    expect((await metadata(["other"])).status).toBe(404);
  });

  it("derives the authorization server from the Supabase URL when none is configured", async () => {
    delete process.env.MCP_OAUTH_ISSUER;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://family.supabase.co/";

    expect(await (await metadata()).json()).toMatchObject({
      authorization_servers: ["https://family.supabase.co/auth/v1"],
    });
  });

  it("answers 404 when the instance has no authorization server", async () => {
    delete process.env.MCP_OAUTH_ISSUER;

    expect((await metadata()).status).toBe(404);
  });

  it("uses the configured public URL as the resource base behind a proxy", async () => {
    process.env.MCP_PUBLIC_URL = "https://mcp.family.example.com/";

    expect(await (await metadata(["mcp", "notnow"])).json()).toMatchObject({
      resource: "https://mcp.family.example.com/mcp/notnow",
    });
  });
});
