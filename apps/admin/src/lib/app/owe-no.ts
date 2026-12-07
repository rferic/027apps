import {
  addMember,
  addMovement,
  balances,
  createCategory,
  listCategories,
  listGroups,
  listMembers,
  listMovements,
  removeMember,
  renameGroup,
  reorderGroups,
  updateMovement,
  type CategoryView,
  type GroupView,
  type MemberView,
  type MovementInput,
  type MovementView,
} from "@027apps/owe-no/domain/service.js";
import { importIdentities, importMappingOptions, type ImportIdentity, type ImportMappingOption } from "@027apps/owe-no/domain/importer.js";
import { oweDeps } from "@/lib/owe-no";

/**
 * Server-side data for the app's OweNo screens. It reuses the same dependency
 * provider as the module's API endpoints (`oweDeps`) and calls the module's use
 * cases directly, so the web client needs no token in JavaScript and no
 * `/api/v1` fetch from the browser.
 */

export interface OweGroupDetail {
  group: GroupView;
  members: MemberView[];
  movements: MovementView[];
  /** Paid minus owed per member, in minor units; absent members are zero. */
  balances: Map<string, number>;
}

/**
 * The groups the caller actively belongs to. An invitation is task 07: until
 * that screen exists, showing it would open a detail the member cannot read.
 */
export async function loadOweGroups(userId: string): Promise<GroupView[]> {
  const { owe } = await oweDeps();
  const groups = await listGroups(owe, userId);
  return groups.filter((group) => group.role === "active");
}

/**
 * One group with its members, movements and balances. `null` covers both an
 * unknown id and a group the caller is not an active member of: the page
 * answers the same readable 404 for either.
 */
export async function loadOweGroupDetail(
  userId: string,
  groupId: string,
): Promise<OweGroupDetail | null> {
  const { owe } = await oweDeps();
  const groups = await listGroups(owe, userId);
  const group = groups.find((candidate) => candidate.id === groupId && candidate.role === "active");
  if (!group) return null;

  const [members, movements, current] = await Promise.all([
    listMembers(owe, userId, groupId),
    listMovements(owe, userId, groupId, { limit: 200 }),
    balances(owe, userId, groupId),
  ]);
  return { group, members, movements, balances: current };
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
): Promise<MovementView> {
  const { owe } = await oweDeps();
  return addMovement(owe, userId, groupId, input);
}

/** The author or the group creator edit an existing movement. */
export async function updateOweMovement(
  userId: string,
  groupId: string,
  movementId: string,
  input: MovementInput,
): Promise<void> {
  const { owe } = await oweDeps();
  await updateMovement(owe, userId, groupId, movementId, input);
}
