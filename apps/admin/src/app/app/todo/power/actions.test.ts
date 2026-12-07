import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  closeTodoSeason: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/todo", () => ({ closeTodoSeason: mocks.closeTodoSeason }));

import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { closeSeasonAction, type SeasonState } from "./actions";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const GROUP = "11111111-1111-4111-8111-111111111111";
const INITIAL: SeasonState = { status: "idle" };

function form(groupId = GROUP): FormData {
  const data = new FormData();
  data.set("group", groupId);
  return data;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
});

describe("closeSeasonAction", () => {
  it("archives the season through the use case and refreshes", async () => {
    const state = await closeSeasonAction(INITIAL, form());

    expect(state).toEqual({ status: "success" });
    expect(mocks.closeTodoSeason).toHaveBeenCalledWith(USER, GROUP);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a season that is already closed instead of closing it twice", async () => {
    mocks.closeTodoSeason.mockRejectedValue(
      new TodoDomainError("season_closed", "the season was already closed"),
    );

    expect(await closeSeasonAction(INITIAL, form())).toEqual({
      status: "error",
      failure: "closed",
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refuses a caller who is not the owner", async () => {
    mocks.closeTodoSeason.mockRejectedValue(
      new TodoDomainError("forbidden", "only the owner manages the group"),
    );

    expect(await closeSeasonAction(INITIAL, form())).toEqual({
      status: "error",
      failure: "owner",
    });
  });

  it("refuses a malformed id before reaching the use case", async () => {
    const state = await closeSeasonAction(INITIAL, form("not-a-uuid"));

    expect(state).toEqual({ status: "error", failure: "failed" });
    expect(mocks.closeTodoSeason).not.toHaveBeenCalled();
  });
});
