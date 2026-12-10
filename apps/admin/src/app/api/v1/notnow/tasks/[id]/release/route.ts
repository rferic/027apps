import { handle } from "@/lib/todo";
import { releaseTaskCase } from "@/lib/todo-cases";

/** POST /api/v1/notnow/tasks/{id}/release — hand it back to the group. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 } },
    ({ todo, caller }) => releaseTaskCase({ todo, caller }, { task_id: id }),
  );
}
