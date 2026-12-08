import type { McpToolRegistry } from "@027apps/core/mcp/types.js";
import {
  addMemberSchema,
  createGroupSchema,
  createTaskSchema,
  reorderGroupsSchema,
  requestQuerySchema,
  taskQuerySchema,
  updateGroupSchema,
  updateTaskSchema,
} from "@027apps/todo/domain/schemas.js";
import { z } from "zod";
import { runTodoCase, todoId, todoSeasonNumber } from "@/lib/todo";
import {
  acceptRequestCase,
  addMemberCase,
  claimTaskCase,
  closeSeasonCase,
  completeTaskCase,
  createGroupCase,
  createTaskCase,
  deleteGroupCase,
  deleteTaskCase,
  denyRequestCase,
  getGroupCase,
  getSeasonCase,
  getTaskCase,
  leaveGroupCase,
  listGroupsCase,
  listMembersCase,
  listMyTasksCase,
  listRequestsCase,
  listSeasonsCase,
  listTasksCase,
  memberCandidatesCase,
  powerBoardCase,
  releaseTaskCase,
  removeMemberCase,
  reopenTaskCase,
  reorderGroupsCase,
  requestTaskCase,
  updateGroupCase,
  updateTaskCase,
  type GroupBody,
  type GroupId,
  type GroupPatch,
  type IdempotencyKey,
  type RequestId,
  type TaskBody,
  type TaskId,
  type TaskPatch,
  type TaskQuery,
  type UserId,
} from "@/lib/todo-cases";

/**
 * NotNow's MCP tools, keyed by the name `packages/todo/manifest.json` declares
 * in `mcp_tools`. The registry never repeats the name, kind, description or
 * scopes: the manifest stays the single source of truth.
 *
 * Each entry calls the same function the REST route calls (`@/lib/todo-cases`),
 * so a change to a route is a change to its tool. `schema` is the route's own
 * zod, imported here (never copied); only the path ids the URL carried are
 * composed on top of it.
 */

const noArgs = z.object({}).strict().default({});
const groupId = z.object({ group_id: todoId }).strict();
const taskId = z.object({ task_id: todoId }).strict();
const requestId = z.object({ request_id: todoId }).strict();
const memberIds = z.object({ group_id: todoId, user_id: todoId }).strict();
const seasonId = z.object({ group_id: todoId, number: todoSeasonNumber }).strict();
const candidateArgs = z.object({ group_id: todoId, q: z.string().default("") }).strict();
const completeTaskArgs = z.object({ task_id: todoId, idempotency_key: z.string() }).strict();

/**
 * The REST route receives path ids in the URL and the body in the payload; an
 * MCP call receives both in `arguments`. This composes the route's zod (its
 * fields, strictness and refinements intact) with the id fields, and re-validates
 * the body subset so whole-object rules such as "nothing to update" still fire
 * exactly as they do at the door.
 */
function withIds<S extends z.ZodObject<z.ZodRawShape>>(
  body: S,
  ids: z.ZodRawShape,
): z.ZodType<z.output<S> & Record<string, unknown>> {
  const bodyKeys = Object.keys(body.shape);
  const composed = z.object({ ...ids, ...body.shape }).strict();
  return composed.superRefine((value, ctx) => {
    const only: Record<string, unknown> = {};
    for (const key of bodyKeys) {
      const field = (value as Record<string, unknown>)[key];
      // A field left out is absent, not `undefined`: otherwise an empty patch
      // would satisfy "nothing to update" just by listing every body key.
      if (field !== undefined) only[key] = field;
    }
    const parsed = body.safeParse(only);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
      }
    }
  }) as unknown as z.ZodType<z.output<S> & Record<string, unknown>>;
}

const updateGroupArgs = withIds(updateGroupSchema, { group_id: todoId });
const addMemberArgs = withIds(addMemberSchema, { group_id: todoId });
const createTaskArgs = withIds(createTaskSchema, {
  group_id: todoId,
  idempotency_key: z.string(),
});
const updateTaskArgs = withIds(updateTaskSchema, { task_id: todoId });
const listTasksArgs = withIds(taskQuerySchema, { group_id: todoId });

