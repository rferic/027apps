import { redirect } from "next/navigation";
import { connection } from "next/server";
import { loadPanelIdentity, type PanelUser } from "@/lib/panel-guard";

/** Where an anonymous visitor is sent: the existing login entry point. */
export const APP_LOGIN_PATH = "/login";

/**
 * Session for the web client. It reuses the panel identity — the Supabase
 * cookie session plus the profile row read through `getInfra` — but demands no
 * minimum role: every signed-in profile uses the app. An `admin` and a `user`
 * see the same client; the server still decides what each module returns, so
 * there is no administrative UI to hide here.
 *
 * The proxy refreshes the cookie and never hands the token to JavaScript; this
 * guard only reads the verified session. `connection()` keeps the guard out of
 * the prerendered shell, like `requirePanel` does.
 */
export async function requireAppSession(): Promise<PanelUser> {
  await connection();
  const identity = await loadPanelIdentity();
  if (identity.kind === "anonymous") redirect(APP_LOGIN_PATH);
  if (identity.kind === "unusable") redirect("/logout?reason=access_revoked");
  return identity.user;
}
