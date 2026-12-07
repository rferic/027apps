import { describe, expect, it } from "vitest";
import { defaultParticipantIds, defaultPayerId, eligibleMembers, type OweFormMember } from "./owe-no-form";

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
