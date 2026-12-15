import {
  OweDomainError,
  acceptInvitation,
  addMember,
  addMovement,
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
  renameGroup,
  reorderGroups,
  settleAllBalances,
  settlementPlan,
  unblockMember,
  updateMovement,
  type CategoryView,
  type GroupView,
  type MemberView,
  type MovementInput,
  type MovementView,
} from "@027apps/owe-no/domain/service.js";
import { groupSummary, type GroupSummary } from "@027apps/owe-no/domain/summary.js";
import type { SettlementPlan, Transfer } from "@027apps/owe-no/domain/settlement.js";
import { importIdentities, importMappingOptions, type ImportIdentity, type ImportMappingOption } from "@027apps/owe-no/domain/importer.js";
import { oweDeps } from "@/lib/owe-no";

/**
 * Server-side data for the app's OweNo screens. It reuses the same dependency
 * provider as the module's API endpoints (`oweDeps`) and calls the module's use
 * cases directly, so the web client needs no token in JavaScript and no
 * `/api/v1` fetch from the browser.
 */

/** Movements per page: the app's `PAGE_SIZE`, so a big import is not dumped whole. */
export const OWE_MOVEMENTS_PAGE = 50;

export interface OweGroupDetail {
  group: GroupView;
  members: MemberView[];
  movements: MovementView[];
  /** Paid minus owed per member, in minor units; absent members are zero. */
  balances: Map<string, number>;
  /** Another page of movements exists after this one (`offset + page`). */
  movementsHasMore: boolean;
}

/**
 * Every group the caller sees, invitations included. The list shows a pending
 * invitation with its Accept/Decline buttons; the detail pages still require an
 * active membership, so an invitation opens nothing until it is accepted.
 */
export async function loadOweGroups(userId: string): Promise<GroupView[]> {
  const { owe } = await oweDeps();
  return listGroups(owe, userId);
}

/**
 * One group with its members, a page of movements and the balances. `offset`
 * asks for an older page, so the activity history can page beyond the 200-row
 * cap the service applies per call. `null` covers both an unknown id and a
 * group the caller is not an active member of: the page answers the same
 * readable 404 for either.
 */
export async function loadOweGroupDetail(
  userId: string,
  groupId: string,
  options: { offset?: number } = {},
): Promise<OweGroupDetail | null> {
  const { owe } = await oweDeps();
  const groups = await listGroups(owe, userId);
  const group = groups.find((candidate) => candidate.id === groupId && candidate.role === "active");
  if (!group) return null;

  const offset = Math.max(0, options.offset ?? 0);
  const [members, page, current] = await Promise.all([
    listMembers(owe, userId, groupId),
    // One row past the page tells the caller whether another page exists.
    listMovements(owe, userId, groupId, { limit: OWE_MOVEMENTS_PAGE + 1, offset }),
    balances(owe, userId, groupId),
  ]);
  return {
    group,
    members,
    movements: page.slice(0, OWE_MOVEMENTS_PAGE),
    balances: current,
    movementsHasMore: page.length > OWE_MOVEMENTS_PAGE,
  };
}

/**
 * One group the caller actively belongs to, for screens that only need its
 * row (the import checks who created it before offering the wizard).
 */
export async function loadOweGroup(
  userId: string,
  groupId: string,
): Promise<GroupView | null> {
  const { owe } = await oweDeps();
  const groups = await listGroups(owe, userId);
  return (
    groups.find((candidate) => candidate.id === groupId && candidate.role === "active") ?? null
  );
}

export interface OweGroupMembers {
  group: GroupView;
  members: MemberView[];
  /** Paid minus owed per member, in minor units; absent members are zero. */
  balances: Map<string, number>;
}

/**
 * One group's members and balances for the members screen. Same readability
 * rule as the detail: an unknown id and a group the caller cannot read are the
 * same `null`.
 */
export async function loadOweGroupMembers(
  userId: string,
  groupId: string,
): Promise<OweGroupMembers | null> {
  const { owe } = await oweDeps();
  const groups = await listGroups(owe, userId);
  const group = groups.find((candidate) => candidate.id === groupId && candidate.role === "active");
  if (!group) return null;

  const [members, current] = await Promise.all([
    listMembers(owe, userId, groupId),
    balances(owe, userId, groupId),
  ]);
  return { group, members, balances: current };
}

export interface OweGroupSettings {
  group: GroupView;
  categories: CategoryView[];
}

