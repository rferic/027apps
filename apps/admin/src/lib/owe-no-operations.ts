import { DomainError } from "@027apps/core/errors.js";
import {
  acceptInvitation,
  addMember,
  addMovement,
  archiveCategory,
  balances,
  blockMember,
  createCategory,
  createGroup,
  declineInvitation,
  deleteMovement,
  leaveGroup,
  linkMemberAsCreator,
  listCategories,
  listGroups,
  listMembers,
  listMovements,
  removeMember,
  renameCategory,
  renameGroup,
  reorderGroups,
  settlementPlan,
  unblockMember,
  updateMovement,
  type CategoryView,
  type GroupView,
  type MemberView,
  type MovementInput,
  type MovementView,
  type OweDeps,
} from "@027apps/owe-no/domain/service.js";
import {
  commitImport,
  importMappingOptions,
  importsForGroup,
  previewImport,
  type ImportBatchView,
  type ImportCommitResult,
  type ImportMappingOption,
  type ImportPreview,
} from "@027apps/owe-no/domain/importer.js";
import { groupSummary, type GroupSummary } from "@027apps/owe-no/domain/summary.js";
import type { CreateMovementBody, ImportCommitBody } from "@027apps/owe-no/domain/requests.js";
import { domainError, oweDeps } from "@/lib/owe-no";

/**
 * OweNo's use cases, shared by the REST routes and the MCP registry (sprint 24).
 *
 * Each function is exactly what one handler at `apps/admin/src/app/api/v1/owe-no/**`
 * already did: the same domain call from `@027apps/owe-no`, the same response
 * body and the same error mapping. The route keeps the door (scopes, rate
 * limit, HTTP status) and the MCP registry keeps the manifest catalogue; the
 * work itself exists once, so `tools/call` can never drift from REST.
 *
 * Bodies arrive validated by the module's own zod (`domain/requests.ts`); these
 * functions only translate the wire shape into the domain's input and never
 * re-check it.
 */

/** The two things every use case needs: the module's deps and the caller's user id. */
export interface OweCall {
  readonly owe: OweDeps;
  readonly userId: string;
}

/**
 * Builds an `OweCall` outside the door. It goes through `oweDeps().callerId`,
 * the same mapper the routes use, so an instance key (no user) is refused with
 * `insufficient_scope` — OweNo is user-scoped over REST and over MCP alike.
 */
export async function oweCall(caller: { kind: string; userId?: string }): Promise<OweCall> {
  const { owe, callerId } = await oweDeps();
  return { owe, userId: callerId(caller) };
}

/** The module's error mapped to the Core envelope, once for every entry point. */
async function withDomainErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return domainError(error);
  }
}

/* ------------------------------------------------------------------- groups */

export async function listGroupViews(call: OweCall): Promise<{ groups: GroupView[] }> {
  return withDomainErrors(async () => ({
    groups: await listGroups(call.owe, call.userId),
  }));
}

/** The group and its members, or `not_found` for an unknown or unreadable id. */
export async function getGroupView(
  call: OweCall,
  groupId: string,
): Promise<{ group: GroupView; members: MemberView[] }> {
  return withDomainErrors(async () => {
    const group = (await listGroups(call.owe, call.userId)).find(
      (candidate) => candidate.id === groupId,
    );
    if (!group) throw new DomainError("not_found");
    return { group, members: await listMembers(call.owe, call.userId, groupId) };
  });
}

export async function createGroupView(
  call: OweCall,
  body: { name: string; currency: string; locale?: string },
): Promise<{ group: GroupView }> {
  return withDomainErrors(async () => ({
    group: await createGroup(call.owe, call.userId, body),
  }));
}

export async function renameGroupView(
  call: OweCall,
  groupId: string,
  name: string,
): Promise<{ group: GroupView }> {
  return withDomainErrors(async () => ({
    group: await renameGroup(call.owe, call.userId, groupId, name),
  }));
}

/** The caller's own list, in order; never another member's. */
export async function reorderGroupsView(
  call: OweCall,
  groupIds: string[],
): Promise<{ groups: GroupView[] }> {
  return withDomainErrors(async () => ({
    groups: await reorderGroups(call.owe, call.userId, groupIds),
  }));
}

/* ------------------------------------------------------------------ members */

