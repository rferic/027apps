import { createPostgresAiConnectorStore } from "@027apps/core/ai/connectors.js";
import { createAiGateway, type AiGateway } from "@027apps/core/ai/gateway.js";
import { createPostgresAiUsageStore } from "@027apps/core/ai/usage.js";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { extractStatement } from "@027apps/finances/extraction.js";
import {
  financesDeps,
  json,
  readFinancesAiSelection,
  readFinancesSettings,
  routeOf,
} from "@/lib/finances";
import { resolveLocale } from "@/lib/locale";

/** Statement extraction may call the AI provider for over a minute. */
export const maxDuration = 300;

interface UploadedFile {
  bytes: Uint8Array;
  name: string | null;
  mime: string | null;
}

interface ExtractForm {
  accountId: string;
  bankAccountId: string;
  file: UploadedFile;
}

function validationError(fieldErrors: Record<string, string[]>): DomainError {
  return new DomainError("validation_failed", "Validation failed", {
    formErrors: [],
    fieldErrors,
  });
}

function formString(form: FormData, names: readonly string[]): string {
  for (const name of names) {
    const value = form.get(name);
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return "";
}

function hasFileApi(value: unknown): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { arrayBuffer?: unknown }).arrayBuffer === "function"
  );
}

async function readMultipart(req: Request): Promise<FormData> {
  const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data")) {
    throw validationError({ form: ["multipart/form-data is required"] });
  }
  try {
    return await req.formData();
  } catch {
    throw validationError({ form: ["The multipart body is not readable"] });
  }
}

async function uploadedFile(form: FormData): Promise<UploadedFile | null> {
  const value = form.get("file");
  if (!hasFileApi(value)) return null;
  return {
    bytes: new Uint8Array(await value.arrayBuffer()),
    name: typeof value.name === "string" ? value.name : null,
    mime: typeof value.type === "string" && value.type !== "" ? value.type : null,
  };
}

async function parseExtractForm(req: Request): Promise<ExtractForm> {
  const form = await readMultipart(req);
  const accountId = formString(form, ["account_id", "accountId"]);
  const bankAccountId = formString(form, ["bank_account_id", "bankAccountId"]);
  const file = await uploadedFile(form);
  const fieldErrors: Record<string, string[]> = {};
  if (accountId === "") fieldErrors.account_id = ["Required"];
  if (bankAccountId === "") fieldErrors.bank_account_id = ["Required"];
  if (file === null) fieldErrors.file = ["Required"];
  if (Object.keys(fieldErrors).length > 0) throw validationError(fieldErrors);
  return { accountId, bankAccountId, file: file! };
}

function extractionGateway(
  settingsDeps: Awaited<ReturnType<typeof financesDeps>>["settingsDeps"],
): Pick<AiGateway, "complete"> {
  const db = settingsDeps.db;
  const usage = createPostgresAiUsageStore(db);
  const connectors = {
    store: createPostgresAiConnectorStore(db),
    encryption: settingsDeps.encryption ?? null,
    usage,
  };
  return createAiGateway({ connectors, usage });
}

/** POST /api/v1/finances/extract — multipart statement extraction, no writes but ai_usage. */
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
      const declaredLength = Number(req.headers.get("content-length") ?? "");
      if (Number.isFinite(declaredLength) && declaredLength > maxFileBytes + 1024 * 1024) {
        throw new DomainError("payload_too_large", "The statement is larger than the allowed size", {
          reason: "file_too_large",
          max_bytes: maxFileBytes,
        });
      }
      const form = await parseExtractForm(req);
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
        },
      );
      return json(review);
    },
  );
}
