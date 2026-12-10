import { handleMcpRoute } from "@/lib/mcp/handler";

/**
 * `POST /mcp` — the platform plane: JSON-RPC over HTTP for identity
 * (`me`), module discovery (`list_modules`, `module_tools`) and dispatch
 * (`module_call`). The module endpoints under `/mcp/<slug>` publish the tools
 * themselves.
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
