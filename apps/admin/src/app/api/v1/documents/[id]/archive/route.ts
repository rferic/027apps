import { archiveSchema } from "@/lib/document-schemas";
import { handleDocuments, json } from "@/lib/documents";
import { archiveCase } from "@/lib/document-cases";

/** POST /api/v1/documents/{id}/archive — archive or unarchive without touching `state`. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleDocuments(
    req,
    {
      ids: { id },
      scopes: ["documents:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: archiveSchema,
    },
    async ({ documents, userId, ctx }) =>
      json(
        await archiveCase(
          { documents },
          {
            userId,
            documentId: id,
            archived: (ctx.body as { archived: boolean }).archived,
            idempotencyKey: req.headers.get("idempotency-key"),
          },
        ),
      ),
  );
}
