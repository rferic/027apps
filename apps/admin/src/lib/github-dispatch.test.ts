import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchWorkflow } from "./github-dispatch";

const original = process.env;
afterEach(() => {
  process.env = { ...original };
});

function fetchOf(status: number) {
  return vi.fn(async () => new Response(null, { status }));
}

describe("dispatchWorkflow", () => {
  it("returns a typed not_configured error without a token, never a 500", async () => {
    process.env = { ...original, GITHUB_DISPATCH_TOKEN: "" };
    const result = await dispatchWorkflow("backup.yml");
    expect(result).toEqual({ ok: false, code: "not_configured" });
  });

  it("posts to the repository workflow URL with the token and inputs", async () => {
    process.env = { ...original, GITHUB_DISPATCH_TOKEN: "pat" };
    const fetchImpl = fetchOf(204);
    const result = await dispatchWorkflow("backup.yml", { run_id: "r1" }, fetchImpl as never);
    expect(result).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://api.github.com/repos/rferic/027apps/actions/workflows/backup.yml/dispatches",
    );
    expect(init.headers).toMatchObject({
      authorization: "Bearer pat",
      accept: "application/vnd.github+json",
    });
    expect(JSON.parse(String(init.body))).toEqual({ ref: "main", inputs: { run_id: "r1" } });
  });

  it("never leaks the token or the body in a GitHub failure", async () => {
    process.env = { ...original, GITHUB_DISPATCH_TOKEN: "secret-pat" };
    const result = await dispatchWorkflow("backup.yml", {}, fetchOf(422) as never);
    expect(result).toEqual({ ok: false, code: "dispatch_failed", status: 422 });
    expect(JSON.stringify(result)).not.toContain("secret-pat");
  });

  it("turns a network failure into dispatch_failed", async () => {
    process.env = { ...original, GITHUB_DISPATCH_TOKEN: "pat" };
    const failing = vi.fn(async () => {
      throw new Error("network");
    });
    expect(await dispatchWorkflow("backup.yml", {}, failing as never)).toEqual({
      ok: false,
      code: "dispatch_failed",
    });
  });
});
