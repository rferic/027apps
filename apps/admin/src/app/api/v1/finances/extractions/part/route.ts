import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { extractStatementPart } from "@027apps/finances/extraction/phases.js";
import {
  extractionGateway,
  financesDeps,
  noStoreJson,
  readFinancesAiSelection,
  readFinancesSettings,
  routeOf,
} from "@/lib/finances";

/** One chunk interprets a whole model call; the server allows up to 300 s. */
export const maxDuration = 300;

const partSchema = z
  .object({
    plan_token: z.string().min(1).max(8192),
    index: z.number().int().min(0).max(1000),
    text: z.string().min(1).max(1024 * 1024),
  })
  .strict();

/**
 * POST /api/v1/finances/extractions/part — phase 2. Verifies the signed plan
 * token, caller binding, chunk index and chunk hash, then interprets one chunk
 * and returns its validated outcome plus a signed part token. Writes only the
 * Core gateway's `ai_usage` rows.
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
      schema: partSchema,
      rateLimit: {
        identity: "user",
        limit: 60,
        windowSeconds: 3600,
        bucket: "finances-extractions-part",
        route: routeOf(req),
      },
    },
    door,
    async (ctx) => {
      const body = ctx.body as z.infer<typeof partSchema>;
      const settings = await readFinancesSettings(finances.db);
      const aiSelection = await readFinancesAiSelection(finances.db);
      const part = await extractStatementPart(
        {
          db: finances.db,
          settingsEncryptionKey,
          gateway: extractionGateway(settingsDeps),
          ...(aiSelection ? { selection: aiSelection } : {}),
          ocrEnabled: settings.ocrEnabled,
        },
        {
          planToken: body.plan_token,
          index: body.index,
          text: body.text,
          userId: callerId(ctx.caller),
        },
      );
      return noStoreJson(part);
    },
  );
}