export async function listMembersView(
  call: OweCall,
  groupId: string,
): Promise<{ members: MemberView[] }> {
  return withDomainErrors(async () => ({
    members: await listMembers(call.owe, call.userId, groupId),
  }));
}

export async function addMemberView(
  call: OweCall,
  groupId: string,
  body: { display_name: string; invitee_id?: string },
): Promise<{ member: MemberView }> {
  return withDomainErrors(async () => ({
    member: await addMember(call.owe, call.userId, groupId, {
      displayName: body.display_name,
      ...(body.invitee_id ? { inviteeId: body.invitee_id } : {}),
    }),
  }));
}

/** `mode` decides whether a non-zero balance is settled or ghosted first. */
export async function removeMemberAction(
  call: OweCall,
  groupId: string,
  memberId: string,
  mode: "settle" | "ghost" = "settle",
): Promise<void> {
  return withDomainErrors(async () => {
    await removeMember(call.owe, call.userId, groupId, memberId, mode);
  });
}

export async function acceptInvitationAction(call: OweCall, groupId: string): Promise<void> {
  return withDomainErrors(async () => {
    await acceptInvitation(call.owe, call.userId, groupId);
  });
}

export async function declineInvitationAction(call: OweCall, groupId: string): Promise<void> {
  return withDomainErrors(async () => {
    await declineInvitation(call.owe, call.userId, groupId);
  });
}

export async function blockMemberAction(
  call: OweCall,
  groupId: string,
  memberId: string,
  mode: "settle" | "ghost" = "settle",
): Promise<void> {
  return withDomainErrors(async () => {
    await blockMember(call.owe, call.userId, groupId, memberId, mode);
  });
}

export async function unblockMemberAction(
  call: OweCall,
  groupId: string,
  memberId: string,
): Promise<void> {
  return withDomainErrors(async () => {
    await unblockMember(call.owe, call.userId, groupId, memberId);
  });
}

export async function linkMemberAction(
  call: OweCall,
  groupId: string,
  memberId: string,
  linkedUserId: string,
): Promise<void> {
  return withDomainErrors(async () => {
    await linkMemberAsCreator(call.owe, call.userId, groupId, memberId, linkedUserId);
  });
}

export async function leaveGroupAction(call: OweCall, groupId: string): Promise<void> {
  return withDomainErrors(async () => {
    await leaveGroup(call.owe, call.userId, groupId);
  });
}

/* --------------------------------------------------------------- categories */

export async function listCategoriesView(
  call: OweCall,
  groupId: string,
): Promise<{ categories: CategoryView[] }> {
  return withDomainErrors(async () => ({
    categories: await listCategories(call.owe, call.userId, groupId),
  }));
}

export async function createCategoryView(
  call: OweCall,
  groupId: string,
  name: string,
): Promise<{ category: CategoryView }> {
  return withDomainErrors(async () => ({
    category: await createCategory(call.owe, call.userId, groupId, name),
  }));
}

/** One PATCH covers both fields; a name wins first and an archive state can follow it. */
export async function updateCategoryView(
  call: OweCall,
  groupId: string,
  categoryId: string,
  body: { name?: string; archived?: boolean },
): Promise<{ category: CategoryView | undefined }> {
  return withDomainErrors(async () => {
    let category =
      body.name !== undefined
        ? await renameCategory(call.owe, call.userId, groupId, categoryId, body.name)
        : undefined;
    if (body.archived !== undefined) {
      category = await archiveCategory(call.owe, call.userId, groupId, categoryId, body.archived);
    }
    return { category };
  });
}

/* ---------------------------------------------------------------- movements */

/** Wire body → domain input; `category_id` is the only field the verbs treat differently. */
function movementInput(body: CreateMovementBody): Omit<MovementInput, "category_id"> {
  return {
    kind: body.kind,
    description: body.description,
    amount_minor: body.amount_minor,
    occurred_on: body.occurred_on,
    paid_by: body.paid_by,
    participants: body.participants.map((share) => ({
      memberId: share.member_id,
      ...(share.amount_minor === undefined ? {} : { amount_minor: share.amount_minor }),
    })),
  };
}

export async function listMovementsView(
  call: OweCall,
  groupId: string,
  page: { limit?: number; offset?: number } = {},
): Promise<{ movements: MovementView[] }> {
  return withDomainErrors(async () => ({
    movements: await listMovements(call.owe, call.userId, groupId, page),
  }));
}

