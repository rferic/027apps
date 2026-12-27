/**
 * Client-side calls to the provider credential routes (`/api/v1/settings/provider/credentials`).
 * The token travels only in the PUT body; the response is the sanitized view
 * (suffix, dates and readings), never the token or its ciphertext.
 */

import type { ProviderConsumptionView, ProviderState } from "@027apps/core/provider/usage.js";
import { failureFrom, withoutBody, type MutationFailure } from "@/lib/mutation-result";

const BASE = "/api/v1/settings/provider/credentials";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const STATES: readonly ProviderState[] = [
  "unconfigured",
  "ok",
  "no_billing",
  "no_data",
  "invalid_credentials",
  "provider_error",
];

function readCredential(value: unknown): ProviderConsumptionView["credentials"] {
  if (!isRecord(value)) return null;
  if (typeof value.suffix !== "string" || typeof value.updatedAt !== "string") return null;
  return {
    suffix: value.suffix,
    updatedAt: value.updatedAt,
    updatedByName: typeof value.updatedByName === "string" ? value.updatedByName : null,
  };
}

function readCharges(value: unknown): ProviderConsumptionView["charges"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    if (typeof entry.date !== "string" || typeof entry.amountMicros !== "number") return [];
    return [{ date: entry.date, amountMicros: entry.amountMicros }];
  });
}

function readMetrics(value: unknown): ProviderConsumptionView["metrics"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    if (typeof entry.key !== "string" || typeof entry.value !== "number") return [];
    return [{ key: entry.key, value: entry.value, unit: typeof entry.unit === "string" ? entry.unit : "" }];
  });
}

/** Rebuilds only the public view fields, dropping anything else the server sent. */
function readView(value: unknown): ProviderConsumptionView | null {
  if (!isRecord(value)) return null;
  if (value.provider !== "vercel" || !STATES.includes(value.state as ProviderState)) return null;
  return {
    provider: "vercel",
    writable: value.writable === true,
    credentials: readCredential(value.credentials),
    state: value.state as ProviderState,
    readAt: typeof value.readAt === "string" ? value.readAt : null,
    currency: typeof value.currency === "string" ? value.currency : null,
    charges: readCharges(value.charges),
    metrics: readMetrics(value.metrics),
    errorCode: typeof value.errorCode === "string" ? value.errorCode : null,
  };
}

async function parseFailure(res: Response): Promise<MutationFailure> {
  const headerRequestId = res.headers.get("x-request-id") ?? undefined;
  try {
    return failureFrom(JSON.parse(await res.text()), headerRequestId);
  } catch {
    return withoutBody(headerRequestId);
  }
}

async function readBody(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = JSON.parse(await res.text());
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export type ProviderCredentialMutation =
  | { ok: true; view: ProviderConsumptionView }
  | MutationFailure;

async function mutate(
  method: "PUT" | "DELETE",
  body: unknown,
  fetcher: typeof fetch,
): Promise<ProviderCredentialMutation> {
  let res: Response;
  try {
    res = await fetcher(BASE, {
      method,
      credentials: "same-origin",
      ...(body === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    return { ok: false };
  }
  if (!res.ok) return parseFailure(res);
  const parsed = await readBody(res);
  const view = parsed ? readView(parsed.provider) : null;
  return view ? { ok: true, view } : { ok: false };
}

export function saveProviderToken(
  token: string,
  fetcher: typeof fetch = fetch,
): Promise<ProviderCredentialMutation> {
  return mutate("PUT", { token }, fetcher);
}

export function clearProviderToken(
  fetcher: typeof fetch = fetch,
): Promise<ProviderCredentialMutation> {
  return mutate("DELETE", undefined, fetcher);
}
