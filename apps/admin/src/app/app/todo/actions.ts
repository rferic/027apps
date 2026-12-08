"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import type { TodoTask } from "@027apps/todo/domain/types.js";
import type { PanelUser } from "@/lib/panel-guard";
import {
  addTodoMember,
  claimTodoTask,
  completeTodoTask,
  createTodoList,
  createTodoTask,
  deleteTodoGroup,
  deleteTodoTask,
  leaveTodoGroup,
  releaseTodoTask,
  removeTodoMember,
  reopenTodoTask,
  searchTodoCandidates,
  updateTodoGroup,
  updateTodoTask,
} from "@/lib/app/todo";
import type { MemberCandidate } from "@027apps/todo/domain/groups.js";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";

/**
 * Server actions for the app's NotNow screens. They are public POST endpoints,
 * so each one resolves the cookie session again and validates its fields; the
 * domain re-checks membership and who may touch a task. The browser never calls
 * `/api/v1`: this is the same use-case layer the endpoint uses.
 */

export type TaskFailure = "failed" | "conflict" | "season_closed" | "maintenance" | "rate_limited";

export interface TaskState {
  status: "idle" | "success" | "error";
  failure?: TaskFailure;
}

export interface ListState {
  status: "idle" | "success" | "error";
}

/** A list's settings fail for reasons the sheet names, not a bare "error". */
export type GroupFailure =
  | "failed"
  | "maintenance"
  | "rate_limited"
  | "not_allowed"
  | "last_owner";

export interface GroupState {
  status: "idle" | "success" | "error";
  failure?: GroupFailure;
}

