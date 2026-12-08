import { handle } from "@/lib/todo";
import { denyRequestCase } from "@/lib/todo-cases";

/** POST /api/v1/notnow/requests/{id}/deny — the holder keeps the task. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 } },
    ({ todo, caller }) => denyRequestCase({ todo, caller }, { request_id: id }),
  );
}
