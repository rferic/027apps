import { handle, idempotencyKey } from "@/lib/todo";
import { completeTaskCase } from "@/lib/todo-cases";

/** POST /api/v1/notnow/tasks/{id}/complete — only its holder. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 } },
    ({ todo, caller }) =>
      completeTaskCase({ todo, caller }, { task_id: id, idempotency_key: idempotencyKey(req) }),
  );
}
