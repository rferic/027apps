/**
 * Pure pieces of the `/oauth/consent` screen: the IDs and URLs it trusts, and
 * how a space-separated scope string becomes something a person can read.
 *
 * Supabase Auth is the authorization server. The screen never issues a token or
 * decides a grant: it shows what the client asked for and sends the user's
 * answer back to Supabase. Everything here is deterministic and testable
 * without a browser, a session or a network.
 */

/** The scopes the authorization server understands today (OIDC + offline). */
export const STANDARD_SCOPES = ["openid", "email", "profile", "phone", "offline_access"] as const;

/** The scopes that map to a module the instance serves over MCP. */
export type ModuleScopeAccess = "read" | "read_write";

/** What the screen needs to know about one module to group its scopes. */
export interface ConsentModule {
  /** Technical key in `module_registry`; the prefix of a module scope. */
  key: string;
  /** Public name shown to the person approving the request, in their language. */
  name: string;
  /**
   * The module's own sentence. The manifest declares it in English, so it is
   * empty in every other language and the screen shows the name alone.
   */
  description: string;
}

export type DescribedScope =
  | { type: "standard"; scope: string }
  | { type: "module"; scope: string; module: ConsentModule; access: ModuleScopeAccess }
  | { type: "unknown"; scope: string };

export interface ScopeGroup {
  /** `sign-in`, `other`, or the module key of a per-module group. */
  id: string;
  module?: ConsentModule;
  scopes: DescribedScope[];
}

export interface DescribedConsent {
  groups: ScopeGroup[];
  /** How many of the requested scopes grant module access. */
  moduleScopes: number;
}

/** GoTrue authorization IDs are opaque lowercase tickets; anything else is rejected. */
const AUTHORIZATION_ID = /^[A-Za-z0-9_-]{16,128}$/;

/** True when `value` looks like an authorization ID an endpoint can be asked about. */
export function parseAuthorizationId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return AUTHORIZATION_ID.test(id) ? id : null;
}

/** True for an absolute `http(s)` URL, the only thing Supabase redirects to. */
export function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The module scopes the consent screen offers for one account: `:read` for
 * every grantable module and `:read_write` only up to the instance ceiling.
 *
 * The screen and its Server Action share this function, so "what the user saw"
 * and "what may be approved" cannot drift: a scope outside this set was never
 * presented and is refused instead of silently written.
 */
export function presentedModuleScopes(
  modules: readonly { key: string; max: ModuleScopeAccess }[],
): Set<string> {
  const scopes = new Set<string>();
  for (const entry of modules) {
    scopes.add(`${entry.key}:read`);
    if (entry.max === "read_write") scopes.add(`${entry.key}:read_write`);
  }
  return scopes;
}

/** The host a redirect URL sends the browser to, for the screen's explanation. */
export function redirectHost(value: string): string | null {
  try {
    return new URL(value).host || null;
  } catch {
    return null;
  }
}

/**
 * Groups the requested scopes for display: the sign-in scopes Supabase always
 * asks for, one group per MCP module (`<key>:read` / `<key>:read_write`), and
 * anything unrecognised kept verbatim instead of hidden.
 *
 * The module groups are the part that only appears once the authorization
 * server can carry a module scope; the grouping is generic so a future scope
 * needs no screen rewrite. Duplicate scopes are shown once, in request order.
 */
export function describeConsentScopes(
  scope: string,
  modules: readonly ConsentModule[],
): DescribedConsent {
  const seen = new Set<string>();
  const groups: ScopeGroup[] = [];
  const byId = new Map<string, ScopeGroup>();
  let moduleScopes = 0;

  const groupFor = (id: string, module?: ConsentModule): ScopeGroup => {
    const existing = byId.get(id);
    if (existing) return existing;
    const created: ScopeGroup = module ? { id, module, scopes: [] } : { id, scopes: [] };
    byId.set(id, created);
    groups.push(created);
    return created;
  };

  for (const raw of scope.split(/\s+/)) {
    const value = raw.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);

    if ((STANDARD_SCOPES as readonly string[]).includes(value)) {
      groupFor("sign-in").scopes.push({ type: "standard", scope: value });
      continue;
    }

    const match = /^(.+):(read|read_write)$/.exec(value);
    const owner = match ? modules.find((candidate) => candidate.key === match[1]) : undefined;
    if (match && owner) {
      moduleScopes += 1;
      groupFor(owner.key, owner).scopes.push({
        type: "module",
        scope: value,
        module: owner,
        access: match[2] as ModuleScopeAccess,
      });
      continue;
    }

    groupFor("other").scopes.push({ type: "unknown", scope: value });
  }

  return { groups, moduleScopes };
}
