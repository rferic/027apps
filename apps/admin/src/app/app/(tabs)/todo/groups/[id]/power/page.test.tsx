import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoPower: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/todo", () => ({ loadTodoPower: mocks.loadTodoPower }));
vi.mock("@/components/app/todo/focus-refresh", () => ({ FocusRefresh: () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import TodoPowerPage from "./page";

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
    seasonNumber: 2,
    seasonStartedOn: "2026-12-01",
    ...overrides,
  };
}

function row(input: {
  userId: string | null;
  displayName: string;
  points: number;
  tasksDone: number;
  position: number;
}) {
  return input;
}

async function render(): Promise<string> {
  return renderToStaticMarkup(
    await TodoPowerPage({ params: Promise.resolve({ id: GROUP }) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadTodoPower.mockResolvedValue({
    group: group(),
    board: {
      seasonNumber: 2,
      period: "infinite" as const,
      startedOn: "2026-12-01",
      // The server's order: Ana has more points but the server still ranks her
      // second, and the page must not sort that again.
      rows: [
        row({ userId: "u-1", displayName: "Eric", points: 24, tasksDone: 2, position: 1 }),
        row({ userId: "u-2", displayName: "Ana", points: 30, tasksDone: 3, position: 2 }),
        row({ userId: "u-3", displayName: "Javier", points: 11, tasksDone: 1, position: 3 }),
        row({ userId: "u-4", displayName: "Marta", points: 4, tasksDone: 1, position: 4 }),
      ],
    },
  });
});

describe("/app/todo/groups/[id]/power", () => {
  it("paints the ranking in the order the server sent, with its totals", async () => {
    const html = await render();

    expect(html).toContain("Season 2");
    expect(html).toContain("Endless");
    expect(html).toContain("69 ⚡ · 7 tasks done");

    // Second, first, third on the podium; the fourth in the ranking below.
    const ana = html.indexOf("Ana");
    const eric = html.indexOf("Eric");
    const javier = html.indexOf("Javier");
    const marta = html.indexOf("Marta");
    expect(ana).toBeGreaterThan(-1);
    expect(ana).toBeLessThan(eric);
    expect(eric).toBeLessThan(javier);
    expect(javier).toBeLessThan(marta);
    expect(html).toContain("app-power-col--me");
  });

  it("explains a list that does not play the power game", async () => {
    mocks.loadTodoPower.mockResolvedValue({ group: group({ powerEnabled: false }), board: null });

    const html = await render();

    expect(html).toContain("This list does not play the power game.");
    expect(html).not.toContain("app-power-podium");
  });

  it("offers the archive from the results", async () => {
    const html = await render();

    expect(html).toContain(`href="/app/todo/groups/${GROUP}/seasons"`);
    expect(html).toContain("Past seasons");
  });

  it("answers a readable 404 for a list the caller does not belong to", async () => {
    mocks.loadTodoPower.mockResolvedValue(null);

    await expect(TodoPowerPage({ params: Promise.resolve({ id: GROUP }) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });

  it("refuses a malformed id before reading anything", async () => {
    await expect(
      TodoPowerPage({ params: Promise.resolve({ id: "not-a-uuid" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadTodoPower).not.toHaveBeenCalled();
  });
});
