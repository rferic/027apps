import { describe, expect, it } from "vitest";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import {
  createOauthTokenVerifier,
  oauthCallerFromClaims,
  protectedResourceMetadata,
  type OauthVerifierConfig,
} from "./oauth";

/**
 * The Resource Server contract, with tokens minted by the same library that
 * verifies them: the point is the claims and the key, never a hand-written JWT.
 *
 * Supabase signs with asymmetric keys by default and still supports its legacy
 * HS256 secret, so both paths are exercised. The JWKS path is served by an
 * injected fetch: no test reaches the network.
 */

const ISSUER = "https://project.supabase.co/auth/v1";
const AUDIENCE = "authenticated";
const SECRET = "test-jwt-secret-at-least-32-characters";

interface ClaimSet {
  sub?: string | null;
  clientId?: string | null;
  scope?: string | null;
  issuer?: string;
  audience?: string;
  expiresIn?: string;
  [claim: string]: unknown;
}

async function hs256(claims: ClaimSet = {}, secret = SECRET): Promise<string> {
  let token = new SignJWT({
    ...(claims.clientId === null ? {} : { client_id: claims.clientId ?? "client-1" }),
    ...(claims.scope === null ? {} : { scope: claims.scope ?? "todo:read" }),
    ...unlisted(claims),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(claims.issuer ?? ISSUER)
    .setAudience(claims.audience ?? AUDIENCE)
    .setExpirationTime(claims.expiresIn ?? "5m");
  if (claims.sub !== null) token = token.setSubject(claims.sub ?? "user-1");
  return token.sign(new TextEncoder().encode(secret));
}

/** Every extra claim a test passes, without the ones the helper owns. */
function unlisted(claims: ClaimSet): Record<string, unknown> {
  const { sub, clientId, scope, issuer, audience, expiresIn, ...rest } = claims;
  return rest;
}

function verifier(overrides: Partial<OauthVerifierConfig> = {}) {
  return createOauthTokenVerifier({
    issuer: ISSUER,
    audience: AUDIENCE,
    secret: SECRET,
    ...overrides,
  });
}

describe("OAuth access token verification (HS256)", () => {
  it("accepts a token issued to a client and leaves the scopes to the grant", async () => {
    const result = await verifier().verify(await hs256({ clientId: "client-1", scope: "todo:read owe-no:read_write" }));

    expect(result).toEqual({
      ok: true,
      caller: {
        kind: "oauth",
        userId: "user-1",
        clientId: "client-1",
        // The claim is proof of client, not permission: the grant decides.
        scopes: [],
      },
    });
  });

  it("refuses a regular session token: it has no client_id", async () => {
    const result = await verifier().verify(await hs256({ clientId: null }));

    expect(result).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses an empty client_id", async () => {
    const result = await verifier().verify(await hs256({ clientId: "" }));

    expect(result).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses an expired token", async () => {
    const token = await hs256({ expiresIn: "-1m" });

    expect(await verifier().verify(token)).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a string that is not a JWT at all", async () => {
    expect(await verifier().verify("header.payload.signature")).toEqual({ ok: false, reason: "invalid" });
    expect(await verifier().verify("not-a-token")).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a token for another issuer", async () => {
    const token = await hs256({ issuer: "https://other.supabase.co/auth/v1" });

    expect(await verifier().verify(token)).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a token for another audience", async () => {
    const token = await hs256({ audience: "another-project" });

    expect(await verifier().verify(token)).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a token signed with another secret", async () => {
    const token = await hs256({}, "another-secret-that-is-long-enough");

    expect(await verifier().verify(token)).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses an HS256 token when no legacy secret is configured", async () => {
    const withoutSecret = verifier({ secret: undefined });

    expect(await withoutSecret.verify(await hs256())).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a token with no subject", async () => {
    const result = await verifier().verify(await hs256({ sub: null }));

    expect(result).toEqual({ ok: false, reason: "invalid" });
  });

  it("never turns the scope claim into permission, whatever it says", async () => {
    const result = await verifier().verify(
      await hs256({ scope: "openid todo:read todo:read user:impersonate" }),
    );

    expect(result.ok && result.caller.scopes).toEqual([]);
  });
});

describe("OAuth access token verification (JWKS)", () => {
  async function remoteKey(alg: "RS256" = "RS256") {
    const { publicKey, privateKey } = await generateKeyPair(alg);
    const jwk = await exportJWK(publicKey);
    return { privateKey, jwk: { ...jwk, kid: "key-1", alg, use: "sig" } };
  }

  function jwksFetch(jwk: unknown) {
    const calls: string[] = [];
    const fetcher = (async (input: string | URL | Request) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ keys: [jwk] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;
    return { fetcher, calls };
  }

  it("accepts an RS256 token against the project JWKS and caches the key set", async () => {
    const { privateKey, jwk } = await remoteKey();
    const { fetcher, calls } = jwksFetch(jwk);
    const token = await new SignJWT({ client_id: "client-1", scope: "todo:read" })
      .setProtectedHeader({ alg: "RS256", kid: "key-1" })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setSubject("user-1")
      .setExpirationTime("5m")
      .sign(privateKey);

    const subject = createOauthTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, fetch: fetcher });

    expect(await subject.verify(token)).toMatchObject({ ok: true, caller: { kind: "oauth", clientId: "client-1" } });
    expect(await subject.verify(token)).toMatchObject({ ok: true });
    // One fetch per key set, not per token: the cache lives in the verifier.
    expect(calls).toEqual([`${ISSUER}/.well-known/jwks.json`]);
  });

  it("refuses an RS256 token whose key the JWKS does not hold", async () => {
    const { jwk } = await remoteKey();
    const { privateKey } = await remoteKey();
    const token = await new SignJWT({ client_id: "client-1" })
      .setProtectedHeader({ alg: "RS256", kid: "key-1" })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setSubject("user-1")
      .setExpirationTime("5m")
      .sign(privateKey);

    const subject = createOauthTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, fetch: jwksFetch(jwk).fetcher });

    expect(await subject.verify(token)).toEqual({ ok: false, reason: "invalid" });
  });

  it("reports an unreadable key set as unavailable, not as a bad token", async () => {
    const failing = (async () => new Response("nope", { status: 503 })) as typeof fetch;
    const subject = createOauthTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, fetch: failing });

    expect(await subject.verify(await hs256AsRs256Shape())).toEqual({ ok: false, reason: "unavailable" });
  });
});

