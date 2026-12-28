import { describe, expect, it } from "vitest";
import type { RoutineParticipant } from "../types";
import { RoutinesDomainError } from "./errors";
import {
  assertCanAddParticipant,
  assertCanLeave,
  assertCanManageParticipants,
  assertCanRemoveParticipant,
  assertModuleAccess,
  assertRoutineAccess,
  assertRoutineParticipant,
  findParticipant,
  isRoutineCreator,
} from "./permissions";

const ANA = "user-ana";
const LUIS = "user-luis";
const MARTA = "user-marta";

function participants(): RoutineParticipant[] {
  return [
    { userId: ANA, isCreator: true, alarmMode: "inherit", courtesyPush: true },
    { userId: LUIS, isCreator: false, alarmMode: "notification", courtesyPush: false },
    { userId: null, isCreator: false, alarmMode: "inherit", courtesyPush: true },
  ];
}

function expectError(run: () => unknown, code: string): RoutinesDomainError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RoutinesDomainError);
    const domainError = error as RoutinesDomainError;
    expect(domainError.code).toBe(code);
    return domainError;
  }
  throw new Error("expected a RoutinesDomainError");
}

describe("membership", () => {
  it("finds only participants with a user_id and ignores deleted-account rows", () => {
    const list = participants();
    expect(findParticipant(list, ANA)).toBe(list[0]);
    expect(findParticipant(list, LUIS)).toBe(list[1]);
    expect(findParticipant(list, MARTA)).toBeNull();
    expect(findParticipant(list, null)).toBeNull();
    expect(findParticipant(list, "")).toBeNull();
    expect(isRoutineCreator(list, ANA)).toBe(true);
    expect(isRoutineCreator(list, LUIS)).toBe(false);
    expect(isRoutineCreator(list, null)).toBe(false);
  });

  it("checks module access before membership with the uniform errors", () => {
    const list = participants();
    expect(() => assertModuleAccess(true)).not.toThrow();
    expectError(() => assertModuleAccess(false), "insufficient_scope");

    expect(assertRoutineAccess({ hasModuleAccess: true, participants: list, userId: LUIS })).toBe(
      list[1],
    );
    expectError(
      () => assertRoutineAccess({ hasModuleAccess: true, participants: list, userId: MARTA }),
      "not_found",
    );
    // A caller with a participant row but no module access is rejected first.
    expectError(
      () => assertRoutineAccess({ hasModuleAccess: false, participants: list, userId: ANA }),
      "insufficient_scope",
    );
    expectError(() => assertRoutineParticipant(list, MARTA), "not_found");
    expectError(() => assertRoutineParticipant(list, null), "not_found");
  });
});

describe("leaving", () => {
  it("lets any non-creator participant leave and stops the creator", () => {
    const list = participants();
    expect(assertCanLeave(list, LUIS)).toBe(list[1]);
    expectError(() => assertCanLeave(list, ANA), "owner_cannot_leave");
    expectError(() => assertCanLeave(list, MARTA), "not_found");
    expectError(() => assertCanLeave(list, null), "not_found");
  });

  it("a removed creator row with a null user_id cannot leave and has no owner", () => {
    const list: RoutineParticipant[] = [
      { userId: null, isCreator: true, alarmMode: "inherit", courtesyPush: true },
      { userId: LUIS, isCreator: false, alarmMode: "inherit", courtesyPush: true },
    ];
    expect(assertCanLeave(list, LUIS)).toBe(list[1]);
    expectError(() => assertCanLeave(list, ANA), "not_found");
    expectError(() => assertCanManageParticipants(list, LUIS), "forbidden");
    expectError(() => assertCanManageParticipants(list, null), "forbidden");
  });
});

describe("participant management", () => {
  it("only the creator manages participants", () => {
    const list = participants();
    expect(assertCanManageParticipants(list, ANA)).toBe(list[0]);
    expectError(() => assertCanManageParticipants(list, LUIS), "forbidden");
    expectError(() => assertCanManageParticipants(list, MARTA), "forbidden");
    expectError(() => assertCanManageParticipants(list, null), "forbidden");
  });

  it("lets the creator remove others but never the creator", () => {
    const list = participants();
    expect(assertCanRemoveParticipant(list, ANA, LUIS)).toBe(list[1]);
    expectError(() => assertCanRemoveParticipant(list, ANA, ANA), "owner_protected");
    expectError(() => assertCanRemoveParticipant(list, ANA, MARTA), "not_found");
    expectError(() => assertCanRemoveParticipant(list, LUIS, ANA), "forbidden");
    expectError(() => assertCanRemoveParticipant(list, LUIS, LUIS), "forbidden");
  });

  it("lets the creator add users with module access and is idempotent for existing ones", () => {
    const list = participants();
    expect(assertCanAddParticipant(list, ANA, MARTA, true)).toEqual({
      alreadyMember: false,
      targetUserId: MARTA,
    });
    expect(assertCanAddParticipant(list, ANA, LUIS, true)).toEqual({
      alreadyMember: true,
      targetUserId: LUIS,
    });
    expect(assertCanAddParticipant(list, ANA, ANA, true).alreadyMember).toBe(true);
    expectError(() => assertCanAddParticipant(list, LUIS, MARTA, true), "forbidden");
  });

  it("rejects adding a user without module access or a missing user id", () => {
    const list = participants();
    const noAccess = expectError(
      () => assertCanAddParticipant(list, ANA, MARTA, false),
      "validation_failed",
    );
    expect(noAccess.details?.field).toBe("participants");
    expectError(() => assertCanAddParticipant(list, ANA, "", true), "validation_failed");
    expectError(() => assertCanAddParticipant(list, ANA, null, true), "validation_failed");
  });

  it("never mutates the participant list", () => {
    const list = participants();
    const snapshot = JSON.parse(JSON.stringify(list));
    assertCanAddParticipant(list, ANA, MARTA, true);
    assertCanRemoveParticipant(list, ANA, LUIS);
    expect(list).toEqual(snapshot);
  });
});
