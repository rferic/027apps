import { leaveGroup } from "@027apps/todo/domain/groups.js";
import { handle } from "@/lib/todo";

/**
 * POST /api/v1/notnow/groups/{id}/leave — a member walks out; the owner cannot.
 * A 204: there is no membership left to answer with.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["groups:write"], rateLimit: { identity: "user", limit: 30 } },
    async ({ todo, caller }) => {
      await leaveGroup(todo, caller, id);
      return { status: 204, body: null };
    },
  );
}
