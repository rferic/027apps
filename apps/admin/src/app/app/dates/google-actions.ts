"use server";

import { redirect } from "next/navigation";
import {
  selectGoogleEvent,
  unselectGoogleEvent,
} from "@027apps/dates/google/selection.js";
import { createPostgresGoogleStore } from "@027apps/dates/google/store-postgres.js";
import { GoogleConnectionError } from "@027apps/dates/google/types.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { hasDatesAccess } from "@/lib/app/dates";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";
import { createGoogleRuntime, createOfflineGooglePort } from "@/lib/dates-google";

/**
 * Server actions of the per-event Google Calendar section in
 * `/app/dates/[id]`. They are public POST endpoints: each resolves the cookie
 * session, applies the app write guard, checks the dates module grant and
 * resolves the event id; failures become bounded codes in the URL, never a
 * stack trace.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function eventPath(eventId: string): string {
  return `/app/dates/${encodeURIComponent(eventId)}`;
}

function fail(eventId: string | null, code: string): never {
  const base = eventId ? eventPath(eventId) : "/app/dates";
  redirect(`${base}?google=error&code=${encodeURIComponent(code)}`);
}

function done(eventId: string, code: string): never {
  redirect(`${eventPath(eventId)}?google=ok&code=${encodeURIComponent(code)}`);
}

function codeOf(error: unknown): string {
  if (error instanceof GoogleConnectionError) return error.code;
  return "failed";
}

async function authorize(): Promise<{ userId: string } | { failure: string }> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { failure: blocked };
  if (!(await hasDatesAccess(user))) return { failure: "forbidden" };
  return { userId: user.id };
}

/** Selects (or changes the calendar of) the caller's Google sync for one event. */
export async function syncGoogleEventAction(formData: FormData): Promise<void> {
  const gate = await authorize();
  const eventId = text(formData, "event") ?? null;
  if ("failure" in gate) fail(eventId, gate.failure);
  if (!eventId || !UUID.test(eventId)) fail(null, "not_found");
  const rawCalendar = text(formData, "calendarId")?.trim();
  const { settingsDeps } = await getInfra();
  const runtime = await createGoogleRuntime({
    db: settingsDeps.db,
    encryption: settingsDeps.encryption,
    withTransaction: runInTransaction,
  });
  if (!runtime) fail(eventId, "not_configured");
  try {
    await selectGoogleEvent(
      runtime.deps,
      gate.userId,
      eventId,
      rawCalendar && rawCalendar.length > 0 ? rawCalendar : undefined,
    );
  } catch (error) {
    fail(eventId, codeOf(error));
  }
  done(eventId, "google_synced");
}

/** Removes only the caller's Google selection/copy for one event. */
export async function unselectGoogleEventAction(formData: FormData): Promise<void> {
  const gate = await authorize();
  const eventId = text(formData, "event") ?? null;
  if ("failure" in gate) fail(eventId, gate.failure);
  if (!eventId || !UUID.test(eventId)) fail(null, "not_found");
  const { settingsDeps } = await getInfra();
  const runtime = await createGoogleRuntime({
    db: settingsDeps.db,
    encryption: settingsDeps.encryption,
    withTransaction: runInTransaction,
  });
  const store = createPostgresGoogleStore({
    db: settingsDeps.db,
    withTransaction: runInTransaction,
  });
  const deps = runtime?.deps ?? {
    store,
    encryption: settingsDeps.encryption,
    port: createOfflineGooglePort(),
    clientId: "",
    clientSecret: "",
  };
  try {
    await unselectGoogleEvent(deps, gate.userId, eventId);
  } catch (error) {
    fail(eventId, codeOf(error));
  }
  done(eventId, "google_unselected");
}
