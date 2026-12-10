import type {
  ImportChoice,
  ImportCommitResponse,
  ImportFailure,
  ImportPreviewResult,
} from "@/lib/app/owe-no-import";

/**
 * The panel wizard's two uploads, as the route handler answers them.
 *
 * They are a `fetch`, not a server action: Next caps a server action's body at
 * 1 MB and the screen promises 2 MB (backlog entry 1). The browser reads the
 * file itself, so the request carries the CSV as JSON and the route caps it.
 */

/** The panel's upload route, a real route with room for the 2 MB CSV. */
export function panelImportPath(groupId: string): string {
  return `/api/panel/owe-no/${encodeURIComponent(groupId)}/import`;
}

type CommitOptions = {
  /** The wizard's "start from scratch" checkbox. */
  reset?: boolean;
  idempotencyKey: string;
};

type UploadBody =
  | { mode: "preview"; csv: string }
  | {
      mode: "commit";
      csv: string;
      choices: Record<string, ImportChoice>;
      idempotencyKey: string;
      reset?: boolean;
    };

/** A transport failure or an unexpected body becomes the generic code. */
function fallbackCode(status: number): ImportFailure {
  if (status === 503) return "maintenance";
  if (status === 429) return "rate_limited";
  if (status === 413) return "file_too_large";
  return "failed";
}

async function postUpload(
  groupId: string,
  body: UploadBody,
): Promise<{ status: number; parsed: unknown }> {
  let response: Response;
  try {
    response = await fetch(panelImportPath(groupId), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    return { status: 0, parsed: null };
  }
  const parsed: unknown = await response.json().catch(() => null);
  return { status: response.status, parsed };
}

function isResult(value: unknown): boolean {
  return value !== null && typeof value === "object" && "ok" in value;
}

export async function requestImportPreview(
  groupId: string,
  csv: string,
): Promise<ImportPreviewResult> {
  const { status, parsed } = await postUpload(groupId, { mode: "preview", csv });
  if (isResult(parsed)) return parsed as ImportPreviewResult;
  return { ok: false, code: fallbackCode(status) };
}

export async function requestImportCommit(
  groupId: string,
  csv: string,
  choices: Record<string, ImportChoice>,
  options: CommitOptions,
): Promise<ImportCommitResponse> {
  const { status, parsed } = await postUpload(groupId, {
    mode: "commit",
    csv,
    choices,
    idempotencyKey: options.idempotencyKey,
    ...(options.reset === true ? { reset: true } : {}),
  });
  if (isResult(parsed)) return parsed as ImportCommitResponse;
  return { ok: false, code: fallbackCode(status) };
}
