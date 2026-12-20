import { categoriesQuerySchema } from "@/lib/document-schemas";
import { handleDocuments, json, parseDocumentsQuery } from "@/lib/documents";
import { listCategoriesCase } from "@/lib/document-cases";

/** GET /api/v1/documents/categories — closed catalogue translated to the request locale. */
export async function GET(req: Request) {
  return handleDocuments(
    req,
    { scopes: ["documents:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ locale }) => {
      parseDocumentsQuery(categoriesQuerySchema, req);
      return json(listCategoriesCase(locale));
    },
  );
}
