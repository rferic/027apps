import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { z } from "zod";
import { DomainError, toEnvelope } from "@027apps/core/errors.js";
import { commitImport, previewImport } from "@027apps/owe-no/domain/importer.js";
import {
  importChoicesToPayload,
  isBlankImportFile,
  MAX_IMPORT_BYTES,
  type ImportChoice,
  type ImportCommitResponse,
  type ImportPreviewResult,
} from "@/lib/app/owe-no-import";
import { importFailure } from "@/lib/app/owe-no-import-server";
import { appWriteBlock } from "@/lib/app/write-guard";
import { loadPanelIdentity } from "@/lib/panel-guard";
import { oweDeps } from "@/lib/owe-no";
import { isSameOriginMutation } from "@/lib/same-origin";

/**
 * POST /app/api/owe-no/{id}/import — the Splitwise upload for the web client
 * (sprint 22 security audit, H5).
 *
 * The CSV can be 2 MB, over the 1 MB server-action body limit. It travels here,
 * not through a server action, so raising the global limit is unnecessary. The
 * route repeats the same session, same-origin, write-budget and domain checks
 * the action and the API use; preview still writes nothing and the commit stays
 * idempotent through the key the client sends.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The CSV is capped at 2 MB; the JSON envelope around it gets some room. */
const MAX_BODY_BYTES = MAX_IMPORT_BYTES + 1024 * 1024;

const choiceSchema = z
  .object({
    member_id: z.uuid().optional(),
    user_id: z.uuid().optional(),
    display_name: z.string().trim().min(1).max(80),
  })
  .strict();

const bodySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("preview"), csv: z.string().min(1) }).strict(),
  z
    .object({
      mode: z.literal("commit"),
      csv: z.string().min(1),
      choices: z.record(z.string(), choiceSchema),
      idempotencyKey: z.string().trim().min(1).max(200),
    })
    .strict(),
]);

type UploadBody = z.infer<typeof bodySchema>;

function errorResponse(
  code: "unauthorized" | "not_found" | "validation_failed" | "cors_origin_not_allowed" | "payload_too_large",
  status: number,
): Response {
  const envelope = toEnvelope(new DomainError(code), crypto.randomUUID());
  return new Response(JSON.stringify(envelope), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** The screen's own result shape, never the API envelope. */
function resultResponse(status: number, body: ImportPreviewResult | ImportCommitResponse): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Reads and validates the JSON body, or the response that refuses it. */
async function readBody(
  request: NextRequest,
): Promise<{ ok: true; data: UploadBody } | { ok: false; response: Response }> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return { ok: false, response: errorResponse("payload_too_large", 413) };
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return { ok: false, response: errorResponse("validation_failed", 400) };
  }
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
    return { ok: false, response: errorResponse("payload_too_large", 413) };
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return { ok: false, response: errorResponse("validation_failed", 400) };
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return { ok: false, response: errorResponse("validation_failed", 400) };
  return { ok: true, data: parsed.data };
}

async function runPreview(userId: string, groupId: string, csv: string): Promise<Response> {
  const { owe } = await oweDeps();
  try {
    return resultResponse(200, {
      ok: true,
      preview: await previewImport(owe, userId, groupId, csv),
    });
  } catch (error) {
    return resultResponse(400, { ok: false, code: importFailure(error) });
  }
}

async function runCommit(
  userId: string,
  groupId: string,
  body: Extract<UploadBody, { mode: "commit" }>,
): Promise<Response> {
  const { owe } = await oweDeps();
  const choices = body.choices as Record<string, ImportChoice>;
  try {
    const result = await commitImport(owe, userId, groupId, body.csv, {
      ...importChoicesToPayload(choices),
      idempotencyKey: body.idempotencyKey,
    });
    return resultResponse(200, { ok: true, result });
  } catch (error) {
    return resultResponse(409, { ok: false, code: importFailure(error) });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await connection();

  // Browsers attach the session cookie to cross-site POSTs: a cookie-
  // authenticated upload must prove its origin, like every `/api/v1` write.
  if (!isSameOriginMutation(request)) return errorResponse("cors_origin_not_allowed", 403);

  const identity = await loadPanelIdentity();
  if (identity.kind !== "user") return errorResponse("unauthorized", 401);

  const { id } = await params;
  if (!UUID.test(id)) return errorResponse("not_found", 404);

  // Maintenance and the write budget, the same guard the API door applies.
  const blocked = await appWriteBlock(identity.user.id);
  if (blocked !== null) {
    return resultResponse(blocked === "maintenance" ? 503 : 429, { ok: false, code: blocked });
  }

  const body = await readBody(request);
  if (!body.ok) return body.response;
  if (Buffer.byteLength(body.data.csv, "utf8") > MAX_IMPORT_BYTES) {
    return resultResponse(413, { ok: false, code: "file_too_large" });
  }
  if (isBlankImportFile(body.data.csv)) {
    return resultResponse(400, { ok: false, code: "empty_file" });
  }

  return body.data.mode === "preview"
    ? runPreview(identity.user.id, id, body.data.csv)
    : runCommit(identity.user.id, id, body.data);
}
