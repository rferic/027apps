import type { JsonValue } from "@027apps/core/api/types.js";
import {
  addMember,
  createGroup,
  deleteGroup,
  getGroup,
  leaveGroup,
  listGroups,
  listMembers,
  memberCandidates,
  removeMember,
  reorderGroups,
  updateGroup,
} from "@027apps/todo/domain/groups.js";
import { withIdempotency } from "@027apps/todo/domain/idempotency.js";
import {
  claimTask,
  completeTask,
  createTask,
  deleteTask,
  getTask,
  listMyTasks,
  listOccurrences,
  listTasks,
  releaseTask,
  updateTask,
} from "@027apps/todo/domain/tasks.js";
import {
  acceptRequest,
  denyRequest,
  listRequests,
  reopenTask,
  requestTask,
} from "@027apps/todo/domain/requests.js";
import { closeSeason, getSeason, listSeasons, powerBoard } from "@027apps/todo/domain/power.js";
import { requestQuerySchema, taskQuerySchema } from "@027apps/todo/domain/schemas.js";
import type { z } from "zod";
import { json, profileContext, type TodoCaseArgs } from "@/lib/todo";

/**
 * The NotNow use cases, once. Every REST route under
 * `apps/admin/src/app/api/v1/notnow/**` and every tool in the MCP registry call
 * these functions; neither reimplements the other. Input is REST-shaped (the
 * path ids plus the body or query the route already validated), so the mapping
 * from wire fields to the domain's camelCase lives here and nowhere else.
 */

export type GroupId = { group_id: string };
export type UserId = { user_id: string };
export type TaskId = { task_id: string };
export type RequestId = { request_id: string };
export type IdempotencyKey = { idempotency_key: string };
export type TaskQuery = z.output<typeof taskQuerySchema>;
export type RequestQuery = z.output<typeof requestQuerySchema>;

export interface GroupBody {
  name: string;
  timezone?: string;
  power_enabled?: boolean;
  power_period?: "infinite" | "weekly" | "monthly" | "yearly";
}

export interface GroupPatch {
  name?: string;
  timezone?: string;
  power_enabled?: boolean;
  power_period?: "infinite" | "weekly" | "monthly" | "yearly";
}

export interface TaskBody {
  title: string;
  notes?: string | null;
  power?: number | null;
  assignee_id?: string | null;
  planned_on?: string | null;
  planned_time?: string | null;
  due_on?: string | null;
  due_time?: string | null;
  recurrence?: "none" | "daily" | "weekly" | "monthly" | "yearly";
  repeat_until?: string | null;
  keep_assignee?: boolean;
}

export interface TaskPatch {
  title?: string;
  notes?: string | null;
  power?: number | null;
  planned_on?: string | null;
  planned_time?: string | null;
  due_on?: string | null;
  due_time?: string | null;
  repeat_until?: string | null;
}

export async function listGroupsCase({ todo, caller }: TodoCaseArgs): Promise<JsonValue> {
  return json({ groups: await listGroups(todo, caller) });
}

export async function createGroupCase(
  { todo, caller }: TodoCaseArgs,
  body: GroupBody,
): Promise<JsonValue> {
  // The caller's profile seeds the group; the body may override it.
  const { timezone } = await profileContext(todo, caller.userId);
  const group = await createGroup(todo, caller, {
    name: body.name,
    timezone: body.timezone ?? timezone,
    powerEnabled: body.power_enabled,
    powerPeriod: body.power_period,
  });
  return json({ group });
}

export async function getGroupCase(
  { todo, caller }: TodoCaseArgs,
  { group_id }: GroupId,
): Promise<JsonValue> {
  return json({
    group: await getGroup(todo, caller, group_id),
    members: await listMembers(todo, caller, group_id),
  });
}

export async function updateGroupCase(
  { todo, caller }: TodoCaseArgs,
  body: GroupPatch & GroupId,
): Promise<JsonValue> {
  return json({
    group: await updateGroup(todo, caller, body.group_id, {
      name: body.name,
      timezone: body.timezone,
      powerEnabled: body.power_enabled,
      powerPeriod: body.power_period,
    }),
  });
}

export async function deleteGroupCase(
  { todo, caller }: TodoCaseArgs,
  { group_id }: GroupId,
): Promise<JsonValue> {
  await deleteGroup(todo, caller, group_id);
  return json({ deleted: true });
}

export async function reorderGroupsCase(
  { todo, caller }: TodoCaseArgs,
  body: { group_ids: string[] },
): Promise<JsonValue> {
  return json({ groups: await reorderGroups(todo, caller, body.group_ids) });
}

export async function listMembersCase(
  { todo, caller }: TodoCaseArgs,
  { group_id }: GroupId,
): Promise<JsonValue> {
  return json({ members: await listMembers(todo, caller, group_id) });
}

export async function addMemberCase(
  { todo, caller }: TodoCaseArgs,
  input: GroupId & UserId,
): Promise<JsonValue> {
  return json({ members: await addMember(todo, caller, input.group_id, input.user_id) });
}

export async function removeMemberCase(
  { todo, caller }: TodoCaseArgs,
  input: GroupId & UserId,
): Promise<JsonValue> {
  return json({ members: await removeMember(todo, caller, input.group_id, input.user_id) });
}

export async function memberCandidatesCase(
  { todo, caller }: TodoCaseArgs,
  input: GroupId & { q: string },
): Promise<JsonValue> {
  return json({ candidates: await memberCandidates(todo, caller, input.group_id, input.q) });
}

export async function leaveGroupCase(
  { todo, caller }: TodoCaseArgs,
  { group_id }: GroupId,
): Promise<void> {
  await leaveGroup(todo, caller, group_id);
}

