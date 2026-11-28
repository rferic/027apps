"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getInfra } from "@/lib/api/door";
import { requirePanel } from "@/lib/panel-guard";
import {
  CATEGORY_COLORS,
  deleteCategory,
  saveCategory,
  type CategoryColor,
} from "@027apps/todo/domain/categories.js";
import { panelDeleteTask } from "@027apps/todo/domain/panel.js";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";

/**
 * The panel writes the catalog and deletes pending tasks (spec §4, §9). The
 * rest of the task cycle stays in the module's API: the panel does not grow a
 * second set of rules.
 *
 * Every action repeats the panel gate — an action is a public endpoint — and
 * turns a refusal into a code in the URL, never into a stack trace.
 */
const PAGE = "/panel/todo/categories";
const TASKS = "/panel/todo";

async function deps() {
  const { settingsDeps } = await getInfra();
  return { db: settingsDeps.db };
}

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function saveCategoryAction(formData: FormData): Promise<void> {
  const panel = await requirePanel("admin");
  if ("denied" in panel) redirect(`${PAGE}?error=forbidden`);

  const color = text(formData, "color") as CategoryColor;
  const id = text(formData, "id");
  const sortOrder = Number(text(formData, "sort_order"));
  if (!CATEGORY_COLORS.includes(color)) redirect(`${PAGE}?error=validation`);

  try {
    await saveCategory(await deps(), {
      ...(id ? { id } : {}),
      name: text(formData, "name"),
      emoji: text(formData, "emoji"),
      color,
      sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
    });
  } catch {
    redirect(`${PAGE}?error=conflict`);
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=saved`);
}

export async function deleteCategoryAction(formData: FormData): Promise<void> {
  const panel = await requirePanel("admin");
  if ("denied" in panel) redirect(`${PAGE}?error=forbidden`);
  try {
    await deleteCategory(await deps(), text(formData, "id"));
  } catch {
    redirect(`${PAGE}?error=not_found`);
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=deleted`);
}

/** The group and page the form was submitted from, so the list stays put. */
function taskLanding(formData: FormData): URLSearchParams {
  const params = new URLSearchParams();
  const group = text(formData, "group");
  const page = text(formData, "page");
  if (group) params.set("group", group);
  if (page && page !== "1") params.set("page", page);
  return params;
}

function taskHref(params: URLSearchParams, key: string, value: string): string {
  const copy = new URLSearchParams(params);
  copy.set(key, value);
  return `${TASKS}?${copy.toString()}`;
}

/**
 * Deletes a pending task from the panel (spec §9). The domain decides — pending
 * only, never a done one — and leaves its audit event; the action only turns
 * the outcome into a code on the list.
 */
export async function deleteTaskAction(formData: FormData): Promise<void> {
  const panel = await requirePanel("admin");
  if ("denied" in panel) redirect(`${TASKS}?error=forbidden`);
  const taskId = text(formData, "task");
  const landing = taskLanding(formData);
  if (!taskId) redirect(taskHref(landing, "error", "validation"));

  let failure: string | null = null;
  try {
    await panelDeleteTask(
      await deps(),
      { userId: panel.user.id, role: panel.user.role },
      taskId,
    );
  } catch (error) {
    failure = error instanceof TodoDomainError ? error.code : "failed";
  }
  // `redirect` throws; it has to run outside the try or the catch would eat it.
  if (failure) redirect(taskHref(landing, "error", failure));
  revalidatePath(TASKS);
  redirect(taskHref(landing, "ok", "deleted"));
}
