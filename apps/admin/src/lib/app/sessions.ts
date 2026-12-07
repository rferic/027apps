import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * The Supabase session id of the request. The web never receives the token in
 * JavaScript: `getClaims()` verifies the HttpOnly cookie's token on the server
 * and returns its `session_id`, which is the only way to keep this session when
 * every other one is revoked.
 */
export async function currentSessionId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  const sessionId = data.claims.session_id;
  return typeof sessionId === "string" && sessionId !== "" ? sessionId : null;
}
