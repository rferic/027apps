"use server";

import { redirect } from "next/navigation";
import { isHttpUrl, parseAuthorizationId } from "@/lib/oauth-consent";
import { loadPanelIdentity } from "@/lib/panel-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** The two answers the consent screen offers, and nothing else. */
function isDecision(value: unknown): value is "approve" | "deny" {
  return value === "approve" || value === "deny";
}

/**
 * Forwards the decision to Supabase and returns the URL to follow, or `null`
 * when the authorization server did not answer with a safe one.
 */
async function decide(
  authorizationId: string,
  decision: "approve" | "deny",
): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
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
 * The consent decision, rendered as a plain `<form>` so it also works without
 * JavaScript. It is a Server Action like every other mutation of the panel:
 * Next.js compares the request `Origin` with the host (CSRF), the action runs
 * on the server, and the session cookie stays `HttpOnly`.
 *
 * Supabase Auth owns the grant: the action only forwards approve/deny for this
 * `authorization_id` and follows the redirect URL the authorization server
 * answers with. The approved scopes are the ones the client requested; Supabase
 * fixes them when it creates the authorization, so the screen cannot widen or
 * narrow them behind the user's back.
 */
export async function consentAction(formData: FormData): Promise<void> {
  const authorizationId = parseAuthorizationId(formData.get("authorization_id"));
  const decision = formData.get("decision");
  const backTo = authorizationId
    ? `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`
    : "/panel";

  const identity = await loadPanelIdentity();
  if (identity.kind === "anonymous") {
    redirect(`/login?redirect=${encodeURIComponent(backTo)}`);
  }
  if (identity.kind === "unusable") redirect("/logout?reason=access_revoked");

  if (!authorizationId || !isDecision(decision)) {
    redirect(`${backTo}&error=invalid_request`);
  }

  const target = await decide(authorizationId, decision);
  if (!target) redirect(`${backTo}&error=consent_failed`);
  redirect(target);
}
