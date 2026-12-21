import { categoriesQuerySchema } from "@027apps/dates/domain/schemas.js";
import { localizedCatalogue } from "@027apps/dates/catalogue.js";
import { handleEvents, json, parseEventsQuery } from "@/lib/dates";
import { resolveLocale } from "@/lib/locale";

/** GET /api/v1/dates/categories — closed catalogue translated to the request locale. */
export async function GET(req: Request) {
  return handleEvents(
    req,
    { scopes: ["dates:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ ctx }) => {
      parseEventsQuery(categoriesQuerySchema, req);
      const locale = resolveLocale({
        query: ctx.searchParams.get("locale"),
        acceptLanguage: req.headers.get("accept-language"),
      });
      return json(localizedCatalogue(locale));
    },
  );
}
