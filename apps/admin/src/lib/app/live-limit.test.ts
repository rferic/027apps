import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ checkRateLimit: vi.fn() }));

vi.mock("@027apps/core/api/rate-limit.js", () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

import {
  checkLiveIdentity,
  checkLiveIp,
  checkLivePair,
  LIVE_LIMIT_WINDOW_SECONDS,
  LIVE_MAX_PER_IDENTITY,
  LIVE_MAX_PER_IP,
  LIVE_MAX_PER_PAIR,
} from "./live-limit";

beforeEach(() => {
  mocks.checkRateLimit.mockReset();
  mocks.checkRateLimit.mockResolvedValue({
    allowed: true,
    count: 1,
    limit: 1,
    retryAfterSeconds: 60,
  });
});

describe("live channel caps", () => {
  it("counts the channels of one member", async () => {
    await checkLiveIdentity({ increment: vi.fn() }, "u-1");

    expect(mocks.checkRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      "live:user:u-1",
      { limit: LIVE_MAX_PER_IDENTITY, windowSeconds: LIVE_LIMIT_WINDOW_SECONDS },
    );
  });

  it("counts the viewers of one (screen, id) pair", async () => {
    await checkLivePair({ increment: vi.fn() }, "owe-no", "g-1");

    expect(mocks.checkRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      "live:pair:owe-no:g-1",
      { limit: LIVE_MAX_PER_PAIR, windowSeconds: LIVE_LIMIT_WINDOW_SECONDS },
    );
  });

  it("counts the streams of one address at the proxy", async () => {
    await checkLiveIp({ increment: vi.fn() }, "203.0.113.7");

    expect(mocks.checkRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      "live:ip:203.0.113.7",
      { limit: LIVE_MAX_PER_IP, windowSeconds: LIVE_LIMIT_WINDOW_SECONDS },
    );
  });
});
