import { updateTaskSchema } from "@027apps/todo/domain/schemas.js";
import { handle } from "@/lib/todo";
import { deleteTaskCase, getTaskCase, updateTaskCase, type TaskPatch } from "@/lib/todo-cases";

/** GET /api/v1/notnow/tasks/{id} — the task and the history of its periods. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:read"], rateLimit: { identity: "user", limit: 120 } },
    ({ todo, caller }) => getTaskCase({ todo, caller }, { task_id: id }),
  );
}

/** PATCH /api/v1/notnow/tasks/{id} — free: any member; held: only its holder. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 }, schema: updateTaskSchema },
    ({ todo, caller, ctx }) =>
      updateTaskCase({ todo, caller }, { ...(ctx.body as TaskPatch), task_id: id }),
  );
}

/** DELETE /api/v1/notnow/tasks/{id} — only while pending. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 } },
    ({ todo, caller }) => deleteTaskCase({ todo, caller }, { task_id: id }),
  );
}
