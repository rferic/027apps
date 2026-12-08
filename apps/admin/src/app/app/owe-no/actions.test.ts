import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeBalances } from "@027apps/owe-no/domain/balances.js";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  requestLocale: vi.fn(),
  translator: vi.fn(),
  addOweMovement: vi.fn(),
  updateOweMovement: vi.fn(),
  addOweMember: vi.fn(),
  addOweSettlement: vi.fn(),
  settleOweAll: vi.fn(),
  createOweGroup: vi.fn(),
  acceptOweInvitation: vi.fn(),
  declineOweInvitation: vi.fn(),
  deleteOweMovement: vi.fn(),
  loadOweGroupDetail: vi.fn(),
  revokeOweMember: vi.fn(),
  blockOweMember: vi.fn(),
  unblockOweMember: vi.fn(),
  linkOweMember: vi.fn(),
  leaveOweGroup: vi.fn(),
  renameOweGroup: vi.fn(),
  reorderOweGroups: vi.fn(),
  createOweCategory: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: mocks.requestLocale }));
vi.mock("@/lib/pwa/i18n", () => ({ pwaTranslator: mocks.translator }));
vi.mock("@/lib/app/owe-no-movements", () => ({ movementRows: vi.fn(() => []) }));
vi.mock("@/lib/app/owe-no", () => ({
  addOweMovement: mocks.addOweMovement,
  updateOweMovement: mocks.updateOweMovement,
  addOweMember: mocks.addOweMember,
  addOweSettlement: mocks.addOweSettlement,
  settleOweAll: mocks.settleOweAll,
  createOweGroup: mocks.createOweGroup,
  acceptOweInvitation: mocks.acceptOweInvitation,
  declineOweInvitation: mocks.declineOweInvitation,
  deleteOweMovement: mocks.deleteOweMovement,
  loadOweGroupDetail: mocks.loadOweGroupDetail,
  revokeOweMember: mocks.revokeOweMember,
  blockOweMember: mocks.blockOweMember,
  unblockOweMember: mocks.unblockOweMember,
  linkOweMember: mocks.linkOweMember,
  leaveOweGroup: mocks.leaveOweGroup,
  renameOweGroup: mocks.renameOweGroup,
  reorderOweGroups: mocks.reorderOweGroups,
  createOweCategory: mocks.createOweCategory,
}));

import { OweDomainError } from "@027apps/owe-no/domain/errors.js";

import {
  acceptInvitationAction,
  addMemberAction,
  blockMemberAction,
  createCategoryAction,
  createCategoryForExpenseAction,
  createGroupAction,
  declineInvitationAction,
  deleteMovementAction,
  leaveGroupAction,
  linkMemberAction,
  loadMoreMovementsAction,
  renameGroupAction,
  reorderGroupsAction,
  revokeMemberAction,
  saveExpenseAction,
  savePaymentAction,
  settleAllAction,
  settleTransferAction,
  unblockMemberAction,
  type CreateGroupState,
  type DeleteMovementState,
  type ExpenseFormState,
  type GroupState,
  type InvitationState,
  type MemberState,
  type PaymentState,
  type CategoryFormState,
} from "./actions";

const USER = { id: "u-1" };
const GROUP = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const MOVEMENT = "44444444-4444-4444-8444-444444444444";
const INITIAL: ExpenseFormState = { status: "idle" };

function form(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("group", GROUP);
  data.set("description", "Supermercado");
  data.set("amount", "36,15");
  data.set("occurred_on", "2026-12-07");
  data.set("paid_by", MEMBER);
  data.set("split", "equal");
  data.set("idempotency", "expense-key");
  data.append("participants", MEMBER);
  data.append("participants", OTHER);
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.requestLocale.mockResolvedValue("es");
  mocks.translator.mockReturnValue((text: string) => text);
});

