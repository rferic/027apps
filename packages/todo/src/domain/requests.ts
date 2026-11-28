import type { Caller } from "./groups";
import { getTask } from "./tasks";
import { TodoDomainError } from "./errors";
import { canRequestTask, canReopenTask } from "./permissions";
import { emitRequestCreated, emitRequestResolved, emitTaskAssigned } from "./events";
import { refund } from "./power";
import { localDate } from "./recurrence";
import type { TodoDeps } from "./types";

/**
 * Requests to take a task somebody else holds (spec §5.2) and undo (spec §5.4).
 *
 * One pending request per task, it expires on its own, and only the current
 * holder answers. Accepting moves the task in the same statement that resolves
 * the request, so two taps cannot hand it to two people.
 */

const REQUEST_COLUMNS = `r.id, r.group_id, r.task_id, r.requester_id, r.state,
  to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
  to_char(r.expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as expires_at,
  to_char(r.resolved_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as resolved_at,
  t.title as task_title, g.name as group_name, p.display_name as requester_name`;

/**
 * The inbox is read by a person, so it names the task, its group and who asks;
 * ids alone would render an empty row in the app. The task join never drops a
 * request: deleting a task cascades its requests away.
 */
const REQUEST_JOINS = `join module_todo.todo_tasks t on t.id = r.task_id
  join module_todo.todo_groups g on g.id = r.group_id
  left join public.profiles p on p.id = r.requester_id`;

export interface RequestView {
  id: string;
  groupId: string;
  taskId: string;
  requesterId: string | null;
  state: "pending" | "accepted" | "denied" | "expired";
  createdAt: string;
  expiresAt: string;
  resolvedAt: string | null;
  taskTitle: string;
  groupName: string;
  requesterName: string;
}

function toRequest(row: Record<string, unknown>): RequestView {
  const stamp = (value: unknown) => (value === null || value === undefined ? null : String(value));
  const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));
  return {
    id: String(row.id),
    groupId: String(row.group_id),
    taskId: String(row.task_id),
    requesterId: row.requester_id === null ? null : String(row.requester_id),
    state: row.state as RequestView["state"],
    createdAt: String(row.created_at),
    expiresAt: String(row.expires_at),
    resolvedAt: stamp(row.resolved_at),
    taskTitle: text(row.task_title),
    groupName: text(row.group_name),
    requesterName: text(row.requester_name),
  };
}

const DEFAULT_TTL_HOURS = 24;

