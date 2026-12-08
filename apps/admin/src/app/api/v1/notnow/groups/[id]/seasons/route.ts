import { handle } from "@/lib/todo";
import { listSeasonsCase } from "@/lib/todo-cases";

/** GET /api/v1/notnow/groups/{id}/seasons — the archive. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["power:read"], rateLimit: { identity: "user", limit: 120 } },
    ({ todo, caller }) => listSeasonsCase({ todo, caller }, { group_id: id }),
  );
}
