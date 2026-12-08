import { createGroupSchema } from "@027apps/todo/domain/schemas.js";
import { handle } from "@/lib/todo";
import { createGroupCase, listGroupsCase, type GroupBody } from "@/lib/todo-cases";

/** GET /api/v1/notnow/groups — my lists, in my own order. */
export async function GET(req: Request) {
  return handle(
    req,
    { scopes: ["groups:read"], rateLimit: { identity: "user", limit: 120 } },
    listGroupsCase,
  );
}

/** POST /api/v1/notnow/groups — anyone with the module creates a group. */
export async function POST(req: Request) {
  return handle(
    req,
    { scopes: ["groups:write"], rateLimit: { identity: "user", limit: 10, windowSeconds: 3600, bucket: "todo-group-create" }, schema: createGroupSchema },
    ({ todo, caller, ctx }) => createGroupCase({ todo, caller }, ctx.body as GroupBody),
  );
}
