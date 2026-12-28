import { categoriesQuerySchema } from "@027apps/routines/schemas/routines.js";
import { localizedCatalogue } from "@027apps/routines/catalogue.js";
import { handleRoutines, json, parseRoutinesQuery } from "@/lib/routines";
import { resolveLocale } from "@/lib/locale";

/** GET /api/v1/routines/categories — closed catalogue translated to the request locale. */
export async function GET(req: Request) {
  return handleRoutines(
    req,
    { scopes: ["routines:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ ctx }) => {
      parseRoutinesQuery(categoriesQuerySchema, req);
      const locale = resolveLocale({
        query: ctx.searchParams.get("locale"),
        acceptLanguage: req.headers.get("accept-language"),
      });
      return json(localizedCatalogue(locale));
    },
  );
}
