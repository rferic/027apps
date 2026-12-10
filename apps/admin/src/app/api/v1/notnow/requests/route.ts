import { requestQuerySchema } from "@027apps/todo/domain/schemas.js";
import { handle, parseQuery } from "@/lib/todo";
import { listRequestsCase } from "@/lib/todo-cases";

/** GET /api/v1/notnow/requests?direction=incoming|outgoing — the inbox. */
export async function GET(req: Request) {
  return handle(
    req,
    { scopes: ["tasks:read"], rateLimit: { identity: "user", limit: 120 } },
    ({ todo, caller }) =>
      listRequestsCase({ todo, caller }, parseQuery(requestQuerySchema, req)),
  );
}
