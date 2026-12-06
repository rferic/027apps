import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { effectiveScopes } from "./guard";
import type { Caller } from "../api/types";

/**
 * The security matrix of the app's Administration section, derived from the
 * served contract instead of a hand-written list.
 *
 * The contract publishes each operation's required scopes under
 * `x-027-scopes` (see `openapi/generate.ts`). Reading any other key silently
 * turns the whole matrix into an empty list, so the first test fails if the
 * parser ever stops finding scopes again.
 *
 * Three questions are answered here:
 *
 * 1. A plain `user` cannot reach any operation that requires a scope it does
 *    not hold, and an `admin` cannot reach a `super_admin`-only one.
 * 2. Every operation living under an administration resource is protected,
 *    either by such a scope or by an explicit, documented role check.
 * 3. Machine-only and public operations are never reachable with a session.
 */

const documentPath = path.resolve(__dirname, "../../../../docs/api/openapi.json");

type Security = Array<Record<string, string[]>>;

interface Operation {
  "x-027-scopes"?: string[];
  security?: Security;
}

interface Document {
  paths: Record<string, Record<string, Operation>>;
}

interface Parsed {
  path: string;
  method: string;
  scopes: string[];
  security: Security;
}

function operations(): Parsed[] {
  const doc = JSON.parse(readFileSync(documentPath, "utf8")) as Document;
  const result: Parsed[] = [];
  for (const [route, methods] of Object.entries(doc.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      result.push({
        path: route,
        method: method.toUpperCase(),
        scopes: operation["x-027-scopes"] ?? [],
        security: operation.security ?? [],
      });
    }
  }
  return result;
}

const user: Caller = { kind: "session", userId: "u1", role: "user" };
const admin: Caller = { kind: "session", userId: "a1", role: "admin" };
const superAdmin: Caller = { kind: "session", userId: "s1", role: "super_admin" };

const USER_SCOPES = new Set(effectiveScopes(user));
const ADMIN_SCOPES = new Set(effectiveScopes(admin));
const SUPER_ADMIN_SCOPES = new Set(effectiveScopes(superAdmin));

/** Every scope a session can hold, minus the ones a plain user holds. */
const ADMIN_ONLY = new Set([...SUPER_ADMIN_SCOPES].filter((scope) => !USER_SCOPES.has(scope)));
/** Scopes only a super_admin holds: deactivating and purging people. */
const SUPER_ONLY = new Set([...SUPER_ADMIN_SCOPES].filter((scope) => !ADMIN_SCOPES.has(scope)));

/**
 * Resources that are administration, not the caller's own data. `/api-keys` is
 * deliberately absent: a user manages their own keys, and the service-key and
 * foreign-key rules are business checks inside the service, not scopes.
 */
const ADMIN_RESOURCES = [
  "/users",
  "/invitations",
  "/invitation-requests",
  "/user-categories",
  "/settings",
  "/settings-categories",
  "/backups",
  "/maintenance",
  "/currencies",
] as const;

/**
 * The only operations under those resources a plain user may call, because
 * they read data the user owns: the module catalogue it can open, its icons,
 * and the currency list its expenses use. Everything else there is
 * administration.
 */
const USER_FACING = new Set([
  "GET /modules",
  "GET /modules/{key}",
  "GET /modules/{key}/jobs",
  "GET /modules/{key}/icon",
  "GET /currencies",
]);

/**
 * Session operations with no `x-027-scopes` whose handler checks the role
 * itself. The contract cannot express "super_admin only" as a scope because no
 * session super_admin scope exists for health; the end-to-end matrix proves
 * the observed `403` for `user` and `admin`.
 */
const ROLE_GATED = new Set(["GET /maintenance/status"]);

function isAdminResource(route: string): boolean {
  if (route.startsWith("/modules")) return true;
  return ADMIN_RESOURCES.some((prefix) => route === prefix || route.startsWith(`${prefix}/`));
}

function label(operation: { path: string; method: string }): string {
  return `${operation.method} ${operation.path}`;
}

const isPublic = (operation: Parsed): boolean => operation.security.length === 0;
const allowsSession = (operation: Parsed): boolean =>
  operation.security.length === 0 || operation.security.some((scheme) => "sessionAuth" in scheme);
const allowsApiKey = (operation: Parsed): boolean =>
  operation.security.some((scheme) => "apiKeyAuth" in scheme);

describe("administration matrix", () => {
  it("reads the scopes and security schemes the contract really publishes", () => {
    const all = operations();
    const scoped = all.filter((operation) => operation.scopes.length > 0);
    const secured = all.filter((operation) => operation.security.length > 0);
    expect(all.length).toBeGreaterThan(100);
    expect(scoped.length, "no operation carried x-027-scopes: the parser is vacuous again").toBeGreaterThan(100);
    expect(secured.length, "no operation carried a security scheme: the parser is vacuous").toBeGreaterThan(100);
  });

  it("every session administration operation is protected by a scope a plain user does not hold", () => {
    const unprotected = operations()
      .filter((operation) => !isPublic(operation) && allowsSession(operation))
      .filter((operation) => isAdminResource(operation.path))
      .filter((operation) => !USER_FACING.has(label(operation)) && !ROLE_GATED.has(label(operation)))
      .filter((operation) => !operation.scopes.some((scope) => ADMIN_ONLY.has(scope)))
      .map(label);
    expect(unprotected).toEqual([]);
  });

  it("no operation protected by an administration scope is reachable by a user", () => {
    const reachable = operations()
      .filter((operation) => !isPublic(operation) && allowsSession(operation))
      .filter((operation) => operation.scopes.length > 0)
      .filter((operation) => operation.scopes.every((scope) => USER_SCOPES.has(scope)))
      .filter((operation) => isAdminResource(operation.path) && !USER_FACING.has(label(operation)))
      .map(label);
    expect(reachable).toEqual([]);
  });

  it("an admin cannot reach what only a super_admin may do", () => {
    const reachable = operations()
      .filter((operation) => operation.scopes.some((scope) => SUPER_ONLY.has(scope)))
      .filter((operation) => operation.scopes.every((scope) => ADMIN_SCOPES.has(scope)))
      .map(label);
    expect(reachable).toEqual([]);
  });

  it("the api-key-only surface is confined to maintenance", () => {
    const machineOnly = operations()
      .filter((operation) => operation.security.length > 0 && allowsApiKey(operation) && !allowsSession(operation))
      .map(label);
    expect(machineOnly.filter((entry) => !entry.includes("/maintenance"))).toEqual([]);
  });

  it("the role map keeps every administration scope out of the user role", () => {
    for (const scope of ADMIN_ONLY) {
      expect(USER_SCOPES.has(scope), `user holds ${scope}`).toBe(false);
      expect(SUPER_ADMIN_SCOPES.has(scope), `super_admin lacks ${scope}`).toBe(true);
    }
    for (const scope of SUPER_ONLY) {
      expect(ADMIN_SCOPES.has(scope), `admin holds ${scope}`).toBe(false);
    }
  });

  it("the session caller never widens by itself: scopes come from the role only", () => {
    const forged = { kind: "session", userId: "u1", role: "user", scopes: ["users:write"] } as unknown as Caller;
    expect(new Set(effectiveScopes(forged)).has("users:write")).toBe(false);
  });
});
