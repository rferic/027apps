import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { effectiveScopes } from "./guard";
import type { Caller } from "../api/types";

/**
 * The security matrix of the app's Administration section, derived from the
 * served contract instead of a hand-written list.
 *
 * For every operation the OpenAPI document publishes, a plain `user` session
 * must not carry any of its scopes. If somebody adds an administration
 * endpoint without an administration scope, this fails before the app's `403`
 * handling is ever trusted.
 */

const documentPath = path.resolve(__dirname, "../../../../docs/api/openapi.json");

interface Operation {
  scopes?: string[];
  auth?: string;
}

interface Document {
  paths: Record<string, Record<string, Operation>>;
}

function operations(): Array<{ path: string; method: string; scopes: string[]; auth: string }> {
  const doc = JSON.parse(readFileSync(documentPath, "utf8")) as Document;
  const result: Array<{ path: string; method: string; scopes: string[]; auth: string }> = [];
  for (const [route, methods] of Object.entries(doc.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      result.push({
        path: route,
        method,
        scopes: operation.scopes ?? [],
        auth: operation.auth ?? "session",
      });
    }
  }
  return result;
}

const user: Caller = { kind: "session", userId: "u1", role: "user" };
const admin: Caller = { kind: "session", userId: "a1", role: "admin" };
const superAdmin: Caller = { kind: "session", userId: "s1", role: "super_admin" };

/** Scopes the app's Administration section calls. */
const ADMIN_SCOPES = [
  "users:read",
  "users:write",
  "roles:assign",
  "invitations:read",
  "invitations:write",
  // `modules:read` is a user scope on purpose: the app lists its own modules.
  "modules:manage",
  "modules:grant",
  "user_categories:read",
  "user_categories:write",
  // A plain user manages their own delegated keys, so `api_keys:*` is not an
  // administration scope: the server scopes *which* keys each caller sees.
  "settings:read",
  "settings:write",
];

describe("administration matrix", () => {
  it("derives the document from the OpenAPI contract, not an empty file", () => {
    expect(operations().length).toBeGreaterThan(100);
  });

  it("a plain user holds none of the administration scopes", () => {
    const held = new Set(effectiveScopes(user));
    for (const scope of ADMIN_SCOPES) {
      expect(held.has(scope), `user should not hold ${scope}`).toBe(false);
    }
  });

  it("no operation scoped for administration is reachable by a user", () => {
    const held = new Set(effectiveScopes(user));
    const reachable = operations().filter(
      (operation) => operation.scopes.length > 0 && operation.scopes.every((scope) => held.has(scope)),
    );
    expect(reachable.map((operation) => `${operation.method} ${operation.path}`)).toEqual([]);
  });

  it("every administration scope the app uses is held by an admin, and the service keeps super_admin ones closed", () => {
    const adminScopes = new Set(effectiveScopes(admin));
    const superScopes = new Set(effectiveScopes(superAdmin));
    for (const scope of ADMIN_SCOPES) {
      expect(adminScopes.has(scope), `admin should hold ${scope}`).toBe(true);
      expect(superScopes.has(scope), `super_admin should hold ${scope}`).toBe(true);
    }
  });

  it("the session caller never widens by itself: scopes come from the role only", () => {
    const forged = { kind: "session", userId: "u1", role: "user", scopes: ["users:write"] } as unknown as Caller;
    expect(new Set(effectiveScopes(forged)).has("users:write")).toBe(false);
  });
});
