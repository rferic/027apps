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
import { oweDeps } from "@/lib/owe-no";

/**
 * The Splitwise upload, shared by the two route handlers that receive it: the
 * web client's (`/app/api/owe-no/{id}/import`) and the panel's
 * (`/api/panel/owe-no/{id}/import`).
 *
 * Both are route handlers, never server actions: a CSV can be 2 MB and Next
 * caps a server action's body at 1 MB, so the screen would promise more than it
 * could take (backlog entry 1). The route repeats the session, same-origin,
 * write-budget and domain checks its caller applies; preview still writes
 * nothing and the commit stays idempotent through the key the client sends.
 */

/** The CSV is capped at 2 MB; the JSON envelope around it gets some room. */
export const MAX_UPLOAD_BODY_BYTES = MAX_IMPORT_BYTES + 1024 * 1024;

const choiceSchema = z
  .object({
    member_id: z.uuid().optional(),
    user_id: z.uuid().optional(),
    display_name: z.string().trim().min(1).max(80),
  })
  .strict();

export const importUploadSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("preview"), csv: z.string().min(1) }).strict(),
  z
    .object({
      mode: z.literal("commit"),
      csv: z.string().min(1),
      choices: z.record(z.string(), choiceSchema),
      idempotencyKey: z.string().trim().min(1).max(200),
      /** The panel's wizard may wipe the group's movements before importing. */
      reset: z.boolean().optional(),
    })
    .strict(),
]);

export type UploadBody = z.infer<typeof importUploadSchema>;

export type UploadErrorCode =
  | "unauthorized"
  | "insufficient_scope"
  | "not_found"
  | "validation_failed"
  | "cors_origin_not_allowed"
  | "payload_too_large";

/** The API envelope, for the refusals that happen before the screen's own shape. */
export function importErrorResponse(code: UploadErrorCode, status: number): Response {
  const envelope = toEnvelope(new DomainError(code), crypto.randomUUID());
  return new Response(JSON.stringify(envelope), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** The screen's own result shape, never the API envelope. */
export function importResultResponse(
  status: number,
  body: ImportPreviewResult | ImportCommitResponse,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Reads and validates the JSON body, or the response that refuses it. */
export async function readImportBody(
  request: Request,
): Promise<{ ok: true; data: UploadBody } | { ok: false; response: Response }> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BODY_BYTES) {
    return { ok: false, response: importErrorResponse("payload_too_large", 413) };
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return { ok: false, response: importErrorResponse("validation_failed", 400) };
  }
  if (Buffer.byteLength(raw, "utf8") > MAX_UPLOAD_BODY_BYTES) {
    return { ok: false, response: importErrorResponse("payload_too_large", 413) };
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return { ok: false, response: importErrorResponse("validation_failed", 400) };
  }
  const parsed = importUploadSchema.safeParse(body);
  if (!parsed.success) return { ok: false, response: importErrorResponse("validation_failed", 400) };
  return { ok: true, data: parsed.data };
}

async function runPreview(userId: string, groupId: string, csv: string): Promise<Response> {
  const { owe } = await oweDeps();
  try {
    return importResultResponse(200, {
      ok: true,
      preview: await previewImport(owe, userId, groupId, csv),
    });
  } catch (error) {
    return importResultResponse(400, { ok: false, code: importFailure(error) });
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
      ...(body.reset === true ? { reset: true } : {}),
      idempotencyKey: body.idempotencyKey,
    });
    return importResultResponse(200, { ok: true, result });
  } catch (error) {
    return importResultResponse(409, { ok: false, code: importFailure(error) });
  }
}

/**
 * Body, size, blank-file and domain steps after the caller authenticated the
 * request and applied its own gate. It never authenticates: each surface keeps
 * its own identity and module checks.
 */
export async function runImportUpload(
  request: Request,
  options: { groupId: string; userId: string },
): Promise<Response> {
  const body = await readImportBody(request);
  if (!body.ok) return body.response;
  if (Buffer.byteLength(body.data.csv, "utf8") > MAX_IMPORT_BYTES) {
    return importResultResponse(413, { ok: false, code: "file_too_large" });
  }
  if (isBlankImportFile(body.data.csv)) {
    return importResultResponse(400, { ok: false, code: "empty_file" });
  }

  return body.data.mode === "preview"
    ? runPreview(options.userId, options.groupId, body.data.csv)
    : runCommit(options.userId, options.groupId, body.data);
}
