import { handle } from "@/lib/todo";
import { getSeasonCase } from "@/lib/todo-cases";

/** GET /api/v1/notnow/groups/{id}/seasons/{number} — one archived ranking. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string; number: string }> },
) {
  const { id, number } = await params;
  const season = Number(number);
  return handle(
    req,
    { ids: { id }, numbers: { number }, scopes: ["power:read"], rateLimit: { identity: "user", limit: 120 } },
    ({ todo, caller }) => getSeasonCase({ todo, caller }, { group_id: id, number: season }),
  );
}
