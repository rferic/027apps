import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoRequests: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/todo", () => ({ loadTodoRequests: mocks.loadTodoRequests }));
vi.mock("@/components/app/todo/focus-refresh", () => ({ FocusRefresh: () => null }));
vi.mock("@/components/app/todo/requests/request-answer", () => ({
  RequestAnswer: (props: { requestId: string; labels: { accept: string; deny: string } }) =>
    `ANSWER|${props.requestId}|${props.labels.accept}|${props.labels.deny}`,
}));

import TodoRequestsPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const INCOMING = "11111111-1111-4111-8111-111111111111";
const OUTGOING = "22222222-2222-4222-8222-222222222222";

function request(overrides: Record<string, unknown> = {}) {
  return {
    id: INCOMING,
    groupId: "33333333-3333-4333-8333-333333333333",
    taskId: "44444444-4444-4444-8444-444444444444",
    requesterId: "u-2",
    state: "pending" as const,
    createdAt: "2026-12-06T10:00:00.000000Z",
    expiresAt: "2026-12-07T18:00:00.000000Z",
    resolvedAt: null,
    taskTitle: "Limpiar el garaje",
    groupName: "Casa",
    requesterName: "Javier",
    ...overrides,
  };
}

async function render(query: { tab?: string } = {}): Promise<string> {
  return renderToStaticMarkup(
    await TodoRequestsPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadTodoRequests.mockImplementation(
    async (_user: unknown, direction: "incoming" | "outgoing") =>
      direction === "incoming" ? [] : [],
  );
});

describe("/app/todo/requests", () => {
  it("shows what others ask of the caller with both answers", async () => {
    mocks.loadTodoRequests.mockImplementation(
      async (_user: unknown, direction: "incoming" | "outgoing") =>
        direction === "incoming" ? [request()] : [],
    );

    const html = await render();

    expect(html).toContain("Requests");
    expect(html).toContain("Asked of me 1");
    expect(html).toContain("«Limpiar el garaje»");
    expect(html).toContain("Javier · Casa");
    expect(html).toContain(`ANSWER|${INCOMING}|Accept|Deny`);
  });

  it("keeps the state visible once the request is answered", async () => {
    mocks.loadTodoRequests.mockImplementation(
      async (_user: unknown, direction: "incoming" | "outgoing") =>
        direction === "incoming" ? [request({ state: "accepted" })] : [],
    );

    const html = await render();

    expect(html).toContain("✓ Accepted");
    expect(html).not.toContain("ANSWER|");
  });

  it("shows the caller their own requests and when they expire", async () => {
    mocks.loadTodoRequests.mockImplementation(
      async (_user: unknown, direction: "incoming" | "outgoing") =>
        direction === "outgoing"
          ? [request({ id: OUTGOING, requesterId: "u-1", groupName: "Viaje a Cádiz" })]
          : [],
    );

    const html = await render({ tab: "sent" });

    expect(html).toContain("«Limpiar el garaje»");
    expect(html).toContain("Viaje a Cádiz · expires Dec 7, 2026 18:00");
    expect(html).toContain("Pending");
    expect(html).not.toContain("ANSWER|");
    expect(html).toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/app\/todo\/requests\?tab=sent"/,
    );
  });

  it("shows the empty state to somebody who belongs to no list", async () => {
    const html = await render();

    expect(html).toContain("No requests yet.");
    expect(html).not.toContain("ANSWER|");
  });

  it("loads nothing without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(TodoRequestsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.loadTodoRequests).not.toHaveBeenCalled();
  });
});
