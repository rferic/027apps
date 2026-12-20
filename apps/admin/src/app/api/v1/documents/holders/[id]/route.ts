import { updateHolderSchema } from "@/lib/document-schemas";
import { handleDocuments, json } from "@/lib/documents";
import { deleteHolderCase, updateHolderCase } from "@/lib/document-cases";

/** PATCH /api/v1/documents/holders/{id} — rename, link/unlink user or archive. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleDocuments(
    req,
    {
      ids: { id },
      scopes: ["documents:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: updateHolderSchema,
    },
    async ({ documents, userId, ctx }) =>
      json(
        await updateHolderCase(
          { documents },
          {
            userId,
            holderId: id,
            body: ctx.body as Parameters<typeof updateHolderCase>[1]["body"],
            idempotencyKey: req.headers.get("idempotency-key"),
          },
        ),
      ),
  );
}

/** DELETE /api/v1/documents/holders/{id} — deletes an empty holder; with documents it is refused. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleDocuments(
    req,
    { ids: { id }, scopes: ["documents:read_write"], rateLimit: { identity: "user", limit: 60 } },
    async ({ documents, userId }) => {
      await deleteHolderCase(
        { documents },
        { userId, holderId: id, idempotencyKey: req.headers.get("idempotency-key") },
      );
      return { status: 204, body: null };
    },
  );
}
