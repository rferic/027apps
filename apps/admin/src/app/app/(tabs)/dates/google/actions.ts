"use server";

import { redirect } from "next/navigation";
import {
  disconnectGoogleCalendar,
  selectGoogleCalendar,
} from "@027apps/dates/google/connection.js";
import {
  buildGoogleAuthUrl,
  createGoogleOAuthState,
} from "@027apps/dates/google/oauth.js";
import { createPostgresGoogleStore } from "@027apps/dates/google/store-postgres.js";
import { syncNowForUser } from "@027apps/dates/google/sync.js";
import { GoogleConnectionError } from "@027apps/dates/google/types.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { hasDatesAccess } from "@/lib/app/dates";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";
import type { PanelUser } from "@/lib/panel-guard";
import { createGoogleRuntime, googleRedirectUri, resolveGoogleOrigin, revokeStoredGoogleToken } from "@/lib/dates-google";
import { requestOrigin } from "@/lib/request-origin";

/**
 * Server actions of `/app/dates/google`. They are public POST endpoints, so
 * each resolves the cookie session, applies the app write guard, checks the
 * dates module grant and re-reads the OAuth configuration from the Core
 * settings. Failures become bounded codes in the URL, never a stack trace.
 */

const PAGE = "/app/dates/google";

function fail(code: string): never {
  redirect(`${PAGE}?google=error&code=${encodeURIComponent(code)}`);
}

function done(code: string): never {
  redirect(`${PAGE}?google=ok&code=${encodeURIComponent(code)}`);
}

function codeOf(error: unknown): string {
  if (error instanceof GoogleConnectionError) return error.code;
  return "failed";
}

async function authorize(user: PanelUser): Promise<{ failure: string } | null> {
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { failure: blocked };
  if (!(await hasDatesAccess(user))) return { failure: "forbidden" };
  return null;
}

/** Starts OAuth: builds the state, stores it and redirects to Google. */
export async function connectGoogleAction(): Promise<void> {
  const user = await requireAppSession();
  const denied = await authorize(user);
  if (denied) fail(denied.failure);
  const { settingsDeps } = await getInfra();
  const runtime = await createGoogleRuntime({
    db: settingsDeps.db,
    encryption: settingsDeps.encryption,
    withTransaction: runInTransaction,
  });
  if (!runtime) fail("not_configured");
  const origin = await resolveGoogleOrigin(settingsDeps.db, await requestOrigin());
  const redirectUri = googleRedirectUri(origin);
  let authUrl: string;
  try {
    const state = await createGoogleOAuthState({ store: runtime.deps.store }, user.id);
    authUrl = buildGoogleAuthUrl({
      clientId: runtime.config.clientId,
      redirectUri,
      state,
    });
  } catch (error) {
    fail(codeOf(error));
  }
  redirect(authUrl);
}

/** Revokes at Google when possible and deletes the local connection. */
export async function disconnectGoogleAction(): Promise<void> {
  const user = await requireAppSession();
  const denied = await authorize(user);
  if (denied) fail(denied.failure);
  const { settingsDeps } = await getInfra();
  const runtime = await createGoogleRuntime({
    db: settingsDeps.db,
    encryption: settingsDeps.encryption,
    withTransaction: runInTransaction,
  });
  try {
    if (!runtime) {
      const store = createPostgresGoogleStore({
        db: settingsDeps.db,
        withTransaction: runInTransaction,
      });
      await revokeStoredGoogleToken(store, settingsDeps.encryption, user.id);
      await store.deleteConnection(user.id);
    } else {
      await disconnectGoogleCalendar(runtime.deps, user.id);
    }
  } catch (error) {
    fail(codeOf(error));
  }
  done("disconnected");
}

/** Saves the selected calendar (changing it resets links and imported copies). */
export async function selectCalendarAction(formData: FormData): Promise<void> {
  const user = await requireAppSession();
  const denied = await authorize(user);
  if (denied) fail(denied.failure);
  const raw = formData.get("calendarId");
  if (typeof raw !== "string" || raw.trim().length === 0) fail("invalid_calendar");
  const { settingsDeps } = await getInfra();
  const runtime = await createGoogleRuntime({
    db: settingsDeps.db,
    encryption: settingsDeps.encryption,
    withTransaction: runInTransaction,
  });
  if (!runtime) fail("not_configured");
  try {
    await selectGoogleCalendar(runtime.deps, user.id, raw);
  } catch (error) {
    fail(codeOf(error));
  }
  done("calendar_saved");
}

/** Runs the caller's sync now; a concurrent tick answers `busy`. */
export async function syncNowAction(): Promise<void> {
  const user = await requireAppSession();
  const denied = await authorize(user);
  if (denied) fail(denied.failure);
  const { settingsDeps } = await getInfra();
  const runtime = await createGoogleRuntime({
    db: settingsDeps.db,
    encryption: settingsDeps.encryption,
    withTransaction: runInTransaction,
  });
  if (!runtime) fail("not_configured");
  let outcome;
  try {
    outcome = await syncNowForUser(runtime.deps, user.id);
  } catch (error) {
    fail(codeOf(error));
  }
  if (outcome.status === "synced") done("synced");
  if (outcome.status === "needs_reauth") fail("needs_reauth");
  if (outcome.status === "busy") fail("busy");
  fail("sync_failed");
}
