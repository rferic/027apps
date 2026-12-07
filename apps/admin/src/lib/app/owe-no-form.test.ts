import { describe, expect, it } from "vitest";
import {
  defaultParticipantIds,
  defaultPayerId,
  eligibleMembers,
  isEqualSplit,
  type OweFormMember,
} from "./owe-no-form";

const MEMBERS: OweFormMember[] = [
  { id: "m-ana", displayName: "Ana", userId: "u-ana", state: "active" },
  { id: "m-luis", displayName: "Luis", userId: "u-luis", state: "active" },
  { id: "m-bolli", displayName: "Bolli", userId: null, state: "active" },
  { id: "m-gone", displayName: "Gone", userId: "u-gone", state: "left" },
];

describe("defaultPayerId", () => {
  it("is the member who is registering the expense", () => {
    expect(defaultPayerId(MEMBERS, "u-luis")).toBe("m-luis");
    expect(defaultPayerId(MEMBERS, "u-ana")).toBe("m-ana");
  });

  it("falls back to the first eligible member when the account has no row", () => {
    expect(defaultPayerId(MEMBERS, "u-unknown")).toBe("m-ana");
  });

  it("never picks a member who left", () => {
    expect(defaultPayerId(MEMBERS, "u-gone")).toBe("m-ana");
  });
});

describe("defaultParticipantIds", () => {
  it("starts split among every eligible member, never a departed one", () => {
    expect(defaultParticipantIds(MEMBERS)).toEqual(["m-ana", "m-luis", "m-bolli"]);
  });

  it("keeps invited members, who are charged until they accept", () => {
    const invited: OweFormMember[] = [
      ...MEMBERS,
      { id: "m-invited", displayName: "Nora", userId: "u-nora", state: "invited" },
    ];
    expect(eligibleMembers(invited).map((member) => member.id)).toContain("m-invited");
  });
});

describe("isEqualSplit", () => {
  it("recognizes the server's equal split, including the remainder", () => {
    // splitEqual sorts by id and gives the extra cent to the first one.
    expect(
      isEqualSplit(4815, [
        { memberId: "m-ana", amount_minor: 2408 },
        { memberId: "m-luis", amount_minor: 2407 },
      ]),
    ).toBe(true);
  });

  it("recognizes a single participant who takes the whole amount", () => {
    expect(isEqualSplit(500, [{ memberId: "m-ana", amount_minor: 500 }])).toBe(true);
  });

  it("rejects an imported exact distribution that equal mode would change", () => {
    expect(
      isEqualSplit(4815, [
        { memberId: "m-ana", amount_minor: 3000 },
        { memberId: "m-luis", amount_minor: 1815 },
      ]),
    ).toBe(false);
  });

  it("rejects duplicate or empty shares", () => {
    expect(
      isEqualSplit(500, [
        { memberId: "m-ana", amount_minor: 250 },
        { memberId: "m-ana", amount_minor: 250 },
      ]),
    ).toBe(false);
    expect(isEqualSplit(500, [])).toBe(false);
  });
});
