import { z, type ZodType } from "zod";
import type { McpTool, McpToolContext, McpToolRegistry } from "@027apps/core/mcp/types.js";
import {
  addMemberSchema,
  categoryNameSchema,
  categoryUpdateSchema,
  createGroupSchema,
  createMovementSchema,
  importCommitSchema,
  importPreviewSchema,
  linkMemberSchema,
  renameGroupSchema,
  reorderGroupsSchema,
} from "@027apps/owe-no/domain/requests.js";
import {
  acceptInvitationAction,
  addMemberView,
  balancesView,
  blockMemberAction,
  commitImportView,
  createCategoryView,
  createGroupView,
  createMovementView,
  declineInvitationAction,
  deleteMovementAction,
  getGroupView,
  importMappingView,
  importsView,
  leaveGroupAction,
  linkMemberAction,
  listCategoriesView,
  listGroupViews,
  listMembersView,
  listMovementsView,
  oweCall,
  previewImportView,
  removeMemberAction,
  renameGroupView,
  reorderGroupsView,
  settlementView,
  summaryView,
  unblockMemberAction,
  updateCategoryView,
  updateMovementAction,
} from "@/lib/owe-no-operations";

/**
 * OweNo's MCP tools, keyed by the name `packages/owe-no/manifest.json` declares
 * in `mcp_tools`. The registry never repeats the name, kind, description or
 * scopes: the manifest stays the single source of truth.
 *
 * Every entry runs the use case its REST route runs (`@/lib/owe-no-operations`),
 * so `tools/call` and `apps/admin/src/app/api/v1/oweno/**` cannot drift. Two
 * wire details differ because MCP has no URL and no per-call request:
 *
 * - the ids a route reads from its path are schema fields here (`group_id`,
 *   `member_id`, `movement_id`, `category_id`);
 * - `idempotency_key` is the `Idempotency-Key` header the two creating writes
 *   honour over REST, passed as an argument instead.
 *
 * The body fields are the route's own zod, imported and extended, never copied.
 * OweNo is user-scoped: an instance key (`027_svc_`) resolves to no user and
 * every tool answers `insufficient_scope`, exactly like REST; a delegated key
 * (`027_usr_`) is the one that works.
 */

/** A tool whose whole input is the route's body schema plus its path ids. */
function tool<T>(
  schema: ZodType<T>,
  run: (input: T, context: McpToolContext) => Promise<unknown>,
): McpTool {
  return {
    schema,
    // The server already validated with this exact schema before `run`; the cast
    // only restores the type the validation proved.
    run: async (args, context) => run(args as T, context),
  };
}

/** Writes that answer 204 over REST: MCP carries no status, so they confirm. */
const done = { ok: true } as const;

const noArgs = z.object({}).strict().default({});
const groupArgs = z.object({ group_id: z.uuid() }).strict();
const memberArgs = z.object({ group_id: z.uuid(), member_id: z.uuid() }).strict();
const movementArgs = z.object({ group_id: z.uuid(), movement_id: z.uuid() }).strict();
const memberMode = z.enum(["settle", "ghost"]).optional();

