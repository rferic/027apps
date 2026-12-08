import { releaseTask } from "@027apps/todo/domain/tasks.js";
import { handle, json } from "@/lib/todo";

/** POST /api/v1/notnow/tasks/{id}/release — hand it back to the group. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(req, { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 } }, async ({ todo, caller }) =>
    json({ task: await releaseTask(todo, caller, id) }),
  );
}
