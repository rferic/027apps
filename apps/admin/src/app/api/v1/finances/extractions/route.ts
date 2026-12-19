import { withDoor } from "@027apps/core/api/door.js";
import { createExtractionPlan } from "@027apps/finances/extraction/phases.js";
import {
  financesDeps,
  noStoreJson,
  readFinancesAiSelection,
  readFinancesSettings,
  routeOf,
} from "@/lib/finances";
import { parseExtractForm } from "@/lib/finances-upload";
import { resolveLocale } from "@/lib/locale";

/**
 * POST /api/v1/finances/extractions — phase 1 of the stateless chunked
 * extraction. Multipart `account_id`, `bank_account_id`, `file`. PDFs and
 * statements that should not be chunked answer `{ mode: "single" }`. Nothing is
 * stored: the response carries the chunk texts and a short-lived signed plan
 * token binding their hashes.
 */
export async function POST(req: Request) {
  const { door, auth, finances, settingsEncryptionKey, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      bodyMode: "multipart",
      rateLimit: {
        identity: "user",
        limit: 20,
        windowSeconds: 3600,
        bucket: "finances-extractions-plan",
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
      const plan = await createExtractionPlan(
        { db: finances.db, settingsEncryptionKey },
        {
          accountId: form.accountId,
          bankAccountId: form.bankAccountId,
          userId: callerId(ctx.caller),
          file: form.file,
          maxFileBytes,
          locale,
          ocrEnabled: settings.ocrEnabled,
          selection: aiSelection,
        },
      );
      return noStoreJson(plan);
    },
  );
}
