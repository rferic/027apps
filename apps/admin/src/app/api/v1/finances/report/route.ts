import { withDoor } from "@027apps/core/api/door.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";
import {
  buildLocalizedReport,
  parseReportSearchParams,
} from "@/lib/finances-report-route";
import { resolveLocale } from "@/lib/locale";

/**
 * GET /api/v1/finances/report — spending report for a period grouped by
 * category, envelope or beneficiary, with the common filters (multiple
 * categories, closed attributes and envelope) and the dedicated breakdowns
 * the panel, the CSV export and mobile clients render.
 */
export async function GET(req: Request) {
  const { door, auth, finances, callerId } = await financesDeps();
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
      const query = parseReportSearchParams(ctx.searchParams);
      const locale = resolveLocale({
        query: ctx.searchParams.get("locale"),
        acceptLanguage: req.headers.get("accept-language"),
      });
      const report = await buildLocalizedReport(
        finances,
        callerId(ctx.caller),
        query,
        locale,
      );
      return noStoreJson(report);
    },
  );
}
