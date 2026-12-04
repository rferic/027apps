import { describe, expect, it, vi } from "vitest";
import { createSessionCache, type UserLookup } from "./session-cache";

const alice = { id: "u1", email: "alice@test.local" };

function lookup(user: { id: string; email: string | null } | null, error: UserLookup["error"] = null): UserLookup {
  return { data: { user }, error };
}

describe("createSessionCache", () => {
  it("asks once per token inside the window", async () => {
    let clock = 1_000;
    const fetchUser = vi.fn(async () => lookup(alice));
    const getUser = createSessionCache(fetchUser, { ttlMs: 30_000, now: () => clock });

    expect(await getUser("jwt-a")).toEqual(lookup(alice));
    clock += 20_000;
    expect(await getUser("jwt-a")).toEqual(lookup(alice));
    expect(fetchUser).toHaveBeenCalledTimes(1);
  });

  it("asks again once the window passed", async () => {
    let clock = 1_000;
    const fetchUser = vi.fn(async () => lookup(alice));
    const getUser = createSessionCache(fetchUser, { ttlMs: 30_000, now: () => clock });

    await getUser("jwt-a");
    clock += 30_001;
    await getUser("jwt-a");
    expect(fetchUser).toHaveBeenCalledTimes(2);
  });

  it("never caches a failure, so the resolver can judge it again", async () => {
    const fetchUser = vi.fn(async () => lookup(null, { message: "upstream", status: 503 }));
    const getUser = createSessionCache(fetchUser, { ttlMs: 30_000 });

    await getUser("jwt-a");
    await getUser("jwt-a");
    expect(fetchUser).toHaveBeenCalledTimes(2);
  });

  it("keeps tokens apart", async () => {
    const fetchUser = vi.fn(async (jwt: string) =>
      lookup(jwt === "jwt-a" ? alice : { id: "u2", email: "bob@test.local" }),
    );
    const getUser = createSessionCache(fetchUser, { ttlMs: 30_000 });

    expect((await getUser("jwt-a")).data.user?.id).toBe("u1");
    expect((await getUser("jwt-b")).data.user?.id).toBe("u2");
    expect(fetchUser).toHaveBeenCalledTimes(2);
  });

  it("does not grow without bound", async () => {
    const fetchUser = vi.fn(async (jwt: string) => lookup({ id: jwt, email: null }));
    const getUser = createSessionCache(fetchUser, { ttlMs: 30_000, max: 2 });

    await getUser("a");
    await getUser("b");
    await getUser("c");
    await getUser("a");
    expect(fetchUser).toHaveBeenCalledTimes(4);
  });
});
