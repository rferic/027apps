import { handle } from "@/lib/todo";
import { listMyTasksCase } from "@/lib/todo-cases";

/** GET /api/v1/notnow/my-tasks — the caller's tasks in every group, done included. */
export async function GET(req: Request) {
  return handle(
    req,
    { scopes: ["tasks:read"], rateLimit: { identity: "user", limit: 120 } },
    listMyTasksCase,
  );
}
