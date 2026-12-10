import { handle } from "@/lib/todo";
import { claimTaskCase } from "@/lib/todo-cases";

/** POST /api/v1/notnow/tasks/{id}/claim — take a free task. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 } },
    ({ todo, caller }) => claimTaskCase({ todo, caller }, { task_id: id }),
  );
}
