import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getInfra: vi.fn(),
  readMaintenanceMode: vi.fn(),
  checkRateLimit: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({ getInfra: mocks.getInfra }));
vi.mock("@/lib/maintenance", () => ({ readMaintenanceMode: mocks.readMaintenanceMode }));
vi.mock("@027apps/core/api/rate-limit.js", () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

import { appWriteBlock } from "./write-guard";

function infra(writePerMinute: number | null = 10) {
  return {
    deps: { rateLimitStorage: { increment: vi.fn() } },
    settingsDeps: {
      db: {
        query: vi.fn(async () => ({
          rows: writePerMinute === null ? [] : [{ value: writePerMinute }],
        })),
      },
    },
  };
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getInfra.mockResolvedValue(infra());
  mocks.readMaintenanceMode.mockResolvedValue(false);
  mocks.checkRateLimit.mockResolvedValue({
    allowed: true,
    count: 1,
    limit: 10,
    retryAfterSeconds: 60,
  });
});

describe("appWriteBlock", () => {
  it("blocks every write while the instance is in maintenance", async () => {
    mocks.readMaintenanceMode.mockResolvedValue(true);

    await expect(appWriteBlock("u-1")).resolves.toBe("maintenance");
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
  });

  it("spends the instance write budget per user", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      count: 11,
      limit: 10,
      retryAfterSeconds: 42,
    });

    await expect(appWriteBlock("u-1")).resolves.toBe("rate_limited");
    expect(mocks.checkRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      "app-write:u-1",
      { limit: 10, windowSeconds: 60 },
    );
  });

  it("uses the configured limit, not only the default", async () => {
    mocks.getInfra.mockResolvedValue(infra(25));

    await appWriteBlock("u-1");

    expect(mocks.checkRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      "app-write:u-1",
      { limit: 25, windowSeconds: 60 },
    );
  });

  it("lets the write through when maintenance is off and the budget remains", async () => {
    await expect(appWriteBlock("u-1")).resolves.toBeNull();
  });
});
