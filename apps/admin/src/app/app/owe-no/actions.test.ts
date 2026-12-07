import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  requireAppSession: vi.fn(),
  addOweMovement: vi.fn(),
  updateOweMovement: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/owe-no", () => ({
  addOweMovement: mocks.addOweMovement,
  updateOweMovement: mocks.updateOweMovement,
}));

import { saveExpenseAction, type ExpenseFormState } from "./actions";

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
  data.append("participants", MEMBER);
  data.append("participants", OTHER);
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
});

describe("saveExpenseAction", () => {
  it("creates the expense through the use case and refreshes the route", async () => {
    const state = await saveExpenseAction(INITIAL, form());

    expect(state).toEqual({ status: "success", key: "new" });
    expect(mocks.addOweMovement).toHaveBeenCalledWith(USER.id, GROUP, {
      kind: "expense",
      description: "Supermercado",
      amount_minor: 3615,
      occurred_on: "2026-12-07",
      paid_by: MEMBER,
      participants: [{ memberId: MEMBER }, { memberId: OTHER }],
    });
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
    );
  });

  it("turns a domain refusal into a form error and does not refresh", async () => {
    mocks.addOweMovement.mockRejectedValue(new Error("forbidden"));

    const state = await saveExpenseAction(INITIAL, form());

    expect(state).toEqual({ status: "error", key: "new" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("requires a session: the action is a public endpoint", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(saveExpenseAction(INITIAL, form())).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.addOweMovement).not.toHaveBeenCalled();
  });
});