export const oweNoToolRegistry: McpToolRegistry = {
  /* groups */
  oweno_list_groups: tool(noArgs, async (_input, { caller }) =>
    listGroupViews(await oweCall(caller)),
  ),
  oweno_create_group: tool(createGroupSchema, async (body, { caller }) =>
    createGroupView(await oweCall(caller), body),
  ),
  oweno_get_group: tool(groupArgs, async ({ group_id }, { caller }) =>
    getGroupView(await oweCall(caller), group_id),
  ),
  oweno_rename_group: tool(renameGroupSchema.extend(groupArgs.shape), async (body, { caller }) =>
    renameGroupView(await oweCall(caller), body.group_id, body.name),
  ),
  oweno_reorder_groups: tool(reorderGroupsSchema, async (body, { caller }) =>
    reorderGroupsView(await oweCall(caller), body.group_ids),
  ),

  /* members */
  oweno_list_members: tool(groupArgs, async ({ group_id }, { caller }) =>
    listMembersView(await oweCall(caller), group_id),
  ),
  oweno_add_member: tool(addMemberSchema.extend(groupArgs.shape), async (body, { caller }) =>
    addMemberView(await oweCall(caller), body.group_id, body),
  ),
  oweno_remove_member: tool(
    memberArgs.extend({ mode: memberMode }),
    async ({ group_id, member_id, mode }, { caller }) => {
      await removeMemberAction(await oweCall(caller), group_id, member_id, mode);
      return done;
    },
  ),
  oweno_accept_invitation: tool(groupArgs, async ({ group_id }, { caller }) => {
    await acceptInvitationAction(await oweCall(caller), group_id);
    return done;
  }),
  oweno_decline_invitation: tool(groupArgs, async ({ group_id }, { caller }) => {
    await declineInvitationAction(await oweCall(caller), group_id);
    return done;
  }),
  oweno_block_member: tool(
    memberArgs.extend({ mode: memberMode }),
    async ({ group_id, member_id, mode }, { caller }) => {
      await blockMemberAction(await oweCall(caller), group_id, member_id, mode);
      return done;
    },
  ),
  oweno_unblock_member: tool(memberArgs, async ({ group_id, member_id }, { caller }) => {
    await unblockMemberAction(await oweCall(caller), group_id, member_id);
    return done;
  }),
  oweno_link_member: tool(
    linkMemberSchema.extend(memberArgs.shape),
    async ({ group_id, member_id, user_id }, { caller }) => {
      await linkMemberAction(await oweCall(caller), group_id, member_id, user_id);
      return done;
    },
  ),
  oweno_leave_group: tool(groupArgs, async ({ group_id }, { caller }) => {
    await leaveGroupAction(await oweCall(caller), group_id);
    return done;
  }),

  /* categories */
  oweno_list_categories: tool(groupArgs, async ({ group_id }, { caller }) =>
    listCategoriesView(await oweCall(caller), group_id),
  ),
  oweno_create_category: tool(
    categoryNameSchema.extend(groupArgs.shape),
    async ({ group_id, name }, { caller }) => createCategoryView(await oweCall(caller), group_id, name),
  ),
  oweno_update_category: tool(
    categoryUpdateSchema.extend(groupArgs.shape).extend({ category_id: z.uuid() }),
    async ({ group_id, category_id, name, archived }, { caller }) =>
      updateCategoryView(await oweCall(caller), group_id, category_id, {
        ...(name === undefined ? {} : { name }),
        ...(archived === undefined ? {} : { archived }),
      }),
  ),

  /* movements */
  oweno_list_movements: tool(
    groupArgs.extend({
      limit: z.number().int().positive().optional(),
      offset: z.number().int().min(0).optional(),
    }),
    async ({ group_id, limit, offset }, { caller }) =>
      listMovementsView(await oweCall(caller), group_id, {
        ...(limit === undefined ? {} : { limit }),
        ...(offset === undefined ? {} : { offset }),
      }),
  ),
  oweno_create_movement: tool(
    createMovementSchema.extend(groupArgs.shape).extend({
      idempotency_key: z.string().trim().min(1).max(200).optional(),
    }),
    async ({ idempotency_key, ...body }, { caller }) =>
      createMovementView(await oweCall(caller), body.group_id, body, idempotency_key),
  ),
  oweno_update_movement: tool(
    createMovementSchema.extend(movementArgs.shape),
    async ({ group_id, movement_id, ...body }, { caller }) => {
      await updateMovementAction(await oweCall(caller), group_id, movement_id, body);
      return done;
    },
  ),
  oweno_delete_movement: tool(movementArgs, async ({ group_id, movement_id }, { caller }) => {
    await deleteMovementAction(await oweCall(caller), group_id, movement_id);
    return done;
  }),

  /* balances and summary */
  oweno_get_balances: tool(groupArgs, async ({ group_id }, { caller }) =>
    balancesView(await oweCall(caller), group_id),
  ),
  oweno_get_settlement: tool(groupArgs, async ({ group_id }, { caller }) =>
    settlementView(await oweCall(caller), group_id),
  ),
  oweno_get_summary: tool(groupArgs, async ({ group_id }, { caller }) =>
    summaryView(await oweCall(caller), group_id),
  ),

  /* imports */
  oweno_preview_import: tool(
    importPreviewSchema.extend(groupArgs.shape),
    async ({ group_id, csv }, { caller }) => previewImportView(await oweCall(caller), group_id, csv),
  ),
  oweno_import_movements: tool(
    importCommitSchema.extend(groupArgs.shape).extend({
      idempotency_key: z.string().trim().min(1).max(200).optional(),
    }),
    async ({ group_id, idempotency_key, ...body }, { caller }) =>
      commitImportView(await oweCall(caller), group_id, body, idempotency_key),
  ),
  oweno_list_imports: tool(groupArgs, async ({ group_id }, { caller }) =>
    importsView(await oweCall(caller), group_id),
  ),
  oweno_list_import_mapping: tool(groupArgs, async ({ group_id }, { caller }) =>
    importMappingView(await oweCall(caller), group_id),
  ),
};
