import { handleMcpRoute } from "@/lib/mcp/handler";

/**
 * `POST /mcp/{module}` — one module's tools by public name (`notnow`,
 * `owe-no`), like `/api/v1/{module}`. Short tool names, no prefix.
 */
export async function POST(req: Request, ctx: { params: Promise<{ module: string }> }) {
  const { module } = await ctx.params;
  return handleMcpRoute(req, module);
}

/** Stateless MCP has no standalone SSE stream; the shared handler answers 405. */
export async function GET(req: Request, ctx: { params: Promise<{ module: string }> }) {
  const { module } = await ctx.params;
  return handleMcpRoute(req, module);
}

/** Stateless MCP has no session to delete; the shared handler answers 405. */
export async function DELETE(req: Request, ctx: { params: Promise<{ module: string }> }) {
  const { module } = await ctx.params;
  return handleMcpRoute(req, module);
}
