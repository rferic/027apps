import { beforeEach, describe, expect, it, vi } from "vitest";

const handler = vi.hoisted(() => ({ handleMcpRoute: vi.fn() }));

vi.mock("@/lib/mcp/handler", () => ({
  handleMcpRoute: (...args: unknown[]) => handler.handleMcpRoute(...args),
}));

import * as aggregate from "./route";
import * as modular from "./[module]/route";

beforeEach(() => {
  handler.handleMcpRoute.mockReset();
  handler.handleMcpRoute.mockResolvedValue(new Response("ok"));
});

/**
 * The reported production failure was `405 Method Not Allowed` for `POST /mcp`.
 * A route handler that exists but stops exporting `POST` produces exactly that
 * class of 405 (Next answers the method it does not find), so the export is the
 * contract this file pins. The transport semantics live in `lib/mcp/handler`.
 */
describe("MCP route file", () => {
  it("exports POST on /mcp and /mcp/<module>", () => {
    expect(typeof aggregate.POST).toBe("function");
    expect(typeof modular.POST).toBe("function");
  });

  it("forwards POST /mcp to the shared handler with no module slug", async () => {
    const req = new Request("http://localhost/mcp", { method: "POST", body: "{}" });

    const response = await aggregate.POST(req);

    expect(handler.handleMcpRoute).toHaveBeenCalledWith(req);
    expect(await response.text()).toBe("ok");
  });

  it("forwards POST /mcp/<module> and resolves the slug from params", async () => {
    const req = new Request("http://localhost/mcp/notnow", { method: "POST", body: "{}" });

    await modular.POST(req, { params: Promise.resolve({ module: "notnow" }) });

    expect(handler.handleMcpRoute).toHaveBeenCalledWith(req, "notnow");
  });

  it("forwards GET and DELETE so the handler owns the JSON 405", async () => {
    handler.handleMcpRoute.mockResolvedValue(new Response("no", { status: 405 }));

    const get = await aggregate.GET(new Request("http://localhost/mcp"));
    const del = await aggregate.DELETE(
      new Request("http://localhost/mcp", { method: "DELETE" }),
    );

    expect(get.status).toBe(405);
    expect(del.status).toBe(405);
    expect(handler.handleMcpRoute).toHaveBeenCalledTimes(2);
  });
});