/** The domain's refusal as the settings copy knows how to show it. */
function groupFailureOf(error: unknown): GroupFailure {
  if (error instanceof TodoDomainError) {
    if (error.code === "last_owner") return "last_owner";
    if (error.code === "forbidden" || error.code === "not_found") return "not_allowed";
  }
  return "failed";
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const taskFields = z
  .object({
    title: z.string().trim().min(1).max(120),
    notes: z.string().max(2000).nullable(),
    power: z.number().int().min(1).max(5).nullable(),
    assignee: z.uuid().nullable(),
    keep_assignee: z.boolean(),
    recurrence: z.enum(["none", "daily", "weekly", "monthly", "yearly"]),
    repeat_until: z.iso.date().nullable(),
    planned_on: z.iso.date().nullable(),
    planned_time: z.string().regex(TIME).nullable(),
    due_on: z.iso.date().nullable(),
    due_time: z.string().regex(TIME).nullable(),
  })
  .superRefine((value, ctx) => {
    // A time never outlives its day: the domain refuses it too, but naming the
    // field here keeps the failure in the form instead of the error boundary.
    if (value.planned_time !== null && value.planned_on === null) {
      ctx.addIssue({
        code: "custom",
        path: ["planned_time"],
        message: "a planned time needs its day",
      });
    }
    if (value.due_time !== null && value.due_on === null) {
      ctx.addIssue({ code: "custom", path: ["due_time"], message: "a due time needs its day" });
    }
  });

function text(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/** The power pills send a numeral or nothing: `null` means "no power". */
function powerField(formData: FormData): number | null {
  const value = text(formData, "power");
  if (value === null) return null;
  const power = Number(value);
  return Number.isInteger(power) ? power : Number.NaN;
}

function checked(formData: FormData, name: string): boolean {
  return formData.get(name) === "on";
}

/** The domain's failure as the copy the form knows how to show. */
function failureOf(error: unknown): TaskFailure {
  if (error instanceof TodoDomainError) {
    if (error.code === "season_closed") return "season_closed";
    if (
      error.code === "already_assigned" ||
      error.code === "task_done" ||
      error.code === "task_pending"
    ) {
      return "conflict";
    }
  }
  return "failed";
}

type ParsedTask = {
  taskId: string | null;
  groupId: string | null;
  values: z.infer<typeof taskFields>;
};

function parseTask(formData: FormData): ParsedTask | null {
  const taskId = text(formData, "task");
  const groupId = text(formData, "group");
  if (taskId !== null && !z.uuid().safeParse(taskId).success) return null;
  if (groupId !== null && !z.uuid().safeParse(groupId).success) return null;

  const parsed = taskFields.safeParse({
    title: text(formData, "title") ?? "",
    notes: text(formData, "notes"),
    power: powerField(formData),
    assignee: text(formData, "assignee"),
    keep_assignee: checked(formData, "keep_assignee"),
    recurrence: text(formData, "recurrence") ?? "none",
    repeat_until: text(formData, "repeat_until"),
    planned_on: text(formData, "planned_on"),
    planned_time: text(formData, "planned_time"),
    due_on: text(formData, "due_on"),
    due_time: text(formData, "due_time"),
  });
  if (!parsed.success) return null;
  return { taskId, groupId, values: parsed.data };
}

/**
 * Creates a task in a list or edits one already held. A periodic task carries
 * its end date and no days; a one-off one carries its planned and due days.
 * Both are what the server stores, so the Android app reads the same deadline.
 */
export async function saveTaskAction(
  _previous: TaskState,
  formData: FormData,
): Promise<TaskState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const parsed = parseTask(formData);
  if (!parsed) return { status: "error", failure: "failed" };
  return parsed.taskId === null ? createFromForm(user, parsed) : updateFromForm(user, parsed);
}

async function createFromForm(
  user: PanelUser,
  parsed: ParsedTask,
): Promise<TaskState> {
  const { values } = parsed;
  const oneOff = values.recurrence === "none";
  if (parsed.groupId === null) return { status: "error", failure: "failed" };
  let created: TodoTask;
  try {
    created = await createTodoTask(user, parsed.groupId, {
      title: values.title,
      ...(values.notes === null ? {} : { notes: values.notes }),
      power: values.power,
      assigneeId: values.assignee,
      keepAssignee: oneOff ? false : values.keep_assignee,
      recurrence: values.recurrence,
      repeatUntil: oneOff ? null : values.repeat_until,
      plannedOn: oneOff ? values.planned_on : null,
      plannedTime: oneOff ? values.planned_time : null,
      dueOn: oneOff ? values.due_on : null,
      dueTime: oneOff ? values.due_time : null,
    });
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  redirect(`/app/todo/${created.id}`);
}

async function updateFromForm(
  user: PanelUser,
  parsed: ParsedTask,
): Promise<TaskState> {
  const { values } = parsed;
  const oneOff = values.recurrence === "none";
  if (parsed.taskId === null) return { status: "error", failure: "failed" };
  try {
    await updateTodoTask(user, parsed.taskId, {
      title: values.title,
      notes: values.notes,
      power: values.power,
      repeatUntil: oneOff ? null : values.repeat_until,
      plannedOn: oneOff ? values.planned_on : null,
      plannedTime: oneOff ? values.planned_time : null,
      dueOn: oneOff ? values.due_on : null,
      dueTime: oneOff ? values.due_time : null,
    });
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** Takes a free task: the domain's conditional update is the race guard. */
export async function claimTaskAction(
  _previous: TaskState,
  formData: FormData,
): Promise<TaskState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const taskId = z.uuid().safeParse(text(formData, "task"));
  if (!taskId.success) return { status: "error", failure: "failed" };
  try {
    await claimTodoTask(user, taskId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/**
 * Completing records the occurrence of the open period. It creates no next
 * task: a daily task returns through the period job, not through a duplicate.
 */
export async function completeTaskAction(
  _previous: TaskState,
  formData: FormData,
): Promise<TaskState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const taskId = z.uuid().safeParse(text(formData, "task"));
  if (!taskId.success) return { status: "error", failure: "failed" };
  try {
    await completeTodoTask(user, taskId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** Undo: only the holder, and only while the completion's season is open. */
export async function reopenTaskAction(
  _previous: TaskState,
  formData: FormData,
): Promise<TaskState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const taskId = z.uuid().safeParse(text(formData, "task"));
  if (!taskId.success) return { status: "error", failure: "failed" };
  try {
    await reopenTodoTask(user, taskId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** The holder gives a pending task back; it becomes free for anybody. */
export async function releaseTaskAction(
  _previous: TaskState,
  formData: FormData,
): Promise<TaskState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const taskId = z.uuid().safeParse(text(formData, "task"));
  if (!taskId.success) return { status: "error", failure: "failed" };
  try {
    await releaseTodoTask(user, taskId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/**
 * Deletes a task. A delete from the task's own page returns to its list, so the
 * back button never lands on a task that no longer exists; a delete from the
 * list only refreshes it.
 */
export async function deleteTaskAction(
  _previous: TaskState,
  formData: FormData,
): Promise<TaskState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const taskId = z.uuid().safeParse(text(formData, "task"));
  if (!taskId.success) return { status: "error", failure: "failed" };
  try {
    await deleteTodoTask(user, taskId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  const group = z.uuid().safeParse(text(formData, "group"));
  if (group.success) redirect(`/app/todo/groups/${group.data}`);
  refresh();
  return { status: "success" };
}

/** A list is a group: its name and whether it plays the power game. */
export async function createListAction(
  _previous: ListState,
  formData: FormData,
): Promise<ListState> {
  const user = await requireAppSession();
  if (await appWriteBlock(user.id)) return { status: "error" };
  const name = z.string().trim().min(1).max(60).safeParse(text(formData, "name"));
  if (!name.success) return { status: "error" };
  const power = checked(formData, "power_enabled");
  const period = z
    .enum(["infinite", "weekly", "monthly", "yearly"])
    .safeParse(text(formData, "power_period") ?? "infinite");
  if (!period.success) return { status: "error" };
  try {
    await createTodoList(user, {
      name: name.data,
      powerEnabled: power,
      powerPeriod: period.data,
    });
  } catch {
    return { status: "error" };
  }
  refresh();
  return { status: "success" };
}

/**
 * The owner's settings: the name, the power switch and its period. A member
 * who is not the owner is refused by the domain, not by this action.
 */
export async function updateGroupAction(
  _previous: GroupState,
  formData: FormData,
): Promise<GroupState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const groupId = z.uuid().safeParse(text(formData, "group"));
  const name = z.string().trim().min(1).max(120).safeParse(text(formData, "name"));
  const period = z
    .enum(["infinite", "weekly", "monthly", "yearly"])
    .safeParse(text(formData, "power_period") ?? "infinite");
  if (!groupId.success || !name.success || !period.success) {
    return { status: "error", failure: "failed" };
  }
  try {
    await updateTodoGroup(user, groupId.data, {
      name: name.data,
      powerEnabled: checked(formData, "power_enabled"),
      powerPeriod: period.data,
    });
  } catch (error) {
    return { status: "error", failure: groupFailureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** Drops the whole list and returns to the module's door. */
export async function deleteGroupAction(
  _previous: GroupState,
  formData: FormData,
): Promise<GroupState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const groupId = z.uuid().safeParse(text(formData, "group"));
  if (!groupId.success) return { status: "error", failure: "failed" };
  try {
    await deleteTodoGroup(user, groupId.data);
  } catch (error) {
    return { status: "error", failure: groupFailureOf(error) };
  }
  redirect("/app/todo");
}

/** A member leaves; the owner cannot, until the list is handed over. */
export async function leaveGroupAction(
  _previous: GroupState,
  formData: FormData,
): Promise<GroupState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const groupId = z.uuid().safeParse(text(formData, "group"));
  if (!groupId.success) return { status: "error", failure: "failed" };
  try {
    await leaveTodoGroup(user, groupId.data);
  } catch (error) {
    return { status: "error", failure: groupFailureOf(error) };
  }
  redirect("/app/todo");
}

/** The owner adds a member chosen from the name search. */
export async function addMemberAction(
  _previous: GroupState,
  formData: FormData,
): Promise<GroupState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const groupId = z.uuid().safeParse(text(formData, "group"));
  const userId = z.uuid().safeParse(text(formData, "user"));
  if (!groupId.success || !userId.success) return { status: "error", failure: "failed" };
  try {
    await addTodoMember(user, groupId.data, userId.data);
  } catch (error) {
    return { status: "error", failure: groupFailureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** The owner removes a member; their pending tasks go back to the list. */
export async function removeMemberAction(
  _previous: GroupState,
  formData: FormData,
): Promise<GroupState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const groupId = z.uuid().safeParse(text(formData, "group"));
  const userId = z.uuid().safeParse(text(formData, "user"));
  if (!groupId.success || !userId.success) return { status: "error", failure: "failed" };
  try {
    await removeTodoMember(user, groupId.data, userId.data);
  } catch (error) {
    return { status: "error", failure: groupFailureOf(error) };
  }
  refresh();
  return { status: "success" };
}

export type CandidateResult =
  | { status: "ok"; candidates: MemberCandidate[] }
  | { status: "invalid" }
  | { status: "denied" }
  | { status: "failed" };

/**
 * The owner's people picker. It is read-only, so it skips the write guard; the
 * domain still requires the caller to own the list, and a two-letter minimum
 * keeps the search from exporting the instance's people one letter at a time.
 */
export async function searchCandidatesAction(
  groupId: string,
  query: string,
): Promise<CandidateResult> {
  const user = await requireAppSession();
  const id = z.uuid().safeParse(groupId);
  if (!id.success || query.trim().length < 2) return { status: "invalid" };
  try {
    return { status: "ok", candidates: await searchTodoCandidates(user, id.data, query) };
  } catch (error) {
    if (error instanceof TodoDomainError && error.code === "validation_failed") {
      return { status: "invalid" };
    }
    if (
      error instanceof TodoDomainError &&
      (error.code === "forbidden" || error.code === "not_found")
    ) {
      return { status: "denied" };
    }
    return { status: "failed" };
  }
}
