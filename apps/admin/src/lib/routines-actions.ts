"use server";

import { revalidatePath } from "next/cache";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import { redirect } from "next/navigation";
import {
  deleteRoutineCase,
  leaveRoutineCase,
  pauseRoutineCase,
  resumeRoutineCase,
} from "@/lib/routines-cases";
import { requirePanel } from "@/lib/panel-guard";
import { routinesCaseContext } from "@/lib/app/routines";
import {
  appendQuery,
  isUuid,
  safeReturnTo,
} from "@/lib/routines-form";
import {
  correctOccurrenceFromForm,
  createRoutineFromForm,
  dismissOccurrenceFromForm,
  resolveOccurrenceFromForm,
  snoozeOccurrenceFromForm,
  updateRoutineFromForm,
} from "@/lib/routines-operations";

/**
 * The panel's write actions for Routines (spec §12.1).
 *
 * Every action repeats the panel session gate — a server action is a public
 * endpoint — and then reuses the module's use cases through `routines-operations`,
 * the same zod edge and rules the REST API applies. A refusal becomes a code in
 * the URL, never a stack trace.
 */

const TODAY = "/panel/routines";
const ALL = "/panel/routines/all";

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function panelReturn(formData: FormData, fallback: string): string {
  return safeReturnTo(text(formData, "return_to"), "/panel/routines", fallback);
}

function actionError(error: unknown): string {
  return error instanceof RoutinesDomainError ? error.code : "failed";
}

function refreshPanel(): void {
  revalidatePath(TODAY);
  revalidatePath(ALL);
  revalidatePath("/panel");
}

/** Creates a routine and opens it; selected participants are added first. */
export async function createRoutineAction(formData: FormData): Promise<void> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${TODAY}?error=forbidden`);
  const { cases } = await routinesCaseContext();
  const result = await createRoutineFromForm(cases, gate.user.id, formData);
  if (!result.ok) redirect(`${TODAY}?new=1&error=${encodeURIComponent(result.error)}`);
  refreshPanel();
  redirect(`${TODAY}?routine=${encodeURIComponent(result.value.id)}&ok=created`);
}

/** Edits any participant's routine and syncs participants/preferences. */
export async function updateRoutineAction(formData: FormData): Promise<void> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${TODAY}?error=forbidden`);
  const routineId = text(formData, "routine");
  if (!isUuid(routineId)) redirect(`${TODAY}?error=not_found`);
  const back = `${TODAY}?routine=${encodeURIComponent(routineId)}&edit=1`;
  const { cases } = await routinesCaseContext();
  const result = await updateRoutineFromForm(cases, gate.user.id, routineId, formData);
  if (!result.ok) redirect(`${back}&error=${encodeURIComponent(result.error)}`);
  refreshPanel();
  redirect(`${TODAY}?routine=${encodeURIComponent(routineId)}&ok=updated`);
}

/** Deletes a routine for everyone (cascade with its history). */
export async function deleteRoutineAction(formData: FormData): Promise<void> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${TODAY}?error=forbidden`);
  const routineId = text(formData, "routine");
  if (!isUuid(routineId)) redirect(`${ALL}?error=not_found`);
  const back = panelReturn(formData, ALL);
  const { cases } = await routinesCaseContext();
  try {
    await deleteRoutineCase(cases, { userId: gate.user.id, routineId });
  } catch (error) {
    redirect(appendQuery(back, "error", actionError(error)));
  }
  refreshPanel();
  redirect(appendQuery(back, "ok", "deleted"));
}

/** A participant leaves the routine; the creator is refused by the domain. */
export async function leaveRoutineAction(formData: FormData): Promise<void> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${TODAY}?error=forbidden`);
  const routineId = text(formData, "routine");
  if (!isUuid(routineId)) redirect(`${ALL}?error=not_found`);
  const back = panelReturn(formData, ALL);
  const { cases } = await routinesCaseContext();
  try {
    await leaveRoutineCase(cases, { userId: gate.user.id, routineId });
  } catch (error) {
    redirect(appendQuery(back, "error", actionError(error)));
  }
  refreshPanel();
  redirect(appendQuery(back, "ok", "left"));
}

async function togglePause(
  formData: FormData,
  action: typeof pauseRoutineCase,
  okCode: string,
): Promise<void> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${TODAY}?error=forbidden`);
  const routineId = text(formData, "routine");
  if (!isUuid(routineId)) redirect(`${TODAY}?error=not_found`);
  const back = panelReturn(formData, `${TODAY}?routine=${encodeURIComponent(routineId)}`);
  const { cases } = await routinesCaseContext();
  try {
    await action(cases, { userId: gate.user.id, routineId });
  } catch (error) {
    redirect(appendQuery(back, "error", actionError(error)));
  }
  refreshPanel();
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
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${TODAY}?error=forbidden`);
  const routineId = text(formData, "routine");
  if (!isUuid(routineId)) redirect(`${TODAY}?error=not_found`);
  const back = panelReturn(formData, TODAY);
  const { cases } = await routinesCaseContext();
  const result = await run(cases, gate.user.id, routineId, formData);
  if (!result.ok) redirect(appendQuery(back, "error", result.error));
  refreshPanel();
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
