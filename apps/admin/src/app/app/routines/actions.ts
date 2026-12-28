"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import {
  deleteRoutineCase,
  leaveRoutineCase,
  pauseRoutineCase,
  resumeRoutineCase,
} from "@/lib/routines-cases";
import { hasRoutinesAccess, routinesCaseContext } from "@/lib/app/routines";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";
import { appendQuery, isUuid, safeReturnTo } from "@/lib/routines-form";
import {
  correctOccurrenceFromForm,
  createRoutineFromForm,
  dismissOccurrenceFromForm,
  resolveOccurrenceFromForm,
  snoozeOccurrenceFromForm,
  updateRoutineFromForm,
} from "@/lib/routines-operations";

/**
 * Server actions for the Routines screens of `/app` (spec §12.3).
 *
 * They are public POST endpoints, so each one resolves the cookie session,
 * applies the maintenance and write budget of the API door, checks the module
 * grant and reuses the same operation functions as the panel and the REST API.
 * Results and failures come back as `?ok=`/`?error=` codes on the route the
 * person was on (restricted to `/app/routines` paths).
 */

const TODAY = "/app/routines";

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function appReturn(formData: FormData, fallback: string): string {
  return safeReturnTo(text(formData, "return_to"), "/app/routines", fallback);
}

function actionError(error: unknown): string {
  return error instanceof RoutinesDomainError ? error.code : "failed";
}

async function authorize(): Promise<
  | { ok: true; userId: string }
  | { ok: false; error: "forbidden" | "maintenance" | "rate_limited" }
> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { ok: false, error: blocked };
  if (!(await hasRoutinesAccess(user))) return { ok: false, error: "forbidden" };
  return { ok: true, userId: user.id };
}

export async function createRoutineAction(formData: FormData): Promise<void> {
  const gate = await authorize();
  if (!gate.ok) redirect(`${TODAY}/new?error=${gate.error}`);
  const { cases } = await routinesCaseContext();
  const result = await createRoutineFromForm(cases, gate.userId, formData);
  if (!result.ok) redirect(`${TODAY}/new?error=${encodeURIComponent(result.error)}`);
  refresh();
  redirect(`${TODAY}/${encodeURIComponent(result.value.id)}?ok=created`);
}

export async function updateRoutineAction(formData: FormData): Promise<void> {
  const gate = await authorize();
  const routineId = text(formData, "routine");
  if (!gate.ok) redirect(`${TODAY}?error=${gate.error}`);
  if (!isUuid(routineId)) redirect(`${TODAY}?error=not_found`);
  const back = `${TODAY}/${encodeURIComponent(routineId)}/edit`;
  const { cases } = await routinesCaseContext();
  const result = await updateRoutineFromForm(cases, gate.userId, routineId, formData);
  if (!result.ok) redirect(appendQuery(back, "error", result.error));
  refresh();
  redirect(appendQuery(`${TODAY}/${encodeURIComponent(routineId)}`, "ok", "updated"));
}

export async function deleteRoutineAction(formData: FormData): Promise<void> {
  const gate = await authorize();
  if (!gate.ok) redirect(`${TODAY}?error=${gate.error}`);
  const routineId = text(formData, "routine");
  if (!isUuid(routineId)) redirect(`${TODAY}?error=not_found`);
  const back = appReturn(formData, TODAY);
  const { cases } = await routinesCaseContext();
  try {
    await deleteRoutineCase(cases, { userId: gate.userId, routineId });
  } catch (error) {
    redirect(appendQuery(back, "error", actionError(error)));
  }
  refresh();
  redirect(appendQuery(TODAY, "ok", "deleted"));
}

export async function leaveRoutineAction(formData: FormData): Promise<void> {
  const gate = await authorize();
  if (!gate.ok) redirect(`${TODAY}?error=${gate.error}`);
  const routineId = text(formData, "routine");
  if (!isUuid(routineId)) redirect(`${TODAY}?error=not_found`);
  const back = appReturn(formData, TODAY);
  const { cases } = await routinesCaseContext();
  try {
    await leaveRoutineCase(cases, { userId: gate.userId, routineId });
  } catch (error) {
    redirect(appendQuery(back, "error", actionError(error)));
  }
  refresh();
  redirect(appendQuery(TODAY, "ok", "left"));
}

async function togglePause(
  formData: FormData,
  run: typeof pauseRoutineCase,
  okCode: string,
): Promise<void> {
  const gate = await authorize();
  if (!gate.ok) redirect(`${TODAY}?error=${gate.error}`);
  const routineId = text(formData, "routine");
  if (!isUuid(routineId)) redirect(`${TODAY}?error=not_found`);
  const back = appReturn(formData, `${TODAY}/${encodeURIComponent(routineId)}`);
  const { cases } = await routinesCaseContext();
  try {
    await run(cases, { userId: gate.userId, routineId });
  } catch (error) {
    redirect(appendQuery(back, "error", actionError(error)));
  }
  refresh();
  redirect(appendQuery(back, "ok", okCode));
}

export async function pauseRoutineAction(formData: FormData): Promise<void> {
  await togglePause(formData, pauseRoutineCase, "paused");
}

export async function resumeRoutineAction(formData: FormData): Promise<void> {
  await togglePause(formData, resumeRoutineCase, "resumed");
}

async function occurrenceAction(
  formData: FormData,
  run: (
    cases: Awaited<ReturnType<typeof routinesCaseContext>>["cases"],
    userId: string,
    routineId: string,
    form: FormData,
  ) => Promise<{ ok: true; value: unknown } | { ok: false; error: string }>,
  okCode: string,
): Promise<void> {
  const gate = await authorize();
  if (!gate.ok) redirect(`${TODAY}?error=${gate.error}`);
  const routineId = text(formData, "routine");
  if (!isUuid(routineId)) redirect(`${TODAY}?error=not_found`);
  const back = appReturn(formData, TODAY);
  const { cases } = await routinesCaseContext();
  const result = await run(cases, gate.userId, routineId, formData);
  if (!result.ok) redirect(appendQuery(back, "error", result.error));
  refresh();
  redirect(appendQuery(back, "ok", okCode));
}

export async function resolveOccurrenceAction(formData: FormData): Promise<void> {
  await occurrenceAction(formData, resolveOccurrenceFromForm, "marked");
}

export async function correctOccurrenceAction(formData: FormData): Promise<void> {
  await occurrenceAction(formData, correctOccurrenceFromForm, "corrected");
}

export async function snoozeOccurrenceAction(formData: FormData): Promise<void> {
  await occurrenceAction(formData, snoozeOccurrenceFromForm, "snoozed");
}

export async function dismissOccurrenceAction(formData: FormData): Promise<void> {
  await occurrenceAction(formData, dismissOccurrenceFromForm, "dismissed");
}
