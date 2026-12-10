"use server";

import { redirect } from "next/navigation";
import { revokeOauthGrant, saveOauthGrant } from "@027apps/core/mcp/grants.js";
import { getInfra } from "@/lib/api/door";
import { isHttpUrl, parseAuthorizationId, presentedModuleScopes } from "@/lib/oauth-consent";
import { loadGrantableModules } from "@/lib/oauth-grantable";
import { panelLocale } from "@/lib/panel-locale";
import { loadPanelIdentity, type PanelUser } from "@/lib/panel-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** What the authorization server says about the request behind the screen. */
type RequestState =
  | { kind: "error" }
  | { kind: "already"; url: unknown }
  | { kind: "pending"; clientId: string };

/** The two answers the consent screen offers, and nothing else. */
function isDecision(value: unknown): value is "approve" | "deny" {
  return value === "approve" || value === "deny";
}

/**
 * The scopes the user ticked, or `null` when one of them was never presented.
 *
 * The allowed set is exactly what the screen rendered for this account, so a
 * forged POST cannot grant a module, or a higher access, the user never saw.
 * Duplicates collapse; an unknown value rejects the whole approval instead of
 * being silently dropped, or the user would believe they granted less.
 */
function chosenScopes(formData: FormData, allowed: ReadonlySet<string>): string[] | null {
  const scopes = new Set<string>();
  for (const entry of formData.getAll("scope")) {
    if (typeof entry !== "string") return null;
    const value = entry.trim();
    if (!value) continue;
    if (!allowed.has(value)) return null;
    scopes.add(value);
  }
  return [...scopes];
}

/** Session guard for the action: the screen is for any signed-in profile. */
async function requireConsentIdentity(backTo: string): Promise<PanelUser> {
  const identity = await loadPanelIdentity();
  if (identity.kind === "anonymous") {
    redirect(`/login?redirect=${encodeURIComponent(backTo)}`);
  }
  if (identity.kind === "unusable") redirect("/logout?reason=access_revoked");
  return identity.user;
}

/**
 * Reads the authoritative client id from Supabase. The form never carries it:
 * trusting a hidden field would let a request bind a grant to another client.
 */
async function readRequest(supabase: Supabase, authorizationId: string): Promise<RequestState> {
  try {
    const result = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (result.error || !result.data) return { kind: "error" };
    if ("redirect_url" in result.data) return { kind: "already", url: result.data.redirect_url };
    const clientId = result.data.client?.id;
    return typeof clientId === "string" && clientId.length > 0
      ? { kind: "pending", clientId }
      : { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}

/** Forwards approve/deny and returns the URL to follow, or `null`. */
async function submit(
  supabase: Supabase,
  authorizationId: string,
  decision: "approve" | "deny",
): Promise<string | null> {
  // `skipBrowserRedirect` keeps the decision on the server: the browser only
  // ever follows the final redirect URL, never talks to Supabase directly.
  const result =
    decision === "approve"
      ? await supabase.auth.oauth.approveAuthorization(authorizationId, {
          skipBrowserRedirect: true,
        })
      : await supabase.auth.oauth.denyAuthorization(authorizationId, {
          skipBrowserRedirect: true,
        });

  const target = result.error ? null : result.data?.redirect_url;
  return isHttpUrl(target) ? target : null;
}

/**
 * The scopes an approval may write, judged against what this account's consent
 * screen showed. A submitted scope outside that set aborts the approval with a
 * distinct error instead of granting something the user never saw.
 */
async function approvedScopes(
  formData: FormData,
  user: PanelUser,
  backTo: string,
): Promise<string[]> {
  const granted = await loadGrantableModules(user, panelLocale(user));
  const chosen = chosenScopes(formData, presentedModuleScopes(granted));
  if (!chosen) redirect(`${backTo}&error=invalid_scope`);
  return chosen;
}

/**
 * Approval writes the grant first and then asks Supabase to issue the code. If
 * the authorization server refuses, the grant is rolled back: no token can use
 * it, and the Connections screen never shows a connection that never existed.
 */
async function approveWithGrant(input: {
  supabase: Supabase;
  authorizationId: string;
  clientId: string;
  userId: string;
  scopes: readonly string[];
}): Promise<string | null> {
  const { settingsDeps } = await getInfra();
  try {
    await saveOauthGrant(settingsDeps.db, input.userId, input.clientId, input.scopes);
  } catch {
    return null;
  }

  const target = await submit(input.supabase, input.authorizationId, "approve");
  if (!target) {
    await revokeOauthGrant(settingsDeps.db, input.userId, input.clientId).catch(() => undefined);
  }
  return target;
}

/**
 * The consent decision, rendered as a plain `<form>` so it also works without
 * JavaScript. It is a Server Action like every other mutation of the panel:
 * Next.js compares the request `Origin` with the host (CSRF), the action runs
 * on the server, and the session cookie stays `HttpOnly`.
 *
 * Supabase Auth owns the token; the instance owns the grant. On approval the
 * chosen module scopes are written to `oauth_grants` (the MCP gate reads them)
 * and Supabase only sees its standard OIDC scopes. Denial writes nothing.
 */
export async function consentAction(formData: FormData): Promise<void> {
  const authorizationId = parseAuthorizationId(formData.get("authorization_id"));
  const decision = formData.get("decision");
  const backTo = authorizationId
    ? `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`
    : "/panel";

  const user = await requireConsentIdentity(backTo);
  if (!authorizationId || !isDecision(decision)) {
    redirect(`${backTo}&error=invalid_request`);
  }

  const supabase = await createSupabaseServerClient();
  const request = await readRequest(supabase, authorizationId);
  if (request.kind === "error") redirect(`${backTo}&error=consent_failed`);
  if (request.kind === "already") {
    if (isHttpUrl(request.url)) redirect(request.url);
    redirect(`${backTo}&error=consent_failed`);
  }

  // Approval is judged against the scopes this account's consent screen showed:
  // the same list the page rendered, never the global module catalogue.
  const target =
    decision === "deny"
      ? await submit(supabase, authorizationId, "deny")
      : await approveWithGrant({
          supabase,
          authorizationId,
          clientId: request.clientId,
          userId: user.id,
          scopes: await approvedScopes(formData, user, backTo),
        });

  if (!target) redirect(`${backTo}&error=consent_failed`);
  redirect(target);
}
