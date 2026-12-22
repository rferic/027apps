import { emptyBodySchema } from "@/lib/document-schemas";
import { handleDocuments, json } from "@/lib/papers";
import { disableEventCase, enableEventCase } from "@/lib/paper-cases";

/** POST /api/v1/papers/{id}/event — turn alerts on and link (or regenerate) the event. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleDocuments(
    req,
    {
      ids: { id },
      scopes: ["papers:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: emptyBodySchema,
    },
    async ({ documents, userId, locale }) =>
      json(
        await enableEventCase(
          { documents },
          {
            userId,
            documentId: id,
            locale,
            idempotencyKey: req.headers.get("idempotency-key"),
          },
        ),
      ),
  );
}

/** DELETE /api/v1/papers/{id}/event — turn alerts off and unlink the event. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleDocuments(
    req,
    { ids: { id }, scopes: ["papers:read_write"], rateLimit: { identity: "user", limit: 60 } },
    async ({ documents, userId, locale }) =>
      json(
        await disableEventCase(
          { documents },
          {
            userId,
            documentId: id,
            locale,
            idempotencyKey: req.headers.get("idempotency-key"),
          },
        ),
      ),
  );
}
