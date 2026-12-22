import { categoriesQuerySchema } from "@/lib/document-schemas";
import { handleDocuments, json, parseDocumentsQuery } from "@/lib/papers";
import { listCategoriesCase } from "@/lib/paper-cases";

/** GET /api/v1/papers/categories — closed catalogue translated to the request locale. */
export async function GET(req: Request) {
  return handleDocuments(
    req,
    { scopes: ["papers:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ locale }) => {
      parseDocumentsQuery(categoriesQuerySchema, req);
      return json(listCategoriesCase(locale));
    },
  );
}
