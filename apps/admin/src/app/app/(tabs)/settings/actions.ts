"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { revokeOauthGrant } from "@027apps/core/mcp/grants.js";
import { SUPPORTED_LOCALES, type Locale } from "@027apps/i18n/types.js";
import { getInfra } from "@/lib/api/door";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";
import { currentSessionId } from "@/lib/app/sessions";
import {
  endOtherSessions,
  removeNotificationDevice,
  saveProfileAppearance,
} from "@/lib/app/settings";
import { LOCALE_COOKIE } from "@/lib/locale";
import { THEME_COOKIE } from "@/lib/theme";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Server actions of Ajustes. Every one runs as a public POST, so each resolves
 * the cookie session again and validates its input; the Core's use cases own
 * who may write. The browser never calls `/api/v1` and no token leaves the
 * HttpOnly cookie.
 */

export interface SettingsActionResult {
  ok: boolean;
}

const APPEARANCE_PREFERENCE_MAX_AGE = 365 * 24 * 60 * 60;

const appearanceSchema = z
  .object({
    theme: z.enum(["system", "light", "dark"]),
    locale: z.enum([...SUPPORTED_LOCALES] as [Locale, ...Locale[]]),
  })
  .strict();

const UUID = z.uuid();

/** An OAuth client id from the authorization server (UUID today, opaque by contract). */
const CLIENT_ID = /^[A-Za-z0-9_-]{8,128}$/;

/**
 * Persists the language and the theme in the profile and aligns both public
 * cookies. `refresh()` re-renders the route inside this same response, so the
 * new language reaches every server-rendered string without a page reload.
 */
export async function saveAppearanceAction(
  theme: string,
  locale: string,
): Promise<SettingsActionResult> {
  const user = await requireAppSession();
  if (await appWriteBlock(user.id)) return { ok: false };
  const parsed = appearanceSchema.safeParse({ theme, locale });
  if (!parsed.success) return { ok: false };

  try {
    await saveProfileAppearance(user, parsed.data);
  } catch {
    return { ok: false };
  }

  const store = await cookies();
  store.set(THEME_COOKIE, parsed.data.theme, {
    path: "/",
    sameSite: "lax",
    maxAge: APPEARANCE_PREFERENCE_MAX_AGE,
  });
  store.set(LOCALE_COOKIE, parsed.data.locale, {
    path: "/",
    sameSite: "lax",
    maxAge: APPEARANCE_PREFERENCE_MAX_AGE,
  });
  refresh();
  return { ok: true };
}

/**
 * The local logout: ends this browser's session and expires every Supabase
 * cookie, even when the server call fails, so a stale session cannot bounce
 * the visitor back into `/app`.
 */
export async function signOutAction(): Promise<void> {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // The cookie cleanup below is the guarantee; never keep the visitor signed in.
  }

  const store = await cookies();
  for (const cookie of store.getAll()) {
    if (cookie.name.startsWith("sb-")) store.delete(cookie.name);
  }
  redirect("/login");
}

/** Stops push on one registered device; its session stays signed in. */
export async function removeDeviceAction(deviceId: string): Promise<SettingsActionResult> {
  const user = await requireAppSession();
  if (await appWriteBlock(user.id)) return { ok: false };
  const parsed = UUID.safeParse(deviceId);
  if (!parsed.success) return { ok: false };

  try {
    await removeNotificationDevice(user, parsed.data);
  } catch {
    return { ok: false };
  }
  refresh();
  return { ok: true };
}

/**
 * Disconnects one OAuth client. The instance grant is the MCP gate's source of
 * truth, so revoking it closes module access even if the authorization server
 * cannot be reached; asking Supabase to revoke as well also ends its refresh
 * tokens. The access token already issued stays valid until `exp` (a JWT is
 * stateless), but it carries no permission without the grant.
 */
export async function revokeConnectionAction(clientId: string): Promise<SettingsActionResult> {
  const user = await requireAppSession();
  if (await appWriteBlock(user.id)) return { ok: false };
  if (!CLIENT_ID.test(clientId)) return { ok: false };

  const { settingsDeps } = await getInfra();
  try {
    await revokeOauthGrant(settingsDeps.db, user.id, clientId);
  } catch {
    return { ok: false };
  }

  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.oauth.revokeGrant({ clientId });
  } catch {
    // The instance grant already closed MCP access; the upstream revoke is extra.
  }
  refresh();
  return { ok: true };
}

/**
 * Expels every other device by ending its sessions, keeping the one that asks:
 * the current session id comes from the verified cookie token, never from the
 * client.
 */
export async function revokeOtherSessionsAction(): Promise<SettingsActionResult> {
  const user = await requireAppSession();
  if (await appWriteBlock(user.id)) return { ok: false };
  const keepSessionId = await currentSessionId();
  if (!keepSessionId) return { ok: false };

  try {
    await endOtherSessions(user, keepSessionId);
  } catch {
    return { ok: false };
  }
  refresh();
  return { ok: true };
}
