import { createTaskSchema, taskQuerySchema } from "@027apps/todo/domain/schemas.js";
import { handle, idempotencyKey, parseQuery } from "@/lib/todo";
import { createTaskCase, listTasksCase, type TaskBody } from "@/lib/todo-cases";

/** GET /api/v1/notnow/groups/{id}/tasks — filters and a cursor. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:read"], rateLimit: { identity: "user", limit: 120 } },
    ({ todo, caller }) => listTasksCase({ todo, caller }, { group_id: id, ...parseQuery(taskQuerySchema, req) }),
  );
}

/** POST /api/v1/notnow/groups/{id}/tasks — a post-it in this group. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 }, schema: createTaskSchema, moduleSettings: true },
    ({ todo, caller, ctx }) =>
      createTaskCase(
        { todo, caller },
        { ...(ctx.body as TaskBody), group_id: id, idempotency_key: idempotencyKey(req) },
      ),
  );
}
