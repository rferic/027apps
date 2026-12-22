import { renewalSchema } from "@/lib/document-schemas";
import { handleDocuments, json } from "@/lib/papers";
import { renewalCase } from "@/lib/paper-cases";

/** POST /api/v1/papers/{id}/renewal — start, finish or cancel a renewal cycle. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleDocuments(
    req,
    {
      ids: { id },
      scopes: ["papers:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: renewalSchema,
    },
    async ({ documents, userId, ctx }) =>
      json(
        await renewalCase(
          { documents },
          {
            userId,
            documentId: id,
            body: ctx.body as Parameters<typeof renewalCase>[1]["body"],
            idempotencyKey: req.headers.get("idempotency-key"),
          },
        ),
      ),
  );
}
