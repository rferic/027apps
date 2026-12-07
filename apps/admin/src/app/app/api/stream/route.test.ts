import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PanelIdentity } from "@/lib/panel-guard";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  // `connection()` needs a request store the unit test does not have; the
  // handler's own behavior is what this file checks.
  return { ...actual, connection: async () => undefined };
});

const state = vi.hoisted(() => ({
  identity: {} as unknown,
  enabled: true,
  allowed: true,
}));

vi.mock("@/lib/panel-guard", () => ({
  loadPanelIdentity: async () => state.identity,
}));

vi.mock("@/lib/app/live-updates", () => ({
  loadLiveUpdatesEnabled: async () => state.enabled,
  loadLiveScreenAccess: async () => state.allowed,
  loadLiveMarker: async () => "m1",
}));

const stream = vi.hoisted(() => ({ liveStreamResponse: vi.fn() }));
vi.mock("@/lib/app/live-stream", () => ({
  liveStreamResponse: (...args: unknown[]) => stream.liveStreamResponse(...args),
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({ deps: { rateLimitStorage: {} } }),
}));

const limits = vi.hoisted(() => ({
  checkLiveIdentity: vi.fn(),
  checkLivePair: vi.fn(),
}));
vi.mock("@/lib/app/live-limit", () => ({
  checkLiveIdentity: limits.checkLiveIdentity,
  checkLivePair: limits.checkLivePair,
}));

import { GET } from "./route";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

const GROUP = "11111111-1111-4111-8111-111111111111";

const signedIn: PanelIdentity = { kind: "user", user: USER };

function request(
  url: string,
  init?: { headers?: Record<string, string>; method?: string },
): NextRequest {
  return new NextRequest(`http://localhost${url}`, init);
}

function channel(query = `screen=owe-no&id=${GROUP}`): NextRequest {
  return request(`/app/api/stream?${query}`);
}

beforeEach(() => {
  state.identity = signedIn;
  state.enabled = true;
  state.allowed = true;
  for (const mock of Object.values(limits)) {
    mock.mockReset();
    mock.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
  }
  stream.liveStreamResponse.mockReset();
  stream.liveStreamResponse.mockReturnValue(
    new Response(": open\n\n", { headers: { "content-type": "text/event-stream" } }),
  );
});

describe("GET /app/api/stream", () => {
  it("answers 401 without a session instead of redirecting", async () => {
    state.identity = { kind: "anonymous" };

    const response = await GET(channel());

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "unauthorized" } });
    expect(stream.liveStreamResponse).not.toHaveBeenCalled();
  });

  it("answers 404 when the instance switch is off", async () => {
    state.enabled = false;

    const response = await GET(channel());

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(stream.liveStreamResponse).not.toHaveBeenCalled();
  });

  it("answers 400 for a screen it does not know", async () => {
    expect((await GET(channel("screen=panel"))).status).toBe(400);
  });

  it("answers 404 for an id that is not a uuid", async () => {
    expect((await GET(channel("screen=owe-no&id=not-a-uuid"))).status).toBe(404);
    expect(state.allowed).toBe(true);
  });

  it("answers the same 404 for a resource the caller cannot read", async () => {
    state.allowed = false;

    const response = await GET(channel());

    expect(response.status).toBe(404);
    expect(stream.liveStreamResponse).not.toHaveBeenCalled();
  });

  it("answers 429 when the member holds too many channels", async () => {
    limits.checkLiveIdentity.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 });

    const response = await GET(channel());

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("120");
    await expect(response.json()).resolves.toMatchObject({ error: { code: "rate_limited" } });
    expect(stream.liveStreamResponse).not.toHaveBeenCalled();
  });

  it("answers 429 when the group already has too many viewers", async () => {
    limits.checkLivePair.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });

    const response = await GET(channel());

    expect(response.status).toBe(429);
    expect(stream.liveStreamResponse).not.toHaveBeenCalled();
  });

  it("streams with the revision the browser reconnected with", async () => {
    const response = await GET(channel());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");

    // The header is authoritative on a browser reconnection.
    await GET(
      request(`/app/api/stream?screen=todo&id=${GROUP}&since=query-rev`, {
        headers: { "last-event-id": "header-rev" },
      }),
    );

    const options = stream.liveStreamResponse.mock.calls[1]![0] as {
      since: string | null;
      signal: AbortSignal;
    };
    expect(options.since).toBe("header-rev");
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it("falls back to the query revision on an explicit reopen", async () => {
    await GET(request(`/app/api/stream?screen=todo&id=${GROUP}&since=query-rev`));

    const options = stream.liveStreamResponse.mock.calls[0]![0] as { since: string | null };
    expect(options.since).toBe("query-rev");
  });
});
