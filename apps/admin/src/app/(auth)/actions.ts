"use server";

import { redirect } from "next/navigation";
import { isSetupIncomplete } from "@027apps/core/instance/api.js";
import { getInfra } from "@/lib/api/door";
import { postLoginPath } from "@/lib/post-login";
import { safeReturnPath } from "@/lib/return-path";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Server action: email + password sign-in. Credentials never reach client JS:
 * the SSR client sets the `HttpOnly`/`Secure`/`SameSite` cookies.
 *
 * `redirect` is the same-origin path a page asked to come back to (the OAuth
 * consent screen, for example). It is validated on the server: an origin
 * escape never wins over the default landing.
 */
export async function signInAction(formData: FormData): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    redirect(`/login?error=invalid_credentials`);
  }

  // Pending setup steps win over the panel: finish the wizard first.
  const { settingsDeps } = await getInfra();
  const landing = postLoginPath(await isSetupIncomplete(settingsDeps));
  const returnTo = safeReturnPath(formData.get("redirect"));
  redirect(landing === "/panel" && returnTo ? returnTo : landing);
}

/**
 * Local logout: it ends this browser's session only. The app's and the other
 * browser's sessions are revoked by an administrator, not by this action
 * (sprint 16, task 03).
 */
const LOCAL_SIGN_OUT = { scope: "local" as const };

/** Server action: drops this browser's session cookies and returns to login. */
export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut(LOCAL_SIGN_OUT);
  redirect("/login");
}
