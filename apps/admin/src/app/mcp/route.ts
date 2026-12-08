import { handleMcpRoute } from "@/lib/mcp/handler";

/**
 * `POST /mcp` — the aggregate MCP endpoint: JSON-RPC over HTTP for every
 * module this API key may use. Tool names are `<module>__<tool>` so two
 * modules with the same tool name never collide.
 */
export async function POST(req: Request) {
  return handleMcpRoute(req);
}

/** Stateless MCP has no standalone SSE stream; the shared handler answers 405. */
export async function GET(req: Request) {
  return handleMcpRoute(req);
}

/** Stateless MCP has no session to delete; the shared handler answers 405. */
export async function DELETE(req: Request) {
  return handleMcpRoute(req);
}
