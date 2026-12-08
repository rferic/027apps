import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET } from "./route";

/** A season segment is an integer the column can hold, not a PostgreSQL cast (M1). */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const getSeasonMock = vi.fn();

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/todo/domain/power.js", () => ({
  getSeason: (...args: unknown[]) => getSeasonMock(...args),
}));

const GROUP = "11111111-1111-4111-8111-111111111111";

function call(id: string, number: string): Promise<Response> {
  return GET(new Request(`http://localhost/api/v1/notnow/groups/${id}/seasons/${number}`), {
    params: Promise.resolve({ id, number }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["power:read"];
  getSeasonMock.mockResolvedValue({ number: 1, rows: [] });
});

describe("GET /api/v1/notnow/groups/{id}/seasons/{number}", () => {
  it("answers 404 for a season that is not a number", async () => {
    const response = await call(GROUP, "not-a-number");
    expect(response.status).toBe(404);
    expect(getSeasonMock).not.toHaveBeenCalled();
  });

  it("answers 404 for a number an integer column cannot hold", async () => {
    const response = await call(GROUP, "99999999999999999999");
    expect(response.status).toBe(404);
    expect(getSeasonMock).not.toHaveBeenCalled();
  });

  it("asks the domain for a real season number", async () => {
    const response = await call(GROUP, "2");
    expect(response.status).toBe(200);
    expect(getSeasonMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), GROUP, 2);
  });
});
