import { withDoor } from "@027apps/core/api/door.js";
import { extractStatement } from "@027apps/finances/extraction.js";
import {
  extractionGateway,
  financesDeps,
  noStoreJson,
  readFinancesAiSelection,
  readFinancesSettings,
  routeOf,
} from "@/lib/finances";
import { parseExtractForm } from "@/lib/finances-upload";
import { resolveLocale } from "@/lib/locale";

/** Statement extraction may call the AI provider for over a minute. */
export const maxDuration = 300;

/**
 * POST /api/v1/finances/extract — multipart statement extraction, no writes but
 * ai_usage. PDFs and old app builds keep this single-call contract; new CSV/XLSX
 * clients use the stateless `/extractions` phases. `?deterministic=1` skips AI
 * and returns the deterministic parse marked with `deterministic_fallback`.
 */
export async function POST(req: Request) {
  const { door, auth, finances, settingsDeps, settingsEncryptionKey, callerId } =
    await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      bodyMode: "multipart",
      rateLimit: {
        identity: "user",
        limit: 10,
        windowSeconds: 3600,
        bucket: "finances-extract",
        route: routeOf(req),
      },
    },
    door,
    async (ctx) => {
      const settings = await readFinancesSettings(finances.db);
      const aiSelection = await readFinancesAiSelection(finances.db);
      const maxFileBytes = settings.maxFileMb * 1024 * 1024;
      const form = await parseExtractForm(req, maxFileBytes);
      const locale = resolveLocale({
        query: ctx.searchParams.get("locale"),
        acceptLanguage: req.headers.get("accept-language"),
      });
      const review = await extractStatement(
        {
          db: finances.db,
          settingsEncryptionKey,
          gateway: extractionGateway(settingsDeps),
          ...(aiSelection ? { selection: aiSelection } : {}),
          ocrEnabled: settings.ocrEnabled,
          locale,
        },
        {
          accountId: form.accountId,
          bankAccountId: form.bankAccountId,
          userId: callerId(ctx.caller),
          file: form.file,
          maxFileBytes,
          maxPages: settings.maxPages,
          ...(ctx.searchParams.get("deterministic") === "1" ? { deterministicOnly: true } : {}),
        },
      );
      return noStoreJson(review);
    },
  );
}
