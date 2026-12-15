import { describe, expect, it } from "vitest";
import type { GroupView, MemberView, MovementView } from "@027apps/owe-no/domain/service.js";
import { movementListReducer, movementRows, type MovementRow } from "./owe-no-movements";

const GROUP: GroupView = {
  id: "g-1",
  name: "Casa",
  currency: "EUR",
  archived: false,
  created_by: "u-creator",
  members: 2,
  role: "active",
  balanceMinor: 0,
};

const MEMBERS: MemberView[] = [
  {
    id: "m-ana",
    display_name: "Ana",
    state: "active",
    user_id: "u-ana",
    kind: "user",
    blocked: false,
    email: null,
  },
  {
    id: "m-luis",
    display_name: "Luis",
    state: "active",
    user_id: "u-luis",
    kind: "user",
    blocked: false,
    email: null,
  },
];

const MOVEMENT: MovementView = {
  id: "mv-1",
  kind: "expense",
  description: "Cena",
  amount_minor: 1000,
  currency: "EUR",
  paid_by: "m-luis",
  occurred_on: "2026-12-08",
  category_id: null,
  created_by: "u-creator",
  shares: [
    { memberId: "m-ana", amount_minor: 500 },
    { memberId: "m-luis", amount_minor: 500 },
  ],
};

const tr = ((key: string, vars?: Record<string, unknown>) =>
  Object.entries(vars ?? {}).reduce(
    (text, [name, value]) => text.replace(`{${name}}`, String(value)),
    key,
  )) as Parameters<typeof movementRows>[3];

describe("movementRows editability", () => {
  it("lets any active member edit a movement authored by someone else", () => {
    const [row] = movementRows(
      { group: GROUP, members: MEMBERS, movements: [MOVEMENT] },
      "u-ana",
      "en",
      tr,
    );
    expect(row?.editable).toBe(true);
  });

  it("keeps an archived or non-active group read-only", () => {
    const archived = movementRows(
      { group: { ...GROUP, archived: true }, members: MEMBERS, movements: [MOVEMENT] },
      "u-ana",
      "en",
      tr,
    );
    expect(archived[0]?.editable).toBe(false);
    const invited = movementRows(
      { group: { ...GROUP, role: "invited" }, members: MEMBERS, movements: [MOVEMENT] },
      "u-ana",
      "en",
      tr,
    );
    expect(invited[0]?.editable).toBe(false);
  });
});

function row(id: string): MovementRow {
  return {
    id,
    kind: "expense",
    description: id,
    amountLabel: "€1.00",
    dateLabel: "Dec 8, 2026",
    payerLabel: "Paid by Ana",
    editable: true,
    amountInput: "1,00",
    occurredOn: "2026-12-08",
    paidById: "m-1",
    participantIds: ["m-1"],
    split: "equal",
    exactAmounts: {},
    categoryId: null,
  };
}

describe("movementListReducer", () => {
  it("appends a page without repeating a row already loaded", () => {
    const next = movementListReducer(
      { extra: [row("mv-1")], more: true },
      { type: "append", rows: [row("mv-1"), row("mv-2")], hasMore: false },
    );

    expect(next.extra.map((movement) => movement.id)).toEqual(["mv-1", "mv-2"]);
    expect(next.more).toBe(false);
  });

  it("drops the extra pages after a write, so stale rows cannot be edited or stay deleted", () => {
    const stale = { extra: [row("mv-page-2")], more: true };

    const next = movementListReducer(stale, { type: "mutated", hasMore: false });

    expect(next.extra).toEqual([]);
    expect(next.more).toBe(false);
  });
});
