import {
  createDocumentSchema,
  listDocumentsQuerySchema,
} from "@/lib/document-schemas";
import { handleDocuments, json, parseDocumentsQuery } from "@/lib/documents";
import { createDocumentCase, listDocumentsCase } from "@/lib/document-cases";

/** GET /api/v1/documents — filtered, ordered and cursor-paginated document list. */
export async function GET(req: Request) {
  return handleDocuments(
    req,
    { scopes: ["documents:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ documents, userId, locale }) => {
      const query = parseDocumentsQuery(listDocumentsQuerySchema, req);
      return json(await listDocumentsCase({ documents }, { userId, query, locale }));
    },
  );
}

/** POST /api/v1/documents — create a document; honours an optional Idempotency-Key. */
export async function POST(req: Request) {
  return handleDocuments(
    req,
    {
      scopes: ["documents:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: createDocumentSchema,
    },
    async ({ documents, userId, locale, ctx }) => {
      const result = await createDocumentCase(
        { documents },
        {
          userId,
          body: ctx.body as Parameters<typeof createDocumentCase>[1]["body"],
          locale,
          idempotencyKey: req.headers.get("idempotency-key"),
        },
      );
      return { status: 201, body: json(result) };
    },
  );
}