/** One group and its categories for the settings screen. */
export async function loadOweGroupSettings(
  userId: string,
  groupId: string,
): Promise<OweGroupSettings | null> {
  const { owe } = await oweDeps();
  const groups = await listGroups(owe, userId);
  const group = groups.find((candidate) => candidate.id === groupId && candidate.role === "active");
  if (!group) return null;

  return { group, categories: await listCategories(owe, userId, groupId) };
}

/** Active categories of a group, for the expense sheet. */
export async function loadOweCategories(
  userId: string,
  groupId: string,
): Promise<CategoryView[]> {
  const { owe } = await oweDeps();
  return listCategories(owe, userId, groupId);
}

/** Active accounts that are not members yet, to invite (the creator only). */
export async function loadOweIdentities(
  userId: string,
  groupId: string,
): Promise<ImportIdentity[]> {
  const { owe } = await oweDeps();
  return importIdentities(owe, userId, groupId);
}

/**
 * Everything the import's mapping step can point a CSV name at: the group's
 * members and the accounts outside it. Only the creator reads it.
 */
export async function loadOweImportMapping(
  userId: string,
  groupId: string,
): Promise<ImportMappingOption[]> {
  const { owe } = await oweDeps();
  return importMappingOptions(owe, userId, groupId);
}

/** Saves the caller's own order for the groups they still belong to. */
export async function reorderOweGroups(
  userId: string,
  groupIds: string[],
): Promise<GroupView[]> {
  const { owe } = await oweDeps();
  return reorderGroups(owe, userId, groupIds);
}

/** Renames a group; the domain keeps it to the creator. */
export async function renameOweGroup(
  userId: string,
  groupId: string,
  name: string,
): Promise<GroupView> {
  const { owe } = await oweDeps();
  return renameGroup(owe, userId, groupId, name);
}

/** Invites a registered account or adds a name without one, as the app does. */
export async function addOweMember(
  userId: string,
  groupId: string,
  input: { displayName: string; inviteeId?: string },
): Promise<MemberView> {
  const { owe } = await oweDeps();
  return addMember(owe, userId, groupId, input);
}

/**
 * Revokes a member's access. `ghost` keeps a pending balance on a fictitious
 * row (D29), so the account loses the group without its expenses disappearing;
 * with a zero balance the row is marked removed, which also keeps the history.
 */
export async function revokeOweMember(
  userId: string,
  groupId: string,
  memberId: string,
): Promise<void> {
  const { owe } = await oweDeps();
  await removeMember(owe, userId, groupId, memberId, "ghost");
}

/**
 * Blocks an account so it cannot be invited again (the creator only). The
 * member leaves the group, so it also leaves every expense split; the row stays
 * readable in the list marked as blocked, and `unblock` lifts it. The domain
 * refuses a pending balance, as the app does.
 */
export async function blockOweMember(
  userId: string,
  groupId: string,
  memberId: string,
): Promise<void> {
  const { owe } = await oweDeps();
  await blockMember(owe, userId, groupId, memberId);
}

/** Lifts a block; the account can be invited again, but is not a member yet. */
export async function unblockOweMember(
  userId: string,
  groupId: string,
  memberId: string,
): Promise<void> {
  const { owe } = await oweDeps();
  await unblockMember(owe, userId, groupId, memberId);
}

/**
 * Links a name without an account to a real one, keeping the member id, so the
 * balance and the history stay where they are (D31). The domain refuses an
 * account that is already a member, so linking never duplicates anyone.
 */
export async function linkOweMember(
  userId: string,
  groupId: string,
  memberId: string,
  accountId: string,
): Promise<void> {
  const { owe } = await oweDeps();
  await linkMemberAsCreator(owe, userId, groupId, memberId, accountId);
}

/**
 * The caller leaves the group. The domain requires a zero balance, refuses to
 * leave the group without another active member and hands the creator's role to
 * the next account. The member's expenses stay in the group's history.
 */
export async function leaveOweGroup(userId: string, groupId: string): Promise<void> {
  const { owe } = await oweDeps();
  await leaveGroup(owe, userId, groupId);
}

/** Creates a group category from the expense sheet or the settings screen. */
export async function createOweCategory(
  userId: string,
  groupId: string,
  name: string,
): Promise<CategoryView> {
  const { owe } = await oweDeps();
  return createCategory(owe, userId, groupId, name);
}

