import { describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { mcpCaller } from "../mcp/auth";
import { createOauthTokenVerifier } from "../mcp/oauth";
import { resolveCaller, type ApiKeyTokenPort, type ProfilesPort } from "./caller";

/**
 * The boundary between the three credentials, pinned as a regression:
 *
 * - a Supabase **session** token is a REST browser session, never an OAuth
 *   caller, and `/mcp` refuses it;
 * - a **delegated** key is always a plain user, even when its owner is an
 *   administrator (the stored role cap cannot widen it).
 *
 * Both hold today because `resolveCaller` classifies by token shape and the
 * MCP middleware requires `client_id`. A change to either must break this test.
 */

const ISSUER = "https://project.supabase.co/auth/v1";
const AUDIENCE = "authenticated";
const SECRET = "fixture-jwt-secret-with-enough-entropy";

/** A session JWT as Supabase signs it: identity, issuer, audience, no client_id. */
async function sessionToken(): Promise<string> {
  return new SignJWT({ scope: "todo:read" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setExpirationTime("5m")
    .setSubject("user-1")
    .sign(new TextEncoder().encode(SECRET));
}

function mcpRequest(token: string): Request {
  return new Request("https://family.example.com/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "rest-isolation", version: "1" },
      },
    }),
  });
}

const profiles: ProfilesPort = {
  getRole: vi.fn(async () => "user" as const),
  isActive: vi.fn(async () => true),
};

const unusedSupabase = {
  getUser: vi.fn(async () => ({ data: { user: null }, error: { message: "unused" } })),
};

describe("REST isolation — a session token is not an OAuth caller", () => {
  it("resolves as a session caller, never as kind oauth", async () => {
    const token = await sessionToken();
    const caller = await resolveCaller(
      new Request("http://local/api/v1/me", { headers: { authorization: `Bearer ${token}` } }),
      {
        supabase: {
          getUser: vi.fn(async () => ({
            data: { user: { id: "user-1", email: "member@test.local" } },
            error: null,
          })),
        },
        profiles,
      },
    );

    expect(caller).toEqual({ kind: "session", userId: "user-1", role: "user" });
    expect(caller.kind).not.toBe("oauth");
  });

  it("is refused by the OAuth verifier: it carries no client_id", async () => {
    const verifier = createOauthTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, secret: SECRET });

    expect(await verifier.verify(await sessionToken())).toEqual({ ok: false, reason: "invalid" });
  });

  it("is refused at /mcp without ever reaching the API-key/session resolver", async () => {
    const verifier = createOauthTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, secret: SECRET });
    const auth = vi.fn(async () => {
      throw new Error("the session resolver must not run for an MCP credential");
    });

    const resolved = await mcpCaller(mcpRequest(await sessionToken()), auth, "req-1", { oauth: verifier });

    expect(resolved.ok).toBe(false);
    if (!resolved.ok) expect(resolved.response.status).toBe(401);
    expect(auth).not.toHaveBeenCalled();
  });

  it("is refused even when MCP is not wired for OAuth: authenticated is not admitted", async () => {
    const resolved = await mcpCaller(
      mcpRequest("session-token"),
      async () => ({ kind: "session", userId: "user-1", role: "user" }),
      "req-2",
    );

    expect(resolved.ok).toBe(false);
    if (!resolved.ok) {
      expect(resolved.response.status).toBe(403);
      expect(await resolved.response.json()).toMatchObject({
        error: { message: "MCP requires an API key or an OAuth token" },
      });
    }
  });
});

describe("REST isolation — a deactivated OAuth profile is refused uniformly", () => {
  it("answers 401 with a cryptographically valid token when the profile is deactivated", async () => {
    const token = await new SignJWT({ client_id: "client-1" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setExpirationTime("5m")
      .setSubject("user-1")
      .sign(new TextEncoder().encode(SECRET));
    const verifier = createOauthTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, secret: SECRET });
    const auth = vi.fn(async () => {
      throw new Error("the session resolver must not run for an MCP credential");
    });

    const resolved = await mcpCaller(mcpRequest(token), auth, "req-oauth-deactivated", {
      oauth: verifier,
      profiles: { isActive: async () => false },
    });

    expect(resolved.ok).toBe(false);
    if (!resolved.ok) expect(resolved.response.status).toBe(401);
    expect(auth).not.toHaveBeenCalled();
  });

  it("still admits an active OAuth profile", async () => {
    const token = await new SignJWT({ client_id: "client-1" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setExpirationTime("5m")
      .setSubject("user-1")
      .sign(new TextEncoder().encode(SECRET));
    const verifier = createOauthTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, secret: SECRET });
    const auth = vi.fn(async () => ({ kind: "anon" as const }));

    const resolved = await mcpCaller(mcpRequest(token), auth, "req-oauth-active", {
      oauth: verifier,
      profiles: { isActive: async () => true },
    });

    expect(resolved.ok).toBe(true);
    if (resolved.ok) expect(resolved.caller).toMatchObject({ kind: "oauth", userId: "user-1" });
    expect(auth).not.toHaveBeenCalled();
  });
});

describe("REST isolation — a delegated key cannot widen into administration", () => {
  it("stays roleCap user when its owner is an admin and the stored cap says admin", async () => {
    const port: ApiKeyTokenPort = {
      resolve: vi.fn(async () => ({
        id: "k1",
        kind: "delegated" as const,
        scopes: ["profile:read"],
        // A tampered or legacy row: the resolver must ignore it for delegated keys.
        roleCap: "admin" as const,
        userId: "owner-1",
      })),
    };

    const caller = await resolveCaller(
      new Request("http://local/api/v1/me", { headers: { authorization: "Bearer 027_usr_abc" } }),
      {
        supabase: unusedSupabase,
        profiles: {
          getRole: vi.fn(async () => "admin" as const),
          isActive: vi.fn(async () => true),
        },
        apiKeys: port,
      },
    );

    expect(caller).toEqual({
      kind: "delegated",
      keyId: "k1",
      scopes: ["profile:read"],
      roleCap: "user",
      userId: "owner-1",
    });
  });
});