/** An RS256-shaped token (header + payload + signature) with no readable key. */
async function hs256AsRs256Shape(): Promise<string> {
  const { privateKey } = await generateKeyPair("RS256");
  return new SignJWT({ client_id: "client-1" })
    .setProtectedHeader({ alg: "RS256", kid: "missing" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject("user-1")
    .setExpirationTime("5m")
    .sign(privateKey);
}

describe("oauthCallerFromClaims", () => {
  it("returns null when there is no client_id", () => {
    expect(oauthCallerFromClaims({ sub: "user-1", scope: "todo:read" })).toBeNull();
  });

  it("returns null when the subject is missing", () => {
    expect(oauthCallerFromClaims({ client_id: "client-1" })).toBeNull();
  });

  it("answers no scopes whether the claim is missing or not", () => {
    expect(oauthCallerFromClaims({ sub: "user-1", client_id: "client-1" })).toEqual({
      kind: "oauth",
      userId: "user-1",
      clientId: "client-1",
      scopes: [],
    });
  });
});

describe("protected resource metadata (RFC 9728)", () => {
  it("names the resource, its authorization server, the scopes and the header method", () => {
    expect(
      protectedResourceMetadata({
        resource: "https://family.example.com/mcp",
        authorizationServer: ISSUER,
        scopes: ["openid", "email", "profile", "offline_access"],
      }),
    ).toEqual({
      resource: "https://family.example.com/mcp",
      authorization_servers: [ISSUER],
      scopes_supported: ["openid", "email", "profile", "offline_access"],
      bearer_methods_supported: ["header"],
    });
  });
});
