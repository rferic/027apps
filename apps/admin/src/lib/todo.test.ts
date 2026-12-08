import { describe, expect, it } from "vitest";
import { canonicalRoute } from "./todo";

/**
 * The rewrite in `next.config.ts` keeps `/api/v1/todo` working, but the route
 * handler still sees the URL the client called. The door keys the rate limit on
 * that route, so the alias has to be normalized: alternating the two paths must
 * not double a client's budget.
 */
describe("canonicalRoute", () => {
  it("maps the deprecated /api/v1/todo alias onto the public /api/v1/notnow route", () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    const canonical = canonicalRoute(
      new Request(`http://localhost/api/v1/notnow/groups/${id}/tasks`),
    );
    const alias = canonicalRoute(new Request(`http://localhost/api/v1/todo/groups/${id}/tasks`));

    expect(alias).toBe(canonical);
    expect(canonical).toBe("GET /api/v1/notnow/groups/:id/tasks");
  });

  it("keeps the method in the key, so a read never spends a write's budget", () => {
    expect(
      canonicalRoute(new Request("http://localhost/api/v1/todo/groups", { method: "POST" })),
    ).toBe("POST /api/v1/notnow/groups");
  });

  it("leaves every other route untouched", () => {
    expect(canonicalRoute(new Request("http://localhost/api/v1/owe-no/groups"))).toBe(
      "GET /api/v1/owe-no/groups",
    );
    expect(canonicalRoute(new Request("http://localhost/api/v1/todoey"))).toBe(
      "GET /api/v1/todoey",
    );
  });
});
