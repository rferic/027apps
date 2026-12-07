import { getInfra, runInTransaction } from "@/lib/api/door";
import type { PanelUser } from "@/lib/panel-guard";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import {
  createGroup,
  getGroup,
  listGroups,
  type Caller,
  type GroupSummary,
} from "@027apps/todo/domain/groups.js";
import {
  acceptRequest,
  denyRequest,
  listRequests,
  reopenTask,
  requestTask,
  type RequestView,
} from "@027apps/todo/domain/requests.js";
import {
  closeSeason,
  getSeason,
  listSeasons,
  powerBoard,
  type Board,
  type SeasonArchive,
} from "@027apps/todo/domain/power.js";
import {
  claimTask,
  completeTask,
  createTask,
  getTask,
  listMyTasks,
  listOccurrences,
  listTasks,
  updateTask,
  type MyTaskView,
  type OccurrenceView,
  type TaskView,
} from "@027apps/todo/domain/tasks.js";
import type { TodoDeps, TodoGroup } from "@027apps/todo/domain/types.js";

/**
 * Server-side data for the app's NotNow screens. It calls the module's use
 * cases with the same dependency provider the `/api/v1/todo` routes use, so the
 * browser never fetches the API and never holds a token in JavaScript.
 */

export function todoCaller(user: PanelUser): Caller {
  return { userId: user.id, role: user.role };
}

/** The module's dependencies plus the instance settings, read per call. */
async function todoDeps(): Promise<TodoDeps> {
  const { settingsDeps } = await getInfra();
  // The same two settings the `/api/v1/todo` door reads for the module: the
  // default power of a new task and how long a request stays open.
  const { rows } = await settingsDeps.db.query(
    `select key, value from public.settings
      where key in ('todo.request_ttl_hours', 'todo.default_power')`,
  );
  const value = (key: string) => rows.find((row) => row.key === key)?.value;
  const ttl = value("todo.request_ttl_hours");
  const power = value("todo.default_power");
  return {
    db: settingsDeps.db,
    withTransaction: runInTransaction,
    ...(typeof ttl === "number" ? { requestTtlHours: ttl } : {}),
    ...(typeof power === "number" ? { defaultPower: power } : {}),
  };
}

/** The caller's lists (groups) in their own order, with their counts. */
export async function loadTodoLists(user: PanelUser): Promise<GroupSummary[]> {
  return listGroups(await todoDeps(), todoCaller(user));
}

/**
 * Whether the caller belongs to the list, without reading its tasks. The live
 * channel uses it once per connection; `null` from the use case is a 404, the
 * same answer the screen gives.
 */
export async function canReadTodoList(user: PanelUser, groupId: string): Promise<boolean> {
  const deps = await todoDeps();
  try {
    await getGroup(deps, todoCaller(user), groupId);
    return true;
  } catch (error) {
    if (error instanceof TodoDomainError && error.code === "not_found") return false;
    throw error;
  }
}

/** The tasks assigned to the caller across every list, done included. */
export async function loadMyTasks(user: PanelUser): Promise<MyTaskView[]> {
  return listMyTasks(await todoDeps(), todoCaller(user));
}

export interface TodoTaskDetail {
  task: TaskView;
  group: TodoGroup;
  occurrences: OccurrenceView[];
}

/**
 * One task with its list and its history. `null` covers an unknown id, a task
 * of a list the caller does not belong to and a malformed id: the page answers
 * the same readable 404 for all of them.
 */
export async function loadTodoTaskDetail(
  user: PanelUser,
  taskId: string,
): Promise<TodoTaskDetail | null> {
  const deps = await todoDeps();
  const caller = todoCaller(user);
  let task: TaskView;
  try {
    task = await getTask(deps, caller, taskId);
  } catch (error) {
    if (error instanceof TodoDomainError && error.code === "not_found") return null;
    throw error;
  }
  const [group, occurrences] = await Promise.all([
    getGroup(deps, caller, task.groupId),
    listOccurrences(deps, caller, taskId),
  ]);
  return { task, group, occurrences };
}

/** The profile's timezone seeds a new list, never a value sent by the browser. */
async function profileTimezone(userId: string): Promise<string> {
  const { settingsDeps } = await getInfra();
  const { rows } = await settingsDeps.db.query(
    "select timezone from public.profiles where id = $1",
    [userId],
  );
  const timezone = rows[0]?.timezone;
  return typeof timezone === "string" && timezone.length > 0 ? timezone : "Europe/Madrid";
}

/** Creates a list with the power game off: powers are not part of this screen. */
export async function createTodoList(user: PanelUser, name: string): Promise<TodoGroup> {
  return createGroup(await todoDeps(), todoCaller(user), {
    name,
    timezone: await profileTimezone(user.id),
    powerEnabled: false,
  });
}

/** A new task lands free: claiming it is the next step, never an implicit assign. */
export async function createTodoTask(
  user: PanelUser,
  groupId: string,
  input: {
    title: string;
    notes?: string;
    recurrence: "none" | "daily" | "weekly" | "monthly" | "yearly";
    repeatUntil: string | null;
    plannedOn: string | null;
    plannedTime: string | null;
    dueOn: string | null;
    dueTime: string | null;
  },
): Promise<TaskView> {
  return createTask(await todoDeps(), todoCaller(user), groupId, {
    title: input.title,
    notes: input.notes,
    recurrence: input.recurrence,
    repeatUntil: input.repeatUntil,
    plannedOn: input.plannedOn,
    plannedTime: input.plannedTime,
    dueOn: input.dueOn,
    dueTime: input.dueTime,
  });
}

