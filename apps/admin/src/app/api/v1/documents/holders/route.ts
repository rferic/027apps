import { createHolderSchema, listHoldersQuerySchema } from "@/lib/document-schemas";
import { handleDocuments, json, parseDocumentsQuery } from "@/lib/documents";
import { createHolderCase, listHoldersCase } from "@/lib/document-cases";

/** GET /api/v1/documents/holders — holders with visible document count and a cursor. */
export async function GET(req: Request) {
  return handleDocuments(
    req,
    { scopes: ["documents:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ documents, userId }) => {
      const query = parseDocumentsQuery(listHoldersQuerySchema, req);
      return json(await listHoldersCase({ documents }, { userId, query }));
    },
  );
}

/** POST /api/v1/documents/holders — create a holder; honours an optional Idempotency-Key. */
export async function POST(req: Request) {
  return handleDocuments(
    req,
    {
      scopes: ["documents:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: createHolderSchema,
    },
    async ({ documents, userId, ctx }) => {
      const result = await createHolderCase(
        { documents },
        {
          userId,
          body: ctx.body as Parameters<typeof createHolderCase>[1]["body"],
          idempotencyKey: req.headers.get("idempotency-key"),
        },
      );
      return { status: 201, body: json(result) };
    },
  );
}