/** A member writes an expense or settlement on their own behalf. */
export async function addOweMovement(
  userId: string,
  groupId: string,
  input: MovementInput,
  idempotencyKey?: string,
): Promise<MovementView> {
  const { owe } = await oweDeps();
  return addMovement(owe, userId, groupId, input, idempotencyKey);
}

/** Any active member of an open group edits an existing movement. */
export async function updateOweMovement(
  userId: string,
  groupId: string,
  movementId: string,
  input: MovementInput,
): Promise<void> {
  const { owe } = await oweDeps();
  await updateMovement(owe, userId, groupId, movementId, input);
}

/** Any active member of an open group soft-deletes a movement (history and balances). */
export async function deleteOweMovement(
  userId: string,
  groupId: string,
  movementId: string,
): Promise<void> {
  const { owe } = await oweDeps();
  await deleteMovement(owe, userId, groupId, movementId);
}

/** Anyone with the module creates a group; the creator joins it as the first member. */
export async function createOweGroup(
  userId: string,
  input: { name: string; currency: string; locale?: string },
): Promise<GroupView> {
  const { owe } = await oweDeps();
  return createGroup(owe, userId, input);
}

/** The invited account accepts: from `invited` to `active`. */
export async function acceptOweInvitation(userId: string, groupId: string): Promise<void> {
  const { owe } = await oweDeps();
  await acceptInvitation(owe, userId, groupId);
}

/** The invited account declines; the row stays as `left` for a later invite. */
export async function declineOweInvitation(userId: string, groupId: string): Promise<void> {
  const { owe } = await oweDeps();
  await declineInvitation(owe, userId, groupId);
}

/** Who pays whom, in the fewest transfers the service can find. */
export async function loadOweSettlement(
  userId: string,
  groupId: string,
): Promise<SettlementPlan> {
  const { owe } = await oweDeps();
  return settlementPlan(owe, userId, groupId);
}

/** A settlement pays the whole amount to one receiver, never split across people. */
export interface OwePaymentInput {
  from: string;
  to: string;
  amountMinor: number;
  description: string;
  occurredOn: string;
}

function settlementMovement(input: OwePaymentInput): MovementInput {
  return {
    kind: "settlement",
    description: input.description,
    amount_minor: input.amountMinor,
    occurred_on: input.occurredOn,
    paid_by: input.from,
    category_id: null,
    participants: [{ memberId: input.to, amount_minor: input.amountMinor }],
  };
}

/** A member records a manual payment from one member to another. */
export async function addOweSettlement(
  userId: string,
  groupId: string,
  input: OwePaymentInput,
  idempotencyKey?: string,
): Promise<MovementView> {
  const { owe } = await oweDeps();
  return addMovement(owe, userId, groupId, settlementMovement(input), idempotencyKey);
}

/**
 * "Settle every balance": the server recomputes the plan from the balances and
 * writes one settlement per transfer inside a single transaction, so the client
 * cannot inject a different plan and a failure leaves no partial payments. The
 * creator is the only caller, checked here even though the button is theirs.
 */
export async function settleOweAll(
  userId: string,
  groupId: string,
  input: { description: string; occurredOn: string; expected: readonly Transfer[] },
  idempotencyKey: string,
): Promise<MovementView[]> {
  const { owe } = await oweDeps();
  const groups = await listGroups(owe, userId);
  const group = groups.find(
    (candidate) => candidate.id === groupId && candidate.role === "active",
  );
  if (!group || group.created_by !== userId) {
    throw new OweDomainError("forbidden", "only the creator settles every balance");
  }
  return settleAllBalances(
    owe,
    userId,
    groupId,
    {
      description: input.description,
      occurred_on: input.occurredOn,
      expected: input.expected,
    },
    idempotencyKey,
  );
}

/** One currency's numbers on Inicio, never mixed with another currency. */
export interface OweHomeCurrency {
  currency: string;
  netMinor: number;
  owedToYouMinor: number;
  youOweMinor: number;
}

/** One group's row on Inicio, with the caller's own balance in it. */
export interface OweHomeGroup {
  id: string;
  name: string;
  currency: string;
  amountMinor: number;
}

/** The newest movement of every group, for the card's activity line. */
export interface OweHomeLastActivity {
  groupName: string;
  description: string;
  currency: string;
  amountMinor: number;
}

