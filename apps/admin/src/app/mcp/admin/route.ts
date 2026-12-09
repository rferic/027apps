import { handleMcpRoute } from "@/lib/mcp/handler";

/**
 * `POST /mcp/admin` — the instance administration plane. It requires a service
 * key (`027_svc_`) with an administration role and, until the administration
 * catalogue exists, publishes zero tools. A caller without the role gets the
 * same uniform 404 a hidden module gets.
 */
export async function POST(req: Request) {
  return handleMcpRoute(req, "admin");
}

/** Stateless MCP has no standalone SSE stream; the shared handler answers 405. */
export async function GET(req: Request) {
  return handleMcpRoute(req, "admin");
}

/** Stateless MCP has no session to delete; the shared handler answers 405. */
export async function DELETE(req: Request) {
  return handleMcpRoute(req, "admin");
}