export async function listTasksCase(
  { todo, caller }: TodoCaseArgs,
  input: GroupId & TaskQuery,
): Promise<JsonValue> {
  const page = await listTasks(todo, caller, input.group_id, {
    state: input.state,
    mine: input.assignee === "me",
    overdue: input.overdue !== undefined,
    planned: input.planned !== undefined,
    limit: input.limit,
    cursor: input.cursor,
  });
  return json(page);
}

export async function createTaskCase(
  { todo, caller }: TodoCaseArgs,
  body: GroupId & IdempotencyKey & TaskBody,
): Promise<JsonValue> {
  const task = await withIdempotency(
    todo,
    caller,
    { key: body.idempotency_key, endpoint: `POST /groups/${body.group_id}/tasks` },
    (scoped) =>
      createTask(scoped, caller, body.group_id, {
        title: body.title,
        notes: body.notes ?? undefined,
        power: body.power ?? null,
        assigneeId: body.assignee_id ?? null,
        plannedOn: body.planned_on ?? null,
        plannedTime: body.planned_time ?? null,
        dueOn: body.due_on ?? null,
        dueTime: body.due_time ?? null,
        recurrence: body.recurrence,
        repeatUntil: body.repeat_until ?? null,
        keepAssignee: body.keep_assignee,
      }),
  );
  return json({ task });
}

export async function getTaskCase(
  { todo, caller }: TodoCaseArgs,
  { task_id }: TaskId,
): Promise<JsonValue> {
  return json({
    task: await getTask(todo, caller, task_id),
    occurrences: await listOccurrences(todo, caller, task_id),
  });
}

export async function updateTaskCase(
  { todo, caller }: TodoCaseArgs,
  body: TaskPatch & TaskId,
): Promise<JsonValue> {
  return json({
    task: await updateTask(todo, caller, body.task_id, {
      title: body.title,
      notes: body.notes === undefined ? undefined : body.notes,
      power: body.power === undefined ? undefined : body.power,
      plannedOn: body.planned_on === undefined ? undefined : body.planned_on,
      plannedTime: body.planned_time === undefined ? undefined : body.planned_time,
      dueOn: body.due_on === undefined ? undefined : body.due_on,
      dueTime: body.due_time === undefined ? undefined : body.due_time,
      repeatUntil: body.repeat_until === undefined ? undefined : body.repeat_until,
    }),
  });
}

export async function deleteTaskCase(
  { todo, caller }: TodoCaseArgs,
  { task_id }: TaskId,
): Promise<JsonValue> {
  await deleteTask(todo, caller, task_id);
  return json({ deleted: true });
}

export async function claimTaskCase(
  { todo, caller }: TodoCaseArgs,
  { task_id }: TaskId,
): Promise<JsonValue> {
  return json({ task: await claimTask(todo, caller, task_id) });
}

export async function releaseTaskCase(
  { todo, caller }: TodoCaseArgs,
  { task_id }: TaskId,
): Promise<JsonValue> {
  return json({ task: await releaseTask(todo, caller, task_id) });
}

export async function completeTaskCase(
  { todo, caller }: TodoCaseArgs,
  body: TaskId & IdempotencyKey,
): Promise<JsonValue> {
  const task = await withIdempotency(
    todo,
    caller,
    { key: body.idempotency_key, endpoint: `POST /tasks/${body.task_id}/complete` },
    (scoped) => completeTask(scoped, caller, body.task_id),
  );
  return json({ task });
}

export async function reopenTaskCase(
  { todo, caller }: TodoCaseArgs,
  { task_id }: TaskId,
): Promise<JsonValue> {
  return json({ task: await reopenTask(todo, caller, task_id) });
}

export async function requestTaskCase(
  { todo, caller }: TodoCaseArgs,
  body: TaskId & IdempotencyKey,
): Promise<JsonValue> {
  const request = await withIdempotency(
    todo,
    caller,
    { key: body.idempotency_key, endpoint: `POST /tasks/${body.task_id}/requests` },
    (scoped) => requestTask(scoped, caller, body.task_id),
  );
  return json({ request });
}

export async function listMyTasksCase({ todo, caller }: TodoCaseArgs): Promise<JsonValue> {
  return json({ tasks: await listMyTasks(todo, caller) });
}

export async function listRequestsCase(
  { todo, caller }: TodoCaseArgs,
  { direction }: RequestQuery,
): Promise<JsonValue> {
  return json({ requests: await listRequests(todo, caller, direction) });
}

export async function acceptRequestCase(
  { todo, caller }: TodoCaseArgs,
  { request_id }: RequestId,
): Promise<JsonValue> {
  return json({ request: await acceptRequest(todo, caller, request_id) });
}

export async function denyRequestCase(
  { todo, caller }: TodoCaseArgs,
  { request_id }: RequestId,
): Promise<JsonValue> {
  return json({ request: await denyRequest(todo, caller, request_id) });
}

export async function powerBoardCase(
  { todo, caller }: TodoCaseArgs,
  { group_id }: GroupId,
): Promise<JsonValue> {
  return json({ board: await powerBoard(todo, caller, group_id) });
}

export async function closeSeasonCase(
  { todo, caller }: TodoCaseArgs,
  { group_id }: GroupId,
): Promise<JsonValue> {
  return json({ board: await closeSeason(todo, caller, group_id) });
}

export async function listSeasonsCase(
  { todo, caller }: TodoCaseArgs,
  { group_id }: GroupId,
): Promise<JsonValue> {
  return json({ seasons: await listSeasons(todo, caller, group_id) });
}

export async function getSeasonCase(
  { todo, caller }: TodoCaseArgs,
  input: GroupId & { number: number },
): Promise<JsonValue> {
  return json({ season: await getSeason(todo, caller, input.group_id, input.number) });
}