export interface OweHomeSummary {
  /** Up to two currencies, the largest balance first. */
  totals: OweHomeCurrency[];
  groups: OweHomeGroup[];
  last: OweHomeLastActivity | null;
}

/** Groups whose newest movement is read for the activity line, as the app does. */
export const OWE_HOME_GROUPS = 6;

/**
 * The card's numbers from the caller's active groups and one movement each.
 * Pure, so the rule is tested without a database: euros and pounds are never
 * added together, and the activity line is the newest `occurred_on` of all.
 */
export function oweHomeSummary(
  groups: readonly GroupView[],
  newest: readonly (MovementView & { groupName: string })[],
): OweHomeSummary {
  const buckets = new Map<string, { net: number; owed: number; owe: number }>();
  for (const group of groups) {
    const bucket = buckets.get(group.currency) ?? { net: 0, owed: 0, owe: 0 };
    bucket.net += group.balanceMinor;
    if (group.balanceMinor > 0) bucket.owed += group.balanceMinor;
    else bucket.owe += -group.balanceMinor;
    buckets.set(group.currency, bucket);
  }

  const totals = [...buckets]
    .map(([currency, bucket]) => ({
      currency,
      netMinor: bucket.net,
      owedToYouMinor: bucket.owed,
      youOweMinor: bucket.owe,
    }))
    .sort((left, right) => Math.abs(right.netMinor) - Math.abs(left.netMinor))
    .slice(0, 2);

  let last: (OweHomeLastActivity & { occurredOn: string }) | null = null;
  for (const movement of newest) {
    if (last === null || movement.occurred_on > last.occurredOn) {
      last = {
        groupName: movement.groupName,
        description: movement.description,
        currency: movement.currency,
        amountMinor: movement.amount_minor,
        occurredOn: movement.occurred_on,
      };
    }
  }

  return {
    totals,
    groups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      currency: group.currency,
      amountMinor: group.balanceMinor,
    })),
    last:
      last === null
        ? null
        : {
            groupName: last.groupName,
            description: last.description,
            currency: last.currency,
            amountMinor: last.amountMinor,
          },
  };
}

/**
 * Inicio's OweNo card: the caller's balances per currency, their groups and the
 * newest movement, from the same use cases the group screens read. Only the
 * first groups get a movement read, like the app's widget worker.
 */
export async function loadOweHomeSummary(userId: string): Promise<OweHomeSummary> {
  const { owe } = await oweDeps();
  const groups = (await listGroups(owe, userId))
    .filter((group) => group.role === "active")
    .slice(0, OWE_HOME_GROUPS);
  const newest = await Promise.all(
    groups.map(async (group) => {
      const [movement] = await listMovements(owe, userId, group.id, { limit: 1 });
      return movement ? { ...movement, groupName: group.name } : null;
    }),
  );
  return oweHomeSummary(
    groups,
    newest.filter((movement): movement is MovementView & { groupName: string } => movement !== null),
  );
}

/**
 * The current month's expense total, from the same summary the panel paints, so
 * the activity header never adds up a partial page. `null` when the caller is
 * not an active member of the group.
 */
export async function loadOweMonthTotal(
  userId: string,
  groupId: string,
): Promise<number | null> {
  const { owe } = await oweDeps();
  const groups = await listGroups(owe, userId);
  if (!groups.some((group) => group.id === groupId && group.role === "active")) return null;
  return (await groupSummary(owe, groupId)).month_total;
}

/** What the summary tab paints: the server's aggregates and the plan's size. */
export interface OweGroupSummaryView {
  /** The same `groupSummary` the app receives over `/api/v1`. */
  summary: GroupSummary;
  /** Pending transfers in the settlement plan, as the app's hero counts them. */
  settlementCount: number;
}

/**
 * The group's summary from the server's own aggregate, plus the settlement plan
 * the hero counts. It never rebuilds a total from a page of movements, and it
 * answers `null` for a group the caller is not an active member of, like the
 * detail page.
 */
export async function loadOweSummary(
  userId: string,
  groupId: string,
): Promise<OweGroupSummaryView | null> {
  const { owe } = await oweDeps();
  const groups = await listGroups(owe, userId);
  if (!groups.some((group) => group.id === groupId && group.role === "active")) return null;
  const [summary, plan] = await Promise.all([
    groupSummary(owe, groupId),
    settlementPlan(owe, userId, groupId),
  ]);
  return { summary, settlementCount: plan.transfers.length };
}
