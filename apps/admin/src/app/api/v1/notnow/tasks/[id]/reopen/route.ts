import { handle } from "@/lib/todo";
import { reopenTaskCase } from "@/lib/todo-cases";

/** POST /api/v1/notnow/tasks/{id}/reopen — undo, only inside the open season. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 10 } },
    ({ todo, caller }) => reopenTaskCase({ todo, caller }, { task_id: id }),
  );
}
