import { redirect } from "next/navigation";
import { modulesRoute, reorderModulesRoute } from "@027apps/core/modules/api.js";
import type { ModulesRouteDeps } from "@027apps/core/modules/api.js";
import { modulesRouteDeps } from "@/lib/modules-route-deps";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const INTERNAL_ORIGIN = "http://panel.internal";
/** The whole catalogue in one read: a reorder names every module, so no page. */
const CATALOGUE_LIMIT = 100;

/** Why the panel could not move a module; the UI maps each to a message. */
export type OrderFailureReason = "forbidden" | "invalid_list" | "failed";

export type OrderDirection = "up" | "down";

export type OrderResult =
  | { ok: true }
  | { ok: false; reason: OrderFailureReason; requestId?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** The Core owns the rejection; the status is the contract the panel maps. */
function failure(status: number, requestId?: string): OrderResult {
  const reason: OrderFailureReason =
    status === 403 ? "forbidden" : status === 400 ? "invalid_list" : "failed";
  return { ok: false, reason, ...(requestId ? { requestId } : {}) };
}

/** `request_id` from the envelope or the header, whichever the route filled. */
async function readRequestId(res: Response): Promise<string | undefined> {
  const headerRequestId = res.headers.get("x-request-id") ?? undefined;
  try {
    const body: unknown = JSON.parse(await res.text());
    if (!isRecord(body) || !isRecord(body.error)) return headerRequestId;
    return readString(body.error.request_id) ?? headerRequestId;
  } catch {
    return headerRequestId;
  }
}

async function readKeys(res: Response): Promise<string[] | null> {
  try {
    const body: unknown = JSON.parse(await res.text());
    if (!isRecord(body) || !Array.isArray(body.modules)) return null;
    const keys: string[] = [];
    for (const entry of body.modules) {
      if (!isRecord(entry) || typeof entry.key !== "string") return null;
      keys.push(entry.key);
    }
    return keys;
  } catch {
    return null;
  }
}

async function sessionToken(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) redirect("/login");
  return token;
}

/**
 * The catalogue in its current order. Fixed internal origin and the session as
 * Bearer, like the install call: the panel never builds a URL from the client's
 * host. `null` means the call itself failed.
 */
async function readCatalogue(
  deps: ModulesRouteDeps,
  token: string,
): Promise<Response | null> {
  try {
    return await modulesRoute(deps)(
      new Request(`${INTERNAL_ORIGIN}/api/v1/modules?limit=${CATALOGUE_LIMIT}&offset=0&state=all`, {
        headers: { authorization: `Bearer ${token}` },
      }),
    );
  } catch {
    return null;
  }
}

async function writeOrder(
  deps: ModulesRouteDeps,
  token: string,
  keys: string[],
): Promise<Response | null> {
  try {
    return await reorderModulesRoute(deps)(
      new Request(`${INTERNAL_ORIGIN}/api/v1/modules/order`, {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ keys }),
      }),
    );
  } catch {
    return null;
  }
}

/**
 * The list with `key` swapped for its neighbour, or `null` when the key is not
 * in it. A request to move the first row up (or the last one down) is already
 * satisfied: the same list comes back and nothing is written.
 */
function neighbourOrder(
  keys: string[],
  key: string,
  direction: OrderDirection,
): string[] | null {
  const index = keys.indexOf(key);
  if (index === -1) return null;
  const target = direction === "up" ? index - 1 : index + 1;
  const next = [...keys];
  if (target >= 0 && target < next.length) [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/**
 * Moves one module one place up or down. The whole list is read in process
 * (every state, no filters, one page) because the order is global: a filtered
 * or paginated view cannot produce a valid list. The PATCH then carries the
 * full ordered keys, exactly as the Core demands.
 */
export async function moveModule(key: string, direction: OrderDirection): Promise<OrderResult> {
  const token = await sessionToken();
  const deps = await modulesRouteDeps();

  const catalogue = await readCatalogue(deps, token);
  if (!catalogue) return { ok: false, reason: "failed" };
  if (!catalogue.ok) return failure(catalogue.status, await readRequestId(catalogue));

  const keys = await readKeys(catalogue);
  if (!keys) return { ok: false, reason: "failed" };

  const ordered = neighbourOrder(keys, key, direction);
  if (!ordered) return { ok: false, reason: "invalid_list" };
  if (ordered.every((value, index) => value === keys[index])) return { ok: true };

  const res = await writeOrder(deps, token, ordered);
  if (!res) return { ok: false, reason: "failed" };
  if (res.ok) return { ok: true };
  return failure(res.status, await readRequestId(res));
}
