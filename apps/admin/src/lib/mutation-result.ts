/**
 * Shared client-side result shape for every panel mutation. The API envelope
 * (ADR 0007) is parsed here once so categories, invitations and members agree
 * on what counts as success, which public fields survive, and how a proxy page
 * with a 2xx HTML body is rejected.
 */

/**
 * Public `error.details` shape. `validation_failed` from zod carries
 * `formErrors`/`fieldErrors`; the settings batch also names the failing
 * catalog key in `key`, which the form uses to place the error inline. Some
 * domain conflicts add a `code` (`email_registered`, `pending_invitation`) so
 * the form can explain the concrete cause instead of the generic conflict.
 */
export interface MutationErrorDetails {
  formErrors?: string[];
  fieldErrors?: Record<string, string[]>;
  key?: string;
  code?: string;
  /** Domain reason the API includes in `details.reason` (e.g. `name_taken`). */
  reason?: string;
}

export type MutationFailure = {
  ok: false;
  code?: string;
  requestId?: string;
  details?: MutationErrorDetails;
};

export type MutationResult = { ok: true } | MutationFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((entry): entry is string => typeof entry === "string");
}

function readFieldErrors(value: unknown): Record<string, string[]> | undefined {
  if (!isRecord(value)) return undefined;
  const fieldErrors: Record<string, string[]> = {};
  for (const [field, messages] of Object.entries(value)) {
    const parsed = readStringArray(messages);
    if (parsed) fieldErrors[field] = parsed;
  }
  return fieldErrors;
}

/** Only the documented detail fields survive; anything else is dropped. */
function readDetails(value: unknown): MutationErrorDetails | undefined {
  if (!isRecord(value)) return undefined;
  const formErrors = readStringArray(value.formErrors);
  const fieldErrors = readFieldErrors(value.fieldErrors);
  const details: MutationErrorDetails = {};
  if (formErrors) details.formErrors = formErrors;
  if (fieldErrors) details.fieldErrors = fieldErrors;
  const key = readString(value.key);
  if (key) details.key = key;
  const code = readString(value.code);
  if (code) details.code = code;
  const reason = readString(value.reason);
  if (reason) details.reason = reason;
  return Object.keys(details).length > 0 ? details : undefined;
}

/** Public envelope fields only; unknown shapes degrade to a plain failure. */
export function failureFrom(value: unknown, headerRequestId?: string): MutationFailure {
  const error = isRecord(value) && isRecord(value.error) ? value.error : {};
  const code = readString(error.code);
  const requestId = readString(error.request_id) ?? headerRequestId;
  const details = readDetails(error.details);
  return {
    ok: false,
    ...(code ? { code } : {}),
    ...(requestId ? { requestId } : {}),
    ...(details ? { details } : {}),
  };
}

export function withoutBody(headerRequestId?: string): MutationFailure {
  return { ok: false, ...(headerRequestId ? { requestId: headerRequestId } : {}) };
}

/**
 * A mutation counts as successful only with `204 No Content` or a JSON object
 * body. A proxy or a maintenance page can answer 2xx with HTML: that is not
 * proof the Core applied the change, so it must not read as success.
 */
export async function readMutation(res: Response): Promise<MutationResult> {
  const headerRequestId = res.headers.get("x-request-id") ?? undefined;

  if (!res.ok) {
    let body: unknown;
    try {
      body = JSON.parse(await res.text());
    } catch {
      return withoutBody(headerRequestId);
    }
    return failureFrom(body, headerRequestId);
  }

  if (res.status === 204) return { ok: true };

  let body: unknown;
  try {
    body = JSON.parse(await res.text());
  } catch {
    return withoutBody(headerRequestId);
  }
  if (!isRecord(body)) return withoutBody(headerRequestId);
  return { ok: true };
}