export const notnowToolRegistry: McpToolRegistry = {
  notnow_list_groups: {
    schema: noArgs,
    run: (_args, { caller }) => runTodoCase(caller, {}, listGroupsCase),
  },
  notnow_create_group: {
    schema: createGroupSchema,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => createGroupCase(deps, args as GroupBody)),
  },
  notnow_get_group: {
    schema: groupId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => getGroupCase(deps, args as GroupId)),
  },
  notnow_update_group: {
    schema: updateGroupArgs,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => updateGroupCase(deps, args as GroupPatch & GroupId)),
  },
  notnow_delete_group: {
    schema: groupId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => deleteGroupCase(deps, args as GroupId)),
  },
  notnow_reorder_groups: {
    schema: reorderGroupsSchema,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) =>
        reorderGroupsCase(deps, args as { group_ids: string[] }),
      ),
  },
  notnow_list_members: {
    schema: groupId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => listMembersCase(deps, args as GroupId)),
  },
  notnow_add_member: {
    schema: addMemberArgs,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => addMemberCase(deps, args as GroupId & UserId)),
  },
  notnow_remove_member: {
    schema: memberIds,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => removeMemberCase(deps, args as GroupId & UserId)),
  },
  notnow_find_member_candidates: {
    schema: candidateArgs,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) =>
        memberCandidatesCase(deps, args as GroupId & { q: string }),
      ),
  },
  notnow_leave_group: {
    schema: groupId,
    run: async (args, { caller }) => {
      await runTodoCase(caller, {}, (deps) => leaveGroupCase(deps, args as GroupId));
      return {};
    },
  },
  notnow_list_tasks: {
    schema: listTasksArgs,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => listTasksCase(deps, args as GroupId & TaskQuery)),
  },
  notnow_create_task: {
    schema: createTaskArgs,
    run: (args, { caller }) =>
      runTodoCase(caller, { moduleSettings: true }, (deps) =>
        createTaskCase(deps, args as GroupId & IdempotencyKey & TaskBody),
      ),
  },
  notnow_get_task: {
    schema: taskId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => getTaskCase(deps, args as TaskId)),
  },
  notnow_update_task: {
    schema: updateTaskArgs,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => updateTaskCase(deps, args as TaskPatch & TaskId)),
  },
  notnow_delete_task: {
    schema: taskId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => deleteTaskCase(deps, args as TaskId)),
  },
  notnow_claim_task: {
    schema: taskId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => claimTaskCase(deps, args as TaskId)),
  },
  notnow_release_task: {
    schema: taskId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => releaseTaskCase(deps, args as TaskId)),
  },
  notnow_complete_task: {
    schema: completeTaskArgs,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) =>
        completeTaskCase(deps, args as TaskId & IdempotencyKey),
      ),
  },
  notnow_reopen_task: {
    schema: taskId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => reopenTaskCase(deps, args as TaskId)),
  },
  notnow_request_task: {
    schema: completeTaskArgs,
    run: (args, { caller }) =>
      runTodoCase(caller, { moduleSettings: true }, (deps) =>
        requestTaskCase(deps, args as TaskId & IdempotencyKey),
      ),
  },
  notnow_list_my_tasks: {
    schema: noArgs,
    run: (_args, { caller }) => runTodoCase(caller, {}, listMyTasksCase),
  },
  notnow_list_requests: {
    schema: requestQuerySchema,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) =>
        listRequestsCase(deps, args as z.output<typeof requestQuerySchema>),
      ),
  },
  notnow_accept_request: {
    schema: requestId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => acceptRequestCase(deps, args as RequestId)),
  },
  notnow_deny_request: {
    schema: requestId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => denyRequestCase(deps, args as RequestId)),
  },
  notnow_get_power_board: {
    schema: groupId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => powerBoardCase(deps, args as GroupId)),
  },
  notnow_close_season: {
    schema: groupId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => closeSeasonCase(deps, args as GroupId)),
  },
  notnow_list_seasons: {
    schema: groupId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) => listSeasonsCase(deps, args as GroupId)),
  },
  notnow_get_season: {
    schema: seasonId,
    run: (args, { caller }) =>
      runTodoCase(caller, {}, (deps) =>
        getSeasonCase(deps, args as GroupId & { number: number }),
      ),
  },
};
