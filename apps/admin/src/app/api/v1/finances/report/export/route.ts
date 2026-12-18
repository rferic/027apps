import { withDoor } from "@027apps/core/api/door.js";
import { financesDeps, routeOf } from "@/lib/finances";
import {
  buildLocalizedReport,
  parseReportSearchParams,
  readDefaultCurrency,
  reportCsvResponse,
} from "@/lib/finances-report-route";
import { resolveLocale } from "@/lib/locale";

/**
 * GET /api/v1/finances/report/export — the report as a CSV attachment with the
 * exact same filters and figures as `GET /finances/report`.
 */
export async function GET(req: Request) {
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read"],
      moduleKey: "finances",
      auth,
      rateLimit: { identity: "user", limit: 60, route: routeOf(req) },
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
      const currency = report.currencies[0] ?? (await readDefaultCurrency(finances.db));
      return reportCsvResponse(report, locale, currency);
    },
  );
}
