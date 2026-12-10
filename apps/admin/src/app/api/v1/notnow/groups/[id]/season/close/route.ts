import { handle } from "@/lib/todo";
import { closeSeasonCase } from "@/lib/todo-cases";

/** POST /api/v1/notnow/groups/{id}/season/close — archive the ranking and reset. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["groups:write"], rateLimit: { identity: "user", limit: 5, windowSeconds: 3600, bucket: "todo-season-close" } },
    ({ todo, caller }) => closeSeasonCase({ todo, caller }, { group_id: id }),
  );
}
