import { runInTransaction } from "@/lib/api/door";
import { getInfra } from "@/lib/api/door";
import { createGoogleRuntime, googleRedirectUri, resolveGoogleOrigin } from "@/lib/dates-google";
import { completeGoogleOAuthCallback } from "@027apps/dates/google/oauth.js";

function redirectTo(location: string): Response {
  return new Response(null, { status: 302, headers: { location } });
}

/**
 * GET /api/v1/dates/google/callback — Google OAuth redirect target.
 *
 * Not a JSON API: it verifies the single-use state, exchanges the code and
 * redirects back to the PWA settings page. Tokens are stored encrypted and
 * never appear in the URL or response; only a bounded error code is relayed.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const { settingsDeps } = await getInfra();
  const { db, encryption } = settingsDeps;
  const origin = await resolveGoogleOrigin(db, url.origin);
  const fail = (code: string) =>
    redirectTo(`${origin}/app/dates/google?google=error&code=${encodeURIComponent(code)}`);
  const runtime = await createGoogleRuntime({
    db,
    encryption,
    withTransaction: runInTransaction,
  });
  if (!runtime) return fail("not_configured");
  const result = await completeGoogleOAuthCallback(runtime.deps, {
    state: url.searchParams.get("state"),
    code: url.searchParams.get("code"),
    redirectUri: googleRedirectUri(origin),
  });
  if (!result.ok) return fail(result.code);
  return redirectTo(`${origin}/app/dates/google?google=connected`);
}
