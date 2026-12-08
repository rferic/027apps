import { handle, idempotencyKey } from "@/lib/todo";
import { requestTaskCase } from "@/lib/todo-cases";

/** POST /api/v1/notnow/tasks/{id}/requests — ask the holder for it. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    {
      ids: { id },
      scopes: ["tasks:write"],
      rateLimit: { identity: "user", limit: 20, windowSeconds: 3600, bucket: "todo-request" },
      moduleSettings: true,
    },
    ({ todo, caller }) =>
      requestTaskCase({ todo, caller }, { task_id: id, idempotency_key: idempotencyKey(req) }),
  );
}
