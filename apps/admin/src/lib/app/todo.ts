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
import { reopenTask } from "@027apps/todo/domain/requests.js";
import {
  claimTask,
  completeTask,
  createTask,
  getTask,
  listMyTasks,
  listOccurrences,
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

/** The module's dependencies plus the instance default power, read per call. */
async function todoDeps(): Promise<TodoDeps> {
  const { settingsDeps } = await getInfra();
  const { rows } = await settingsDeps.db.query(
    "select value from public.settings where key = 'todo.default_power'",
  );
  const power = rows[0]?.value;
  return {
    db: settingsDeps.db,
    withTransaction: runInTransaction,
    ...(typeof power === "number" ? { defaultPower: power } : {}),
  };
}

/** The caller's lists (groups) in their own order, with their counts. */
export async function loadTodoLists(user: PanelUser): Promise<GroupSummary[]> {
  return listGroups(await todoDeps(), todoCaller(user));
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
