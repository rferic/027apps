import { updateDocumentSchema } from "@/lib/document-schemas";
import { handleDocuments, json } from "@/lib/documents";
import {
  deleteDocumentCase,
  getDocumentCase,
  updateDocumentCase,
} from "@/lib/document-cases";

/** GET /api/v1/documents/{id} — detail without the full number, with the link view. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleDocuments(
    req,
    { ids: { id }, scopes: ["documents:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ documents, userId, locale }) =>
      json(await getDocumentCase({ documents }, { userId, documentId: id, locale })),
  );
}

/** PATCH /api/v1/documents/{id} — edit; honours an optional Idempotency-Key. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleDocuments(
    req,
    {
      ids: { id },
      scopes: ["documents:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: updateDocumentSchema,
    },
    async ({ documents, userId, locale, ctx }) =>
      json(
        await updateDocumentCase(
          { documents },
          {
            userId,
            documentId: id,
            body: ctx.body as Parameters<typeof updateDocumentCase>[1]["body"],
            locale,
            idempotencyKey: req.headers.get("idempotency-key"),
          },
        ),
      ),
  );
}

/** DELETE /api/v1/documents/{id} — unlink the event first, then delete the document. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleDocuments(
    req,
    { ids: { id }, scopes: ["documents:read_write"], rateLimit: { identity: "user", limit: 60 } },
    async ({ documents, userId }) => {
      await deleteDocumentCase(
        { documents },
        { userId, documentId: id, idempotencyKey: req.headers.get("idempotency-key") },
      );
      return { status: 204, body: null };
    },
  );
}
