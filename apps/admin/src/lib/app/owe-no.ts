import {
  addMovement,
  balances,
  listGroups,
  listMembers,
  listMovements,
  updateMovement,
  type GroupView,
  type MemberView,
  type MovementInput,
  type MovementView,
} from "@027apps/owe-no/domain/service.js";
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
