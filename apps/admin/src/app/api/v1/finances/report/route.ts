import { withDoor } from "@027apps/core/api/door.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";
import {
  buildLocalizedReport,
  parseReportSearchParams,
} from "@/lib/finanzas-report-route";
import { resolveLocale } from "@/lib/locale";

/**
 * GET /api/v1/finances/report — spending report for a period grouped by
 * category, envelope or beneficiary, with the common filters (multiple
 * categories, closed attributes and envelope) and the dedicated breakdowns
 * the panel, the CSV export and mobile clients render.
 */
export async function GET(req: Request) {
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read"],
      moduleKey: "finanzas",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const query = parseReportSearchParams(ctx.searchParams);
      const locale = resolveLocale({
        query: ctx.searchParams.get("locale"),
        acceptLanguage: req.headers.get("accept-language"),
      });
      const report = await buildLocalizedReport(
        finanzas,
        callerId(ctx.caller),
        query,
        locale,
      );
      return json(report);
    },
  );
}
