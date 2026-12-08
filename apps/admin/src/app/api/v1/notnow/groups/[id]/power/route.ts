import { handle } from "@/lib/todo";
import { powerBoardCase } from "@/lib/todo-cases";

/** GET /api/v1/notnow/groups/{id}/power — the season in progress. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["power:read"], rateLimit: { identity: "user", limit: 120 } },
    ({ todo, caller }) => powerBoardCase({ todo, caller }, { group_id: id }),
  );
}
