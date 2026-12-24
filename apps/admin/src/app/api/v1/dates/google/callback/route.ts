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
  const result = await completeGoogleOAuthCallback(
    {
      ...runtime.deps,
      // F-01: the state may predate a deactivation, grant revocation or a
      // global Dates deactivation, so re-check authorization before the code is
      // exchanged. The canonical predicate: active profile AND (active Dates
      // module AND (public OR active grant OR administration role)).
      assertUserCanSync: async (userId) => {
        const { rows } = await db.query(
          `select 1
             from public.profiles p
            where p.id = $1
              and p.deactivated_at is null
              and exists (
                select 1 from public.module_registry m
                 where m.key = 'dates'
                   and m.state = 'active'
                   and (
                     m.is_public
                     or p.role in ('admin', 'super_admin')
                     or exists (
                       select 1 from public.user_modules u
                        where u.user_id = p.id
                          and u.module_key = 'dates'
                          and u.revoked_at is null
                     )
                   )
              )`,
          [userId],
        );
        if (rows.length === 0) throw new Error("not authorized");
      },
    },
    {
      state: url.searchParams.get("state"),
      code: url.searchParams.get("code"),
      redirectUri: googleRedirectUri(origin),
    },
  );
  if (!result.ok) return fail(result.code);
  return redirectTo(`${origin}/app/dates/google?google=connected`);
}
