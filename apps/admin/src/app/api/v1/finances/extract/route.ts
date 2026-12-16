import { createPostgresAiConnectorStore } from "@027apps/core/ai/connectors.js";
import { createAiGateway, type AiGateway } from "@027apps/core/ai/gateway.js";
import { createPostgresAiUsageStore } from "@027apps/core/ai/usage.js";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { extractStatement } from "@027apps/finances/extraction.js";
import {
  financesDeps,
  noStoreJson,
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

const MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const MAX_FORM_FIELD_CHARS = 1024;

function payloadTooLarge(maxFileBytes: number, maxBodyBytes: number): DomainError {
  return new DomainError("payload_too_large", "The statement is larger than the allowed size", {
    reason: "file_too_large",
    max_bytes: maxFileBytes,
    max_body_bytes: maxBodyBytes,
  });
}

/**
 * Reads the request stream under a hard byte cap before FormData can buffer
 * anything: a missing, invalid or lying `content-length` cannot stream an
 * unbounded multipart body into memory.
 */
async function readBoundedBody(
  req: Request,
  maxBodyBytes: number,
  maxFileBytes: number,
): Promise<Uint8Array> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBodyBytes) {
        await reader.cancel().catch(() => undefined);
        throw payloadTooLarge(maxFileBytes, maxBodyBytes);
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The stream was already cancelled/closed.
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function readMultipart(req: Request, maxFileBytes: number): Promise<FormData> {
  const contentTypeHeader = req.headers.get("content-type") ?? "";
  const contentType = contentTypeHeader.toLowerCase();
  if (!contentType.startsWith("multipart/form-data")) {
    throw validationError({ form: ["multipart/form-data is required"] });
  }
  const maxBodyBytes = maxFileBytes + MULTIPART_OVERHEAD_BYTES;
  const declared = req.headers.get("content-length");
  if (declared !== null && declared.trim() !== "") {
    const length = Number(declared);
    if (Number.isFinite(length) && length > maxBodyBytes) {
      throw payloadTooLarge(maxFileBytes, maxBodyBytes);
    }
  }
  const body = await readBoundedBody(req, maxBodyBytes, maxFileBytes);
  const bodyBuffer = body.buffer.slice(
    body.byteOffset,
    body.byteOffset + body.byteLength,
  ) as ArrayBuffer;
  try {
    return await new Response(bodyBuffer, {
      headers: { "content-type": contentTypeHeader },
    }).formData();
  } catch {
    throw validationError({ form: ["The multipart body is not readable"] });
  }
}

function checkFormParts(form: FormData): void {
  let files = 0;
  for (const [name, value] of form.entries()) {
    if (typeof value === "string") {
      if (value.length > MAX_FORM_FIELD_CHARS) {
        throw validationError({ [name]: ["Too long"] });
      }
      continue;
    }
    if (name !== "file") {
      throw validationError({ form: ["Unexpected file field"] });
    }
    files += 1;
  }
  if (files > 1) {
    throw validationError({ file: ["Only one file is allowed"] });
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

async function parseExtractForm(req: Request, maxFileBytes: number): Promise<ExtractForm> {
  const form = await readMultipart(req, maxFileBytes);
  checkFormParts(form);
  const accountId = formString(form, ["account_id", "accountId"]);
  const bankAccountId = formString(form, ["bank_account_id", "bankAccountId"]);
  const file = await uploadedFile(form);
  const fieldErrors: Record<string, string[]> = {};
  if (accountId === "") fieldErrors.account_id = ["Required"];
  if (bankAccountId === "") fieldErrors.bank_account_id = ["Required"];
  if (file === null) fieldErrors.file = ["Required"];
  if (Object.keys(fieldErrors).length > 0) throw validationError(fieldErrors);
  if (file!.bytes.length > maxFileBytes) {
    throw new DomainError("payload_too_large", "The statement is larger than the allowed size", {
      reason: "file_too_large",
      max_bytes: maxFileBytes,
    });
  }
  return { accountId, bankAccountId, file: file! };
}

function extractionGateway(
  settingsDeps: Awaited<ReturnType<typeof financesDeps>>["settingsDeps"],
): Pick<AiGateway, "complete"> {
  const db = settingsDeps.db;
  const usage = createPostgresAiUsageStore(db, {
    withTransaction: settingsDeps.withTransaction,
  });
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
        },
      );
      return noStoreJson(review);
    },
  );
}
