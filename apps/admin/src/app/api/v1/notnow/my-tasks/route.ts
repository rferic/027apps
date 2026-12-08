import { listMyTasks } from "@027apps/todo/domain/tasks.js";
import { handle, json } from "@/lib/todo";

/** GET /api/v1/notnow/my-tasks — the caller's tasks in every group, done included. */
export async function GET(req: Request) {
  return handle(req, { scopes: ["tasks:read"], rateLimit: { identity: "user", limit: 120 } }, async ({ todo, caller }) => {
    return json({ tasks: await listMyTasks(todo, caller) });
  });
}