export async function updateTodoTask(
  user: PanelUser,
  taskId: string,
  patch: {
    title: string;
    notes: string | null;
    repeatUntil: string | null;
    plannedOn: string | null;
    plannedTime: string | null;
    dueOn: string | null;
    dueTime: string | null;
  },
): Promise<TaskView> {
  return updateTask(await todoDeps(), todoCaller(user), taskId, patch);
}

export async function claimTodoTask(user: PanelUser, taskId: string): Promise<TaskView> {
  return claimTask(await todoDeps(), todoCaller(user), taskId);
}

/**
 * Completing a task records its period and never creates the next one: a
 * periodic task comes back through `advancePeriod` when its period ends, so a
 * daily task completed from the web stays a single task.
 */
export async function completeTodoTask(user: PanelUser, taskId: string): Promise<TaskView> {
  return completeTask(await todoDeps(), todoCaller(user), taskId);
}

export async function reopenTodoTask(user: PanelUser, taskId: string): Promise<TaskView> {
  return reopenTask(await todoDeps(), todoCaller(user), taskId);
}

/**
 * The requests inbox, in the direction the screen asks for: `incoming` names
 * the ones aimed at the caller (open, answered or expired) and `outgoing` the
 * ones they asked. A non-member only ever sees the requests of their own
 * lists, because the use case joins the membership table.
 */
export async function loadTodoRequests(
  user: PanelUser,
  direction: "incoming" | "outgoing",
): Promise<RequestView[]> {
  return listRequests(await todoDeps(), todoCaller(user), direction);
}

/** Asks the holder for a task; the request expires on its own. */
export async function requestTodoTask(user: PanelUser, taskId: string): Promise<RequestView> {
  return requestTask(await todoDeps(), todoCaller(user), taskId);
}

/** Accepting reassigns the task inside the same transaction as the answer. */
export async function acceptTodoRequest(user: PanelUser, requestId: string): Promise<RequestView> {
  return acceptRequest(await todoDeps(), todoCaller(user), requestId);
}

/** Denying resolves the request and leaves the task with its holder. */
export async function denyTodoRequest(user: PanelUser, requestId: string): Promise<RequestView> {
  return denyRequest(await todoDeps(), todoCaller(user), requestId);
}

export interface TodoGroupDetail {
  group: TodoGroup;
  tasks: TaskView[];
}

/**
 * One list with its tasks, for the screen a request is asked from. `null`
 * covers an unknown id and a list the caller does not belong to: both answer
 * the same 404, so a foreign list is indistinguishable from a missing one.
 */
export async function loadTodoGroupDetail(
  user: PanelUser,
  groupId: string,
): Promise<TodoGroupDetail | null> {
  const deps = await todoDeps();
  const caller = todoCaller(user);
  try {
    const group = await getGroup(deps, caller, groupId);
    const page = await listTasks(deps, caller, groupId, { state: "all", limit: 100 });
    return { group, tasks: page.tasks };
  } catch (error) {
    if (error instanceof TodoDomainError && error.code === "not_found") return null;
    throw error;
  }
}

export interface TodoPowerView {
  group: TodoGroup;
  /** `null` while the list does not play the power game. */
  board: Board | null;
}

/**
 * The season in progress. A list with power off is not an error: it answers
 * with `board: null` so the screen explains it instead of showing a 500.
 */
export async function loadTodoPower(
  user: PanelUser,
  groupId: string,
): Promise<TodoPowerView | null> {
  const deps = await todoDeps();
  const caller = todoCaller(user);
  let group: TodoGroup;
  try {
    group = await getGroup(deps, caller, groupId);
  } catch (error) {
    if (error instanceof TodoDomainError && error.code === "not_found") return null;
    throw error;
  }
  if (!group.powerEnabled) return { group, board: null };
  return { group, board: await powerBoard(deps, caller, groupId) };
}

export interface TodoSeasonsView {
  group: TodoGroup;
  seasons: Omit<SeasonArchive, "rows">[];
}

/** Every season of the list, newest first. */
export async function loadTodoSeasons(
  user: PanelUser,
  groupId: string,
): Promise<TodoSeasonsView | null> {
  const deps = await todoDeps();
  const caller = todoCaller(user);
  try {
    const group = await getGroup(deps, caller, groupId);
    return { group, seasons: await listSeasons(deps, caller, groupId) };
  } catch (error) {
    if (error instanceof TodoDomainError && error.code === "not_found") return null;
    throw error;
  }
}

export interface TodoSeasonView {
  group: TodoGroup;
  season: SeasonArchive;
}

/** One archived season, with the ranking it was closed with. */
export async function loadTodoSeason(
  user: PanelUser,
  groupId: string,
  number: number,
): Promise<TodoSeasonView | null> {
  const deps = await todoDeps();
  const caller = todoCaller(user);
  try {
    const group = await getGroup(deps, caller, groupId);
    return { group, season: await getSeason(deps, caller, groupId, number) };
  } catch (error) {
    if (error instanceof TodoDomainError && error.code === "not_found") return null;
    throw error;
  }
}

/** Archives the season and starts the next one from zero, in one write. */
export async function closeTodoSeason(user: PanelUser, groupId: string): Promise<Board> {
  return closeSeason(await todoDeps(), todoCaller(user), groupId);
}
