import { deleteTask, getTask, listOccurrences, updateTask } from "@027apps/todo/domain/tasks.js";
import { updateTaskSchema } from "@027apps/todo/domain/schemas.js";
import { handle, json } from "@/lib/todo";

/** GET /api/v1/notnow/tasks/{id} — the task and the history of its periods. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(req, { ids: { id }, scopes: ["tasks:read"], rateLimit: { identity: "user", limit: 120 } }, async ({ todo, caller }) =>
    json({
      task: await getTask(todo, caller, id),
      occurrences: await listOccurrences(todo, caller, id),
    }),
  );
}

/** PATCH /api/v1/notnow/tasks/{id} — free: any member; held: only its holder. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 }, schema: updateTaskSchema },
    async ({ todo, caller, ctx }) => {
      const body = ctx.body as {
        title?: string;
        notes?: string | null;
        power?: number | null;
        planned_on?: string | null;
        planned_time?: string | null;
        due_on?: string | null;
        due_time?: string | null;
        repeat_until?: string | null;
      };
      return json({
        task: await updateTask(todo, caller, id, {
          title: body.title,
          notes: body.notes === undefined ? undefined : body.notes,
          power: body.power === undefined ? undefined : body.power,
          plannedOn: body.planned_on === undefined ? undefined : body.planned_on,
          plannedTime: body.planned_time === undefined ? undefined : body.planned_time,
          dueOn: body.due_on === undefined ? undefined : body.due_on,
          dueTime: body.due_time === undefined ? undefined : body.due_time,
          repeatUntil: body.repeat_until === undefined ? undefined : body.repeat_until,
        }),
      });
    },
  );
}

/** DELETE /api/v1/notnow/tasks/{id} — only while pending. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(req, { ids: { id }, scopes: ["tasks:write"], rateLimit: { identity: "user", limit: 30 } }, async ({ todo, caller }) => {
    await deleteTask(todo, caller, id);
    return json({ deleted: true });
  });
}
