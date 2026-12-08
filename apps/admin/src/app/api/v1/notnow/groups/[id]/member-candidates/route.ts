import { memberCandidates } from "@027apps/todo/domain/groups.js";
import { handle, json } from "@/lib/todo";

/**
 * GET /api/v1/notnow/groups/{id}/member-candidates?q=…
 *
 * The owner's picker: registered, active people whose name matches `q` and who
 * are not in the group yet. The domain owns the gate and the validation, so a
 * missing query is refused like a short one.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["groups:write"], rateLimit: { identity: "user", limit: 120 } },
    async ({ todo, caller, ctx }) =>
      json({ candidates: await memberCandidates(todo, caller, id, ctx.searchParams.get("q") ?? "") }),
  );
}