describe("saveExpenseAction", () => {
  it("creates the expense through the use case and refreshes the route", async () => {
    const state = await saveExpenseAction(INITIAL, form());

    expect(state).toEqual({ status: "success", key: "new" });
    expect(mocks.addOweMovement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      {
        kind: "expense",
        description: "Supermercado",
        amount_minor: 3615,
        occurred_on: "2026-12-07",
        paid_by: MEMBER,
        category_id: null,
        participants: [{ memberId: MEMBER }, { memberId: OTHER }],
      },
      "expense-key",
    );
    expect(mocks.updateOweMovement).not.toHaveBeenCalled();
    // The re-render travels in the action's own response: no page reload.
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("edits when the form names a movement", async () => {
    const state = await saveExpenseAction(INITIAL, form({ movement: MOVEMENT }));

    expect(state).toEqual({ status: "success", key: MOVEMENT });
    expect(mocks.updateOweMovement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      MOVEMENT,
      expect.objectContaining({ amount_minor: 3615, description: "Supermercado" }),
    );
    expect(mocks.addOweMovement).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("sends no amounts in equal mode and lets the service split", async () => {
    await saveExpenseAction(INITIAL, form({ movement: MOVEMENT, split: "equal" }));

    expect(mocks.updateOweMovement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      MOVEMENT,
      expect.objectContaining({
        participants: [{ memberId: MEMBER }, { memberId: OTHER }],
      }),
    );
  });

  it("preserves an imported exact split without changing any balance", async () => {
    const stored = [
      { memberId: MEMBER, amount_minor: 3000 },
      { memberId: OTHER, amount_minor: 1815 },
    ];
    const before = computeBalances([
      { paidBy: MEMBER, amount_minor: 4815, shares: stored },
    ]);

    const state = await saveExpenseAction(
      INITIAL,
      form({
        movement: MOVEMENT,
        amount: "48,15",
        split: "exact",
        [`exact_${MEMBER}`]: "30,00",
        [`exact_${OTHER}`]: "18,15",
      }),
    );

    expect(state).toEqual({ status: "success", key: MOVEMENT });
    const sent = mocks.updateOweMovement.mock.calls[0][3] as {
      paid_by: string;
      amount_minor: number;
      participants: Array<{ memberId: string; amount_minor: number }>;
    };
    expect(sent.participants).toEqual(stored);
    const after = computeBalances([
      { paidBy: sent.paid_by, amount_minor: sent.amount_minor, shares: sent.participants },
    ]);
    expect(after).toEqual(before);
  });

  it("respects an exact split the user changes deliberately", async () => {
    await saveExpenseAction(
      INITIAL,
      form({
        movement: MOVEMENT,
        amount: "48,15",
        split: "exact",
        [`exact_${MEMBER}`]: "20,00",
        [`exact_${OTHER}`]: "28,15",
      }),
    );

    expect(mocks.updateOweMovement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      MOVEMENT,
      expect.objectContaining({
        participants: [
          { memberId: MEMBER, amount_minor: 2000 },
          { memberId: OTHER, amount_minor: 2815 },
        ],
      }),
    );
  });

  it("accepts a zero exact share when the rest adds up", async () => {
    await saveExpenseAction(
      INITIAL,
      form({
        movement: MOVEMENT,
        amount: "48,15",
        split: "exact",
        [`exact_${MEMBER}`]: "48,15",
        [`exact_${OTHER}`]: "0",
      }),
    );

    expect(mocks.updateOweMovement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      MOVEMENT,
      expect.objectContaining({
        participants: [
          { memberId: MEMBER, amount_minor: 4815 },
          { memberId: OTHER, amount_minor: 0 },
        ],
      }),
    );
  });

  it("refuses an exact split that does not add up to the total", async () => {
    const state = await saveExpenseAction(
      INITIAL,
      form({
        movement: MOVEMENT,
        amount: "48,15",
        split: "exact",
        [`exact_${MEMBER}`]: "30,00",
        [`exact_${OTHER}`]: "18,14",
      }),
    );

    expect(state).toEqual({ status: "error", key: MOVEMENT });
    expect(mocks.updateOweMovement).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refuses an invalid amount before touching the domain", async () => {
    const state = await saveExpenseAction(INITIAL, form({ amount: "0" }));

    expect(state).toEqual({ status: "error", key: "new" });
    expect(mocks.addOweMovement).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refuses an empty description", async () => {
    const state = await saveExpenseAction(INITIAL, form({ description: "   " }));

    expect(state.status).toBe("error");
    expect(mocks.addOweMovement).not.toHaveBeenCalled();
  });

  it("deduplicates a participant that arrives twice", async () => {
    const data = form();
    data.append("participants", MEMBER);

    await saveExpenseAction(INITIAL, data);

    expect(mocks.addOweMovement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      expect.objectContaining({
        participants: [{ memberId: MEMBER }, { memberId: OTHER }],
      }),
      "expense-key",
    );
  });

  it("turns a domain refusal into a form error and does not refresh", async () => {
    mocks.addOweMovement.mockRejectedValue(new Error("forbidden"));

    const state = await saveExpenseAction(INITIAL, form());

    expect(state).toEqual({ status: "error", key: "new", failure: "failed" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("names a reused idempotency key instead of a plain save failure", async () => {
    mocks.addOweMovement.mockRejectedValue(
      new OweDomainError("conflict", "reused", { code: "idempotency_key_reused" }),
    );

    const state = await saveExpenseAction(INITIAL, form());

    expect(state).toEqual({ status: "error", key: "new", failure: "idempotency" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refuses a create with no idempotency key", async () => {
    const data = form();
    data.delete("idempotency");

    const state = await saveExpenseAction(INITIAL, data);

    expect(state.status).toBe("error");
    expect(mocks.addOweMovement).not.toHaveBeenCalled();
  });

  it("requires a session: the action is a public endpoint", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(saveExpenseAction(INITIAL, form())).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.addOweMovement).not.toHaveBeenCalled();
  });

  it("sends the chosen category with the expense", async () => {
    await saveExpenseAction(INITIAL, form({ category: "55555555-5555-4555-8555-555555555555" }));

    expect(mocks.addOweMovement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      expect.objectContaining({ category_id: "55555555-5555-4555-8555-555555555555" }),
      "expense-key",
    );
  });
});

function memberForm(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("group", GROUP);
  data.set("name", "Luis");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

const MEMBER_STATE: MemberState = { status: "idle" };
const GROUP_STATE: GroupState = { status: "idle" };
const CATEGORY_STATE: CategoryFormState = { status: "idle" };

describe("addMemberAction", () => {
  it("invites an account and refreshes the members page", async () => {
    const state = await addMemberAction(
      MEMBER_STATE,
      memberForm({ invitee: "66666666-6666-4666-8666-666666666666" }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.addOweMember).toHaveBeenCalledWith(USER.id, GROUP, {
      displayName: "Luis",
      inviteeId: "66666666-6666-4666-8666-666666666666",
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("adds a name without an account", async () => {
    await addMemberAction(MEMBER_STATE, memberForm({ name: "Marta" }));

    expect(mocks.addOweMember).toHaveBeenCalledWith(USER.id, GROUP, { displayName: "Marta" });
  });

  it("maps a blocked account to its own failure and does not refresh", async () => {
    mocks.addOweMember.mockRejectedValue(
      new OweDomainError("conflict", "blocked", { code: "member_blocked" }),
    );

    const state = await addMemberAction(MEMBER_STATE, memberForm());

    expect(state).toEqual({ status: "error", failure: "blocked" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refuses an empty name before touching the domain", async () => {
    const state = await addMemberAction(MEMBER_STATE, memberForm({ name: "   " }));

    expect(state.status).toBe("error");
    expect(mocks.addOweMember).not.toHaveBeenCalled();
  });
});

describe("revokeMemberAction", () => {
  it("revokes through the use case and refreshes the page", async () => {
    const state = await revokeMemberAction(
      MEMBER_STATE,
      memberForm({ member: "77777777-7777-4777-8777-777777777777" }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.revokeOweMember).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      "77777777-7777-4777-8777-777777777777",
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("explains a pending balance instead of revoking it", async () => {
    mocks.revokeOweMember.mockRejectedValue(
      new OweDomainError("conflict", "balance", { code: "member_has_balance" }),
    );

    const state = await revokeMemberAction(
      MEMBER_STATE,
      memberForm({ member: "77777777-7777-4777-8777-777777777777" }),
    );

    expect(state).toEqual({ status: "error", failure: "balance" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("blockMemberAction", () => {
  it("blocks through the use case and refreshes the list", async () => {
    const state = await blockMemberAction(
      MEMBER_STATE,
      memberForm({ member: "77777777-7777-4777-8777-777777777777" }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.blockOweMember).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      "77777777-7777-4777-8777-777777777777",
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("explains a pending balance instead of blocking", async () => {
    mocks.blockOweMember.mockRejectedValue(
      new OweDomainError("conflict", "balance", { code: "member_has_balance" }),
    );

    const state = await blockMemberAction(
      MEMBER_STATE,
      memberForm({ member: "77777777-7777-4777-8777-777777777777" }),
    );

    expect(state).toEqual({ status: "error", failure: "balance" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refuses an invalid id before the domain", async () => {
    const state = await blockMemberAction(MEMBER_STATE, memberForm({ member: "nope" }));

    expect(state.status).toBe("error");
    expect(mocks.blockOweMember).not.toHaveBeenCalled();
  });
});

describe("unblockMemberAction", () => {
  it("lifts the block and refreshes the list", async () => {
    const state = await unblockMemberAction(
      MEMBER_STATE,
      memberForm({ member: "77777777-7777-4777-8777-777777777777" }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.unblockOweMember).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      "77777777-7777-4777-8777-777777777777",
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("linkMemberAction", () => {
  const MEMBER = "77777777-7777-4777-8777-777777777777";
  const ACCOUNT = "66666666-6666-4666-8666-666666666666";

  it("links the name to the chosen account through the use case", async () => {
    const state = await linkMemberAction(
      MEMBER_STATE,
      memberForm({ member: MEMBER, account: ACCOUNT }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.linkOweMember).toHaveBeenCalledWith(USER.id, GROUP, MEMBER, ACCOUNT);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses an account that is already a member, so nobody is duplicated", async () => {
    mocks.linkOweMember.mockRejectedValue(
      new OweDomainError("conflict", "that user is already a member"),
    );

    const state = await linkMemberAction(
      MEMBER_STATE,
      memberForm({ member: MEMBER, account: ACCOUNT }),
    );

    expect(state).toEqual({ status: "error", failure: "already" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("keeps the blocked copy when the owner is blocked", async () => {
    mocks.linkOweMember.mockRejectedValue(
      new OweDomainError("conflict", "blocked", { code: "member_blocked" }),
    );

    expect(
      (await linkMemberAction(MEMBER_STATE, memberForm({ member: MEMBER, account: ACCOUNT }))).failure,
    ).toBe("blocked");
  });

  it("requires the member and the account before the domain", async () => {
    expect(
      (await linkMemberAction(MEMBER_STATE, memberForm({ member: MEMBER, account: "nope" }))).status,
    ).toBe("error");
    expect(mocks.linkOweMember).not.toHaveBeenCalled();
  });
});

describe("leaveGroupAction", () => {
  it("leaves through the use case, which keeps the expenses in the history", async () => {
    const state = await leaveGroupAction(MEMBER_STATE, memberForm());

    expect(state).toEqual({ status: "success" });
    expect(mocks.leaveOweGroup).toHaveBeenCalledWith(USER.id, GROUP);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("explains the balance the app also refuses to leave with", async () => {
    mocks.leaveOweGroup.mockRejectedValue(
      new OweDomainError("conflict", "balance", { code: "member_has_balance" }),
    );

    expect((await leaveGroupAction(MEMBER_STATE, memberForm())).failure).toBe("balance");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("names the last member and the missing replacement", async () => {
    mocks.leaveOweGroup.mockRejectedValueOnce(
      new OweDomainError("conflict", "last member", { code: "last_member" }),
    );
    expect((await leaveGroupAction(MEMBER_STATE, memberForm())).failure).toBe("last");

    mocks.leaveOweGroup.mockRejectedValueOnce(
      new OweDomainError("conflict", "no other account", { code: "no_other_account" }),
    );
    expect((await leaveGroupAction(MEMBER_STATE, memberForm())).failure).toBe(
      "no_other_account",
    );
  });

  it("stops at the write guard before reading the form", async () => {
    mocks.appWriteBlock.mockResolvedValue("maintenance");

    expect((await leaveGroupAction(MEMBER_STATE, memberForm())).failure).toBe("maintenance");
    expect(mocks.leaveOweGroup).not.toHaveBeenCalled();
  });
});

describe("renameGroupAction", () => {
  it("saves the title with its emoji and refreshes the list", async () => {
    const state = await renameGroupAction(GROUP_STATE, memberForm({ name: "🏠 Casa" }));

    expect(state).toEqual({ status: "success" });
    expect(mocks.renameOweGroup).toHaveBeenCalledWith(USER.id, GROUP, "🏠 Casa");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("rejects an empty title", async () => {
    const state = await renameGroupAction(GROUP_STATE, memberForm({ name: "  " }));

    expect(state.status).toBe("error");
    expect(mocks.renameOweGroup).not.toHaveBeenCalled();
  });
});

describe("reorderGroupsAction", () => {
  const IDS = [
    "88888888-8888-4888-8888-888888888888",
    "99999999-9999-4999-8999-999999999999",
  ];

  it("persists the caller's order and refreshes the list", async () => {
    const state = await reorderGroupsAction(IDS);

    expect(state).toEqual({ status: "success" });
    expect(mocks.reorderOweGroups).toHaveBeenCalledWith(USER.id, IDS);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses an invalid or repeated list before the domain", async () => {
    expect((await reorderGroupsAction(["not-a-uuid"])).status).toBe("error");
    expect((await reorderGroupsAction([IDS[0], IDS[0]])).status).toBe("error");
    expect(mocks.reorderOweGroups).not.toHaveBeenCalled();
  });
});

describe("createCategoryForExpenseAction", () => {
  it("returns the created category so the sheet can select it", async () => {
    const created = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Regalos", archived: false };
    mocks.createOweCategory.mockResolvedValue(created);

    const result = await createCategoryForExpenseAction(GROUP, "Regalos");

    expect(result).toEqual({ status: "success", category: created });
    expect(mocks.createOweCategory).toHaveBeenCalledWith(USER.id, GROUP, "Regalos");
  });

  it("reports an existing name without refreshing", async () => {
    mocks.createOweCategory.mockRejectedValue(
      new OweDomainError("conflict", "exists", { code: "category_exists" }),
    );

    const result = await createCategoryForExpenseAction(GROUP, "Casa");

    expect(result).toEqual({ status: "error", failure: "exists" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("createCategoryAction", () => {
  it("creates the category from settings and refreshes the list", async () => {
    mocks.createOweCategory.mockResolvedValue({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      name: "Regalos",
      archived: false,
    });

    const state = await createCategoryAction(CATEGORY_STATE, memberForm({ name: "Regalos" }));

    expect(state).toEqual({ status: "success" });
    expect(mocks.createOweCategory).toHaveBeenCalledWith(USER.id, GROUP, "Regalos");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});

function groupForm(name: string, currency = "EUR"): FormData {
  const data = new FormData();
  data.set("name", name);
  data.set("currency", currency);
  return data;
}

const CREATE_STATE: CreateGroupState = { status: "idle" };
const INVITATION_STATE: InvitationState = { status: "idle" };
const PAYMENT_STATE: PaymentState = { status: "idle" };
const DELETE_STATE: DeleteMovementState = { status: "idle" };

function paymentForm(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("group", GROUP);
  data.set("from", MEMBER);
  data.set("to", OTHER);
  data.set("amount", "12,00");
  data.set("date", "2026-12-08");
  data.set("description", "Settle up");
  data.set("idempotency", "pay-key");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

describe("createGroupAction", () => {
  it("creates the group with the app's fields and the request language", async () => {
    mocks.createOweGroup.mockResolvedValue({ id: GROUP });

    const state = await createGroupAction(CREATE_STATE, groupForm("🏠 Casa", "eur"));

    expect(state).toEqual({ status: "success" });
    expect(mocks.createOweGroup).toHaveBeenCalledWith(USER.id, {
      name: "🏠 Casa",
      currency: "EUR",
      locale: "es",
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses an empty name or a currency that is not ISO 4217", async () => {
    expect((await createGroupAction(CREATE_STATE, groupForm("   "))).status).toBe("error");
    expect((await createGroupAction(CREATE_STATE, groupForm("Casa", "EU"))).status).toBe("error");
    expect(mocks.createOweGroup).not.toHaveBeenCalled();
  });
});

describe("invitation actions", () => {
  it("accepts the invitation and refreshes the list", async () => {
    mocks.acceptOweInvitation.mockResolvedValue(undefined);

    const state = await acceptInvitationAction(
      INVITATION_STATE,
      memberForm({ group: GROUP }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.acceptOweInvitation).toHaveBeenCalledWith(USER.id, GROUP);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("declines the invitation and refreshes the list", async () => {
    mocks.declineOweInvitation.mockResolvedValue(undefined);

    const state = await declineInvitationAction(
      INVITATION_STATE,
      memberForm({ group: GROUP }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.declineOweInvitation).toHaveBeenCalledWith(USER.id, GROUP);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("savePaymentAction", () => {
  it("records a settlement paying one receiver in full and refreshes", async () => {
    const state = await savePaymentAction(PAYMENT_STATE, paymentForm());

    expect(state).toEqual({ status: "success" });
    expect(mocks.addOweSettlement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      {
        from: MEMBER,
        to: OTHER,
        amountMinor: 1200,
        description: "Settle up",
        occurredOn: "2026-12-08",
      },
      "pay-key",
    );
    expect(mocks.updateOweMovement).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("sends the same key again on a retry, so the domain returns the original", async () => {
    await savePaymentAction(PAYMENT_STATE, paymentForm());
    await savePaymentAction(PAYMENT_STATE, paymentForm());

    expect(mocks.addOweSettlement.mock.calls[0][3]).toBe("pay-key");
    expect(mocks.addOweSettlement.mock.calls[1][3]).toBe("pay-key");
  });

  it("refuses a create with no idempotency key", async () => {
    const data = paymentForm();
    data.delete("idempotency");

    const state = await savePaymentAction(PAYMENT_STATE, data);

    expect(state.status).toBe("error");
    expect(mocks.addOweSettlement).not.toHaveBeenCalled();
  });

  it("edits an existing payment without splitting it", async () => {
    const state = await savePaymentAction(
      PAYMENT_STATE,
      paymentForm({ movement: MOVEMENT }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.updateOweMovement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      MOVEMENT,
      expect.objectContaining({
        kind: "settlement",
        paid_by: MEMBER,
        participants: [{ memberId: OTHER, amount_minor: 1200 }],
      }),
    );
    expect(mocks.addOweSettlement).not.toHaveBeenCalled();
  });

  it("refuses a payer who is also the receiver", async () => {
    const state = await savePaymentAction(PAYMENT_STATE, paymentForm({ to: MEMBER }));

    expect(state.status).toBe("error");
    expect(mocks.addOweSettlement).not.toHaveBeenCalled();
  });

  it("moves the balances exactly like the app: the debt closes", () => {
    const expense = {
      paidBy: MEMBER,
      amount_minor: 1000,
      shares: [
        { memberId: MEMBER, amount_minor: 500 },
        { memberId: OTHER, amount_minor: 500 },
      ],
    };
    const before = computeBalances([expense]);
    expect(before.get(MEMBER)).toBe(500);
    expect(before.get(OTHER)).toBe(-500);

    // OTHER pays MEMBER the 500 they owe: one settlement, paid by OTHER to MEMBER.
    const settlement = {
      paidBy: OTHER,
      amount_minor: 500,
      shares: [{ memberId: MEMBER, amount_minor: 500 }],
    };
    const after = computeBalances([expense, settlement]);
    expect(after.get(MEMBER)).toBe(0);
    expect(after.get(OTHER)).toBe(0);
  });
});

describe("settlement actions", () => {
  it("settles one transfer on the viewer's behalf with its key", async () => {
    const state = await settleTransferAction({
      group: GROUP,
      from: MEMBER,
      to: OTHER,
      amountMinor: 500,
      description: "Settle up",
      occurredOn: "2026-12-08",
      idempotencyKey: "transfer-key",
    });

    expect(state).toEqual({ status: "success" });
    expect(mocks.addOweSettlement).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      {
        from: MEMBER,
        to: OTHER,
        amountMinor: 500,
        description: "Settle up",
        occurredOn: "2026-12-08",
      },
      "transfer-key",
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("sends the confirmed plan and the key, and the domain recomputes it", async () => {
    const transfers = [{ from: MEMBER, to: OTHER, amount_minor: 500 }];

    const state = await settleAllAction({
      group: GROUP,
      transfers,
      description: "Settle up",
      occurredOn: "2026-12-08",
      idempotencyKey: "settle-key",
    });

    expect(state).toEqual({ status: "success" });
    expect(mocks.settleOweAll).toHaveBeenCalledWith(
      USER.id,
      GROUP,
      { description: "Settle up", occurredOn: "2026-12-08", expected: transfers },
      "settle-key",
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("asks for a new confirmation when the plan changed, and refreshes it", async () => {
    mocks.settleOweAll.mockRejectedValue(
      new OweDomainError("conflict", "changed", { code: "plan_changed" }),
    );

    const state = await settleAllAction({
      group: GROUP,
      transfers: [{ from: MEMBER, to: OTHER, amount_minor: 500 }],
      description: "Settle up",
      occurredOn: "2026-12-08",
      idempotencyKey: "settle-key",
    });

    expect(state).toEqual({ status: "error", failure: "plan_changed" });
    // The route re-renders so the next confirmation shows the real plan.
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses settle-all with no idempotency key before touching the domain", async () => {
    const state = await settleAllAction({
      group: GROUP,
      transfers: [{ from: MEMBER, to: OTHER, amount_minor: 500 }],
      description: "Settle up",
      occurredOn: "2026-12-08",
      idempotencyKey: "",
    });

    expect(state.status).toBe("error");
    expect(mocks.settleOweAll).not.toHaveBeenCalled();
  });
});

describe("deleteMovementAction", () => {
  it("soft-deletes the movement and refreshes the history", async () => {
    mocks.deleteOweMovement.mockResolvedValue(undefined);

    const state = await deleteMovementAction(
      DELETE_STATE,
      memberForm({ group: GROUP, movement: MOVEMENT }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.deleteOweMovement).toHaveBeenCalledWith(USER.id, GROUP, MOVEMENT);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses an invalid movement id before touching the domain", async () => {
    const state = await deleteMovementAction(
      DELETE_STATE,
      memberForm({ group: GROUP, movement: "nope" }),
    );

    expect(state.status).toBe("error");
    expect(mocks.deleteOweMovement).not.toHaveBeenCalled();
  });
});

describe("loadMoreMovementsAction", () => {
  it("asks the next page at the requested offset and reports whether more exist", async () => {
    mocks.loadOweGroupDetail.mockResolvedValue({
      group: { id: GROUP },
      members: [],
      movements: [],
      balances: new Map(),
      movementsHasMore: true,
    });

    const page = await loadMoreMovementsAction(GROUP, 50);

    expect(mocks.loadOweGroupDetail).toHaveBeenCalledWith(USER.id, GROUP, { offset: 50 });
    expect(page).toEqual({ rows: [], hasMore: true });
  });

  it("answers an empty page for an invalid id without reading data", async () => {
    const page = await loadMoreMovementsAction("nope", 0);

    expect(page).toEqual({ rows: [], hasMore: false });
    expect(mocks.loadOweGroupDetail).not.toHaveBeenCalled();
  });
});
