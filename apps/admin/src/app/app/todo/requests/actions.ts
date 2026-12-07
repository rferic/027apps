"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { acceptTodoRequest, denyTodoRequest, requestTodoTask } from "@/lib/app/todo";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";

/**
 * Server actions for NotNow's requests. They are public POST endpoints, so each
 * one resolves the cookie session again and validates its id; the use case
 * re-checks membership and who may answer. Accepting hands the task over in the
 * same transaction that resolves the request, and denying never moves it.
 */

export type RequestFailure =
  | "failed"
  | "expired"
  | "not_assignee"
  | "unavailable"
  | "exists"
  | "maintenance"
  | "rate_limited";

export interface RequestState {
  status: "idle" | "success" | "error";
  failure?: RequestFailure;
}

function text(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/** The domain's failure as the copy the inbox knows how to show. */
function failureOf(error: unknown): RequestFailure {
  if (error instanceof TodoDomainError) {
    if (error.code === "request_expired") return "expired";
    if (error.code === "not_assignee") return "not_assignee";
    if (error.code === "request_exists") return "exists";
    if (error.code === "already_assigned" || error.code === "task_done" || error.code === "task_pending") {
      return "unavailable";
    }
  }
  return "failed";
}

/** Asks the current holder for a task; one open request per task. */
export async function requestTaskAction(
  _previous: RequestState,
  formData: FormData,
): Promise<RequestState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const taskId = z.uuid().safeParse(text(formData, "task"));
  if (!taskId.success) return { status: "error", failure: "failed" };
  try {
    await requestTodoTask(user, taskId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** The holder accepts: the task becomes the requester's in the same write. */
export async function acceptRequestAction(
  _previous: RequestState,
  formData: FormData,
): Promise<RequestState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const requestId = z.uuid().safeParse(text(formData, "request"));
  if (!requestId.success) return { status: "error", failure: "failed" };
  try {
    await acceptTodoRequest(user, requestId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** The holder denies: the request resolves and the task keeps its holder. */
export async function denyRequestAction(
  _previous: RequestState,
  formData: FormData,
): Promise<RequestState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const requestId = z.uuid().safeParse(text(formData, "request"));
  if (!requestId.success) return { status: "error", failure: "failed" };
  try {
    await denyTodoRequest(user, requestId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}
