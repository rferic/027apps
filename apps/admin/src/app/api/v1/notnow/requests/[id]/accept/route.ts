import { handle } from "@/lib/todo";
import { acceptRequestCase } from "@/lib/todo-cases";

/** POST /api/v1/notnow/requests/{id}/accept — the holder hands the task over. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 } },
    ({ todo, caller }) => acceptRequestCase({ todo, caller }, { request_id: id }),
  );
}