/** One use case, one transaction when the caller can offer one. */
async function run<T>(deps: TodoDeps, fn: (db: TodoDeps["db"]) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

/** Ask the holder: 24 hours by default, one open request per task. */
export async function requestTask(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
): Promise<RequestView> {
  const { rows } = await deps.db.query(
    `select t.id, t.group_id, t.state, t.assignee_id, t.title, g.timezone
       from module_todo.todo_tasks t
       join module_todo.todo_groups g on g.id = t.group_id
       join module_todo.todo_group_members m
         on m.group_id = t.group_id and m.user_id = $2
      where t.id = $1`,
    [taskId, caller.userId],
  );
  if (!rows[0]) throw new TodoDomainError("not_found", "task not found");
  const task = {
    assigneeId: rows[0].assignee_id === null ? null : String(rows[0].assignee_id),
    state: rows[0].state as "pending" | "done",
  };
  if (!canRequestTask(caller.userId, task)) {
    throw new TodoDomainError(
      task.state === "done" ? "task_done" : "already_assigned",
      "only a pending task held by somebody else can be requested",
    );
  }
  const ttl = deps.requestTtlHours ?? DEFAULT_TTL_HOURS;
  const { rows: inserted } = await deps.db.query(
    `insert into module_todo.todo_requests (group_id, task_id, requester_id, expires_at)
     values ($1, $2, $3, now() + make_interval(hours => $4))
     returning id`,
    [String(rows[0].group_id), taskId, caller.userId, ttl],
  ).catch((error: { code?: string }) => {
    if (error.code === "23505") {
      throw new TodoDomainError("request_exists", "somebody already asked for it");
    }
    throw error;
  });
  const { rows: created } = await deps.db.query(
    `select ${REQUEST_COLUMNS} from module_todo.todo_requests r ${REQUEST_JOINS} where r.id = $1`,
    [String(inserted[0]!.id)],
  );
  const request = toRequest(created[0]!);
  await emitRequestCreated(deps, {
    groupId: request.groupId,
    actorId: caller.userId,
    holderId: String(rows[0].assignee_id),
    taskId,
    requestId: request.id,
    title: String(rows[0].title ?? ""),
  });
  return request;
}

export async function listRequests(
  deps: TodoDeps,
  caller: Caller,
  direction: "incoming" | "outgoing",
): Promise<RequestView[]> {
  const { rows } = await deps.db.query(
    direction === "outgoing"
      ? `select ${REQUEST_COLUMNS} from module_todo.todo_requests r ${REQUEST_JOINS}
          join module_todo.todo_group_members m
            on m.group_id = r.group_id and m.user_id = $1
          where r.requester_id = $1 order by r.created_at desc limit 100`
      : `select ${REQUEST_COLUMNS} from module_todo.todo_requests r ${REQUEST_JOINS}
          join module_todo.todo_group_members m
            on m.group_id = r.group_id and m.user_id = $1
          where r.requester_id <> $1
            and ((r.state = 'pending' and t.assignee_id = $1) or r.decided_by = $1)
          order by (r.state = 'pending') desc, r.created_at desc
          limit 100`,
    [caller.userId],
  );
  return rows.map(toRequest);
}

/**
 * The answer, its reassignment and both events are one write: a request never
 * ends accepted while the task kept its holder (or the other way round).
 */
async function answer(
  deps: TodoDeps,
  caller: Caller,
  requestId: string,
  accept: boolean,
): Promise<RequestView> {
  return run(deps, async (db) => {
    const scoped: TodoDeps = { ...deps, db };
    const { rows } = await db.query(
      `select ${REQUEST_COLUMNS}, t.assignee_id, t.state as task_state
         from module_todo.todo_requests r
         ${REQUEST_JOINS}
         join module_todo.todo_group_members m
           on m.group_id = r.group_id and m.user_id = $2
        where r.id = $1`,
      [requestId, caller.userId],
    );
    if (!rows[0]) throw new TodoDomainError("not_found", "request not found");
    // A request past its deadline is closed even if the hourly sweep has not
    // run yet: answering it would hand the task over after it stopped asking.
    const deadline = new Date(String(rows[0].expires_at));
    if (rows[0].state !== "pending" || deadline <= (deps.now?.() ?? new Date())) {
      throw new TodoDomainError("request_expired", "the request is no longer open");
    }
    if (rows[0].assignee_id !== caller.userId) {
      throw new TodoDomainError("not_assignee", "only the holder answers");
    }
    if (accept && rows[0].task_state !== "pending") {
      throw new TodoDomainError("task_done", "the task is already done");
    }

    const { rows: resolved } = await db.query(
      `update module_todo.todo_requests
          set state = $3, decided_by = $2, resolved_at = now()
        where id = $1 and state = 'pending'
        returning id`,
      [requestId, caller.userId, accept ? "accepted" : "denied"],
    );
    if (!resolved[0]) throw new TodoDomainError("request_expired", "the request is no longer open");

    if (accept) {
      // The update is the race guard: if the task was released and taken by
      // somebody else meanwhile, the request rolls back instead of overwriting.
      const { rows: moved } = await db.query(
        `update module_todo.todo_tasks
            set assignee_id = $2, updated_at = now()
          where id = $1 and state = 'pending' and assignee_id = $3
          returning id`,
        [String(rows[0].task_id), rows[0].requester_id, caller.userId],
      );
      if (!moved[0]) {
        throw new TodoDomainError("not_assignee", "the task changed hands meanwhile");
      }
      await emitTaskAssigned(scoped, {
        groupId: String(rows[0].group_id),
        actorId: caller.userId,
        assigneeId: String(rows[0].requester_id),
        taskId: String(rows[0].task_id),
        title: String(rows[0].task_title ?? ""),
      });
    }
    const { rows: answeredRows } = await db.query(
      `select ${REQUEST_COLUMNS} from module_todo.todo_requests r ${REQUEST_JOINS} where r.id = $1`,
      [requestId],
    );
    const answered = toRequest(answeredRows[0]!);
    if (rows[0].requester_id) {
      await emitRequestResolved(scoped, {
        groupId: answered.groupId,
        actorId: caller.userId,
        requesterId: String(rows[0].requester_id),
        taskId: answered.taskId,
        requestId: answered.id,
        title: answered.taskTitle,
        state: accept ? "accepted" : "denied",
      });
    }
    return answered;
  });
}

export async function acceptRequest(
  deps: TodoDeps,
  caller: Caller,
  requestId: string,
): Promise<RequestView> {
  return answer(deps, caller, requestId, true);
}

export async function denyRequest(
  deps: TodoDeps,
  caller: Caller,
  requestId: string,
): Promise<RequestView> {
  return answer(deps, caller, requestId, false);
}

/** The hourly job: requests past their deadline close themselves, with no push. */
export async function expireRequests(deps: TodoDeps, now = deps.now?.() ?? new Date()): Promise<number> {
  const { rows } = await deps.db.query(
    `update module_todo.todo_requests
        set state = 'expired', resolved_at = $1
      where state = 'pending' and expires_at <= $1
      returning id`,
    [now.toISOString()],
  );
  return rows.length;
}

/**
 * Undo (D13): only the holder, and only while the completion belongs to the
 * season that is still open. A closed season is history and is never rewritten.
 *
 * Both decisions read the completion, never the group's current settings: the
 * power can be switched off (or on) after the fact, and that must not turn an
 * awarded completion into a free undo or a free one into a refund.
 */
export async function reopenTask(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
): Promise<Awaited<ReturnType<typeof getTask>>> {
  await run(deps, async (db) => {
    const scoped: TodoDeps = { ...deps, db };
    const { rows } = await db.query(
      `select t.id, t.group_id, t.state, t.assignee_id, t.completed_at, t.recurrence, t.power,
              t.awarded_season,
              to_char(t.period_start, 'YYYY-MM-DD') as period_start,
              g.timezone
         from module_todo.todo_tasks t
         join module_todo.todo_groups g on g.id = t.group_id
         join module_todo.todo_group_members m
           on m.group_id = t.group_id and m.user_id = $2
        where t.id = $1`,
      [taskId, caller.userId],
    );
    if (!rows[0]) throw new TodoDomainError("not_found", "task not found");
    const task = {
      assigneeId: rows[0].assignee_id === null ? null : String(rows[0].assignee_id),
      state: rows[0].state as "pending" | "done",
    };
    if (!canReopenTask(caller.userId, task)) {
      throw new TodoDomainError("forbidden", "only the holder undoes a completed task");
    }

    // The season the completion fell in, from the season rows themselves. A
    // group that never played has no rows and therefore no closed season.
    if (rows[0].completed_at) {
      const completedOn = localDate(
        new Date(String(rows[0].completed_at)),
        String(rows[0].timezone),
      );
      const { rows: seasonRows } = await db.query(
        `select closed_on from module_todo.todo_seasons
          where group_id = $1 and started_on <= $2
          order by number desc
          limit 1`,
        [String(rows[0].group_id), completedOn],
      );
      if (seasonRows[0] && seasonRows[0].closed_on !== null) {
        throw new TodoDomainError("season_closed", "that season is closed");
      }
    }

    const { rows: updated } = await db.query(
      `update module_todo.todo_tasks
          set state = 'pending', completed_at = null, completed_by = null,
              awarded_season = null, updated_at = now()
        where id = $1 and state = 'done'
        returning id`,
      [taskId],
    );
    // Somebody undid it first: there is no award left to refund.
    if (!updated[0]) return;
    if (rows[0].recurrence !== "none" && rows[0].period_start) {
      await db.query(
        `delete from module_todo.todo_task_occurrences
          where task_id = $1 and period_start = $2`,
        [taskId, String(rows[0].period_start)],
      );
    }
    // Refund exactly the season the completion was credited to; nothing else.
    if (rows[0].awarded_season !== null) {
      await refund(
        scoped,
        String(rows[0].group_id),
        caller.userId,
        Number(rows[0].awarded_season),
        rows[0].power === null ? null : Number(rows[0].power),
      );
    }
  });
  // The route publishes the task, so it returns what every other write returns.
  return getTask(deps, caller, taskId);
}
