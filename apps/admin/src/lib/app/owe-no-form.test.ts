import { describe, expect, it } from "vitest";
import {
  chooseCreatedCategory,
  defaultParticipantIds,
  defaultPayerId,
  expenseMembers,
  filterCategories,
  insertEmojiAtSelection,
  isEqualSplit,
  type OweFormMember,
} from "./owe-no-form";

const MEMBERS: OweFormMember[] = [
  { id: "m-ana", displayName: "Ana", userId: "u-ana", state: "active" },
  { id: "m-luis", displayName: "Luis", userId: "u-luis", state: "active" },
  { id: "m-bolli", displayName: "Bolli", userId: null, state: "active" },
  { id: "m-gone", displayName: "Gone", userId: "u-gone", state: "left" },
  { id: "m-invited", displayName: "Nora", userId: "u-nora", state: "invited" },
  { id: "m-blocked", displayName: "Blocked", userId: "u-blocked", state: "removed" },
];

describe("defaultPayerId", () => {
  it("is the member who is registering the expense", () => {
    expect(defaultPayerId(MEMBERS, "u-luis")).toBe("m-luis");
    expect(defaultPayerId(MEMBERS, "u-ana")).toBe("m-ana");
  });

  it("falls back to the first active member when the account has no row", () => {
    expect(defaultPayerId(MEMBERS, "u-unknown")).toBe("m-ana");
  });

  it("never picks a member who left", () => {
    expect(defaultPayerId(MEMBERS, "u-gone")).toBe("m-ana");
  });

  it("never starts with an invited account", () => {
    expect(defaultPayerId(MEMBERS, "u-nora")).toBe("m-ana");
  });
});

describe("defaultParticipantIds", () => {
  it("starts split among the active members, never a departed one", () => {
    expect(defaultParticipantIds(MEMBERS)).toEqual(["m-ana", "m-luis", "m-bolli"]);
  });

  it("leaves an invited account out of the new split, as the app does", () => {
    expect(defaultParticipantIds(MEMBERS)).not.toContain("m-invited");
    expect(expenseMembers(MEMBERS).map((member) => member.id)).not.toContain("m-invited");
  });

  it("leaves a blocked or removed member out of the split", () => {
    expect(defaultParticipantIds(MEMBERS)).not.toContain("m-blocked");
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

describe("filterCategories", () => {
  const categories = [
    { id: "c-1", name: "Casa" },
    { id: "c-2", name: "Teléfono" },
    { id: "c-3", name: "Transporte" },
  ];

  it("keeps every category for an empty query", () => {
    expect(filterCategories(categories, "  ")).toEqual(categories);
  });

  it("matches without case or accents, like the app's search", () => {
    expect(filterCategories(categories, "TELEFONO").map((row) => row.id)).toEqual(["c-2"]);
    expect(filterCategories(categories, "casa").map((row) => row.id)).toEqual(["c-1"]);
  });
});

describe("chooseCreatedCategory", () => {
  it("appends the new category and leaves it selected", () => {
    const current = [{ id: "c-1", name: "Casa" }];
    const result = chooseCreatedCategory(current, { id: "c-2", name: "Regalos" });

    expect(result.categories).toEqual([
      { id: "c-1", name: "Casa" },
      { id: "c-2", name: "Regalos" },
    ]);
    expect(result.categoryId).toBe("c-2");
  });

  it("does not duplicate an id the list already holds", () => {
    const current = [{ id: "c-1", name: "Casa" }];
    const result = chooseCreatedCategory(current, { id: "c-1", name: "Casa" });

    expect(result.categories).toHaveLength(1);
    expect(result.categoryId).toBe("c-1");
  });
});

describe("insertEmojiAtSelection", () => {
  it("inserts at the caret and leaves the caret after the emoji", () => {
    expect(insertEmojiAtSelection("Casa", "🏠", 4, 4)).toEqual({
      text: "Casa🏠",
      caret: 6,
    });
  });

  it("replaces a selection", () => {
    expect(insertEmojiAtSelection("Casa vieja", "🏠", 0, 4)).toEqual({
      text: "🏠 vieja",
      caret: 2,
    });
  });

  it("appends when there is no selection", () => {
    expect(insertEmojiAtSelection("Casa", "🏠", null, null)).toEqual({
      text: "Casa🏠",
      caret: 6,
    });
  });
});
