/**
 * Participation and creator permission model (spec §7, DT3).
 *
 * - Only participants (creator or added users with a non-null `user_id`) see
 *   or touch a routine; a row whose account was deleted (`userId: null`)
 *   matches nobody and grants nothing.
 * - Every participant edits, marks, corrects, deletes and may leave.
 * - The creator cannot leave or be removed and is the only one who adds or
 *   removes participants.
 * - Module access itself is checked first: a caller without access gets
 *   `insufficient_scope`; a caller with access but outside the routine gets
 *   `not_found` (never revealing that the routine exists).
 */

import type { RoutineParticipant } from "../types";
import { RoutinesDomainError, validationError } from "./errors";

export function findParticipant(
  participants: readonly RoutineParticipant[],
  userId: string | null | undefined,
): RoutineParticipant | null {
  if (typeof userId !== "string" || userId.trim().length === 0) return null;
  return participants.find((participant) => participant.userId === userId) ?? null;
}

export function isRoutineCreator(
  participants: readonly RoutineParticipant[],
  userId: string | null | undefined,
): boolean {
  return findParticipant(participants, userId)?.isCreator === true;
}

export function assertModuleAccess(hasModuleAccess: boolean): void {
  if (!hasModuleAccess) {
    throw new RoutinesDomainError(
      "insufficient_scope",
      "No access to the routines module",
    );
  }
}

export function assertRoutineParticipant(
  participants: readonly RoutineParticipant[],
  userId: string | null | undefined,
): RoutineParticipant {
  const member = findParticipant(participants, userId);
  if (!member) {
    throw new RoutinesDomainError("not_found", "Routine not found");
  }
  return member;
}

/** Gate (module access) then membership, with the uniform error codes. */
export function assertRoutineAccess(input: {
  hasModuleAccess: boolean;
  participants: readonly RoutineParticipant[];
  userId: string | null | undefined;
}): RoutineParticipant {
  assertModuleAccess(input.hasModuleAccess);
  return assertRoutineParticipant(input.participants, input.userId);
}

export function assertCanLeave(
  participants: readonly RoutineParticipant[],
  userId: string | null | undefined,
): RoutineParticipant {
  const member = assertRoutineParticipant(participants, userId);
  if (member.isCreator) {
    throw new RoutinesDomainError("owner_cannot_leave", "The creator cannot leave the routine");
  }
  return member;
}

export function assertCanManageParticipants(
  participants: readonly RoutineParticipant[],
  actorId: string | null | undefined,
): RoutineParticipant {
  const actor = findParticipant(participants, actorId);
  if (!actor || !actor.isCreator) {
    throw new RoutinesDomainError(
      "forbidden",
      "Only the creator can manage participants",
    );
  }
  return actor;
}

export function assertCanRemoveParticipant(
  participants: readonly RoutineParticipant[],
  actorId: string | null | undefined,
  targetUserId: string | null | undefined,
): RoutineParticipant {
  assertCanManageParticipants(participants, actorId);
  const target = findParticipant(participants, targetUserId);
  if (!target) {
    throw new RoutinesDomainError("not_found", "Participant not found");
  }
  if (target.isCreator) {
    throw new RoutinesDomainError("owner_protected", "The creator cannot be removed");
  }
  return target;
}

/** Only the creator adds users who have access to the module. */
export function assertCanAddParticipant(
  participants: readonly RoutineParticipant[],
  actorId: string | null | undefined,
  targetUserId: string | null | undefined,
  targetHasModuleAccess: boolean,
): { alreadyMember: boolean; targetUserId: string } {
  assertCanManageParticipants(participants, actorId);
  if (typeof targetUserId !== "string" || targetUserId.trim().length === 0) {
    throw validationError("user_id", "user_id is required");
  }
  if (!targetHasModuleAccess) {
    throw validationError(
      "participants",
      "The person does not have access to the routines module",
    );
  }
  return {
    alreadyMember: findParticipant(participants, targetUserId) !== null,
    targetUserId,
  };
}