export async function createMovementView(
  call: OweCall,
  groupId: string,
  body: CreateMovementBody,
  idempotencyKey?: string,
): Promise<{ movement: MovementView }> {
  return withDomainErrors(async () => ({
    movement: await addMovement(
      call.owe,
      call.userId,
      groupId,
      {
        ...movementInput(body),
        ...(body.category_id === undefined ? {} : { category_id: body.category_id }),
      },
      idempotencyKey,
    ),
  }));
}

export async function updateMovementAction(
  call: OweCall,
  groupId: string,
  movementId: string,
  body: CreateMovementBody,
): Promise<void> {
  return withDomainErrors(async () => {
    await updateMovement(call.owe, call.userId, groupId, movementId, {
      ...movementInput(body),
      category_id: body.category_id ?? null,
    });
  });
}

export async function deleteMovementAction(
  call: OweCall,
  groupId: string,
  movementId: string,
): Promise<void> {
  return withDomainErrors(async () => {
    await deleteMovement(call.owe, call.userId, groupId, movementId);
  });
}

/* ------------------------------------------------- balances and the summary */

export async function balancesView(
  call: OweCall,
  groupId: string,
): Promise<{
  balances: Array<{ member_id: string; display_name: string; amount_minor: number }>;
}> {
  return withDomainErrors(async () => {
    const members = await listMembers(call.owe, call.userId, groupId);
    const current = await balances(call.owe, call.userId, groupId);
    return {
      balances: members.map((member) => ({
        member_id: member.id,
        display_name: member.display_name,
        amount_minor: current.get(member.id) ?? 0,
      })),
    };
  });
}

export async function settlementView(
  call: OweCall,
  groupId: string,
): Promise<{ exact: boolean; transfers: Array<{ from: string; to: string; amount_minor: number }> }> {
  return withDomainErrors(async () => {
    const plan = await settlementPlan(call.owe, call.userId, groupId);
    return {
      exact: plan.exact,
      transfers: plan.transfers.map((transfer) => ({
        from: transfer.from,
        to: transfer.to,
        amount_minor: transfer.amount_minor,
      })),
    };
  });
}

export async function summaryView(
  call: OweCall,
  groupId: string,
): Promise<{ summary: GroupSummary }> {
  return withDomainErrors(async () => {
    const group = (await listGroups(call.owe, call.userId)).find(
      (candidate) => candidate.id === groupId,
    );
    if (!group) throw new DomainError("not_found");
    return { summary: await groupSummary(call.owe, groupId) };
  });
}

/* ------------------------------------------------------------------ imports */

export async function previewImportView(
  call: OweCall,
  groupId: string,
  csv: string,
): Promise<ImportPreview> {
  return withDomainErrors(async () =>
    previewImport(call.owe, call.userId, groupId, csv),
  );
}

export async function importsView(
  call: OweCall,
  groupId: string,
): Promise<{ imports: ImportBatchView[] }> {
  return withDomainErrors(async () => ({
    imports: await importsForGroup(call.owe, call.userId, groupId),
  }));
}

export async function importMappingView(
  call: OweCall,
  groupId: string,
): Promise<{ options: ImportMappingOption[] }> {
  return withDomainErrors(async () => ({
    options: await importMappingOptions(call.owe, call.userId, groupId),
  }));
}

/** Wire body and the retry key → the importer's options. */
export function importOptions(
  body: Omit<ImportCommitBody, "csv">,
  idempotencyKey?: string,
): Parameters<typeof commitImport>[4] {
  return {
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(body.mapping ? { mapping: body.mapping } : {}),
    ...(body.new_members
      ? {
          newMembers: body.new_members.map((member) => ({
            name: member.name,
            ...(member.display_name ? { displayName: member.display_name } : {}),
            ...(member.user_id ? { userId: member.user_id } : {}),
          })),
        }
      : {}),
    ...(body.confirm_duplicates === undefined
      ? {}
      : { confirmDuplicates: body.confirm_duplicates }),
    ...(body.reset === true ? { reset: true } : {}),
  };
}

export async function commitImportView(
  call: OweCall,
  groupId: string,
  body: ImportCommitBody,
  idempotencyKey?: string,
): Promise<ImportCommitResult> {
  return withDomainErrors(async () =>
    commitImport(call.owe, call.userId, groupId, body.csv, importOptions(body, idempotencyKey)),
  );
}
