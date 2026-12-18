import { withDoor } from "@027apps/core/api/door.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import { financesDeps, json, routeOf } from "@/lib/finances";
import { resolveLocale } from "@/lib/locale";

/** GET /api/v1/finances/catalogue — closed catalogue and attribute domains in the request locale. */
export async function GET(req: Request) {
  const { door, auth } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read"],
      moduleKey: "finances",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const locale = resolveLocale({
        query: ctx.searchParams.get("locale"),
        acceptLanguage: req.headers.get("accept-language"),
      });
      return json(localizedCatalogue(locale));
    },
  );
}
