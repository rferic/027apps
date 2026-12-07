import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoSeasons: vi.fn(),
  loadTodoSeason: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/todo", () => ({
  loadTodoSeasons: mocks.loadTodoSeasons,
  loadTodoSeason: mocks.loadTodoSeason,
}));
vi.mock("@/components/app/todo/focus-refresh", () => ({ FocusRefresh: () => null }));
vi.mock("@/components/app/todo/power/close-season", () => ({
  CloseSeason: (props: { groupId: string; labels: { close: string; hint: string } }) =>
    `CLOSE|${props.groupId}|${props.labels.close}|${props.labels.hint}`,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import TodoSeasonsPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const GROUP = "11111111-1111-4111-8111-111111111111";

function group(overrides: Record<string, unknown> = {}) {
  return {
    id: GROUP,
    name: "Casa",
    kind: "group" as const,
    ownerId: "u-1",
    timezone: "Europe/Madrid",
    powerEnabled: true,
    powerPeriod: "infinite" as const,
    seasonNumber: 3,
    seasonStartedOn: "2026-12-01",
    ...overrides,
  };
}

function season(number: number, closedOn: string | null) {
  return { number, period: "infinite" as const, startedOn: "2026-12-01", closedOn };
}

async function render(query: { season?: string } = {}): Promise<string> {
  return renderToStaticMarkup(
    await TodoSeasonsPage({
      params: Promise.resolve({ id: GROUP }),
      searchParams: Promise.resolve(query),
    }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadTodoSeasons.mockResolvedValue({
    group: group(),
    seasons: [season(3, null), season(2, "2026-11-30"), season(1, "2026-10-31")],
  });
  mocks.loadTodoSeason.mockResolvedValue({
    group: group(),
    season: {
      number: 2,
      period: "infinite" as const,
      startedOn: "2026-11-01",
      closedOn: "2026-11-30",
      rows: [
        { userId: "u-2", displayName: "Ana", points: 19, tasksDone: 4, position: 1 },
        { userId: "u-1", displayName: "Eric", points: 24, tasksDone: 3, position: 2 },
      ],
    },
  });
});

describe("/app/todo/groups/[id]/seasons", () => {
  it("lists every season, with the open one in progress", async () => {
    const html = await render();

    expect(html).toContain("Season 3");
    expect(html).toContain("In progress");
    expect(html).toContain("Season 2");
    expect(html).toContain("Closed Nov 30, 2026");
    expect(html).toContain(`href="/app/todo/groups/${GROUP}/seasons?season=2"`);
  });

  it("opens a closed season with the ranking it was archived with", async () => {
    const html = await render({ season: "2" });

    expect(html).toContain("Won by Ana");
    expect(html).toContain("19 ⚡");
    // The archive keeps the server's order and the caller's row is marked.
    expect(html.indexOf("Ana")).toBeLessThan(html.indexOf("Eric"));
    expect(html).toContain("app-power-col--me");
  });

  it("lets the owner close the open season of an open-ended list", async () => {
    const html = await render();

    expect(html).toContain(`CLOSE|${GROUP}|Close season|Archives the ranking and starts from zero.`);
  });

  it("does not offer closing to somebody who is not the owner", async () => {
    mocks.loadTodoSeasons.mockResolvedValue({
      group: group({ ownerId: "u-9" }),
      seasons: [season(3, null)],
    });

    const html = await render();

    expect(html).not.toContain("CLOSE|");
  });

  it("explains that a period closes the season by itself", async () => {
    mocks.loadTodoSeasons.mockResolvedValue({
      group: group({ powerPeriod: "monthly" }),
      seasons: [season(3, null)],
    });

    const html = await render();

    expect(html).not.toContain("CLOSE|");
    expect(html).toContain("The season closes by itself when its period ends.");
  });

  it("answers a readable 404 for a list the caller does not belong to", async () => {
    mocks.loadTodoSeasons.mockResolvedValue(null);

    await expect(
      TodoSeasonsPage({
        params: Promise.resolve({ id: GROUP }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("answers 404 for a season that does not exist", async () => {
    mocks.loadTodoSeason.mockResolvedValue(null);

    await expect(render({ season: "9" })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("refuses a season that is not a number", async () => {
    await expect(render({ season: "two" })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadTodoSeason).not.toHaveBeenCalled();
  });
});
