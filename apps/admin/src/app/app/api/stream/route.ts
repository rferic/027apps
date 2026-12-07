import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { DomainError, toEnvelope } from "@027apps/core/errors.js";
import { getInfra } from "@/lib/api/door";
import { parseLiveScreen } from "@/lib/app/live-channel";
import { checkLiveIdentity, checkLivePair } from "@/lib/app/live-limit";
import {
  loadLiveMarker,
  loadLiveScreenAccess,
  loadLiveUpdatesEnabled,
} from "@/lib/app/live-updates";
import { liveStreamResponse } from "@/lib/app/live-stream";
import { loadPanelIdentity } from "@/lib/panel-guard";

/**
 * GET /app/api/stream — one live channel per visible screen (sprint 22, task 14).
 *
 * Authenticated by the same HttpOnly cookie as the rest of `/app` and resolved
 * on the server: the browser never sees the session token and never holds a
 * Supabase realtime client. The server polls a cheap marker of the screen's
 * resource and pushes a data-free "it changed" signal; the screen revalidates
 * with the route it already has.
 *
 * The instance switch decides here, not in the client: with `app.live_updates`
 * off the endpoint answers 404 and no screen opens a channel.
 *
 * Vercel ends a function at 300 s; the stream closes itself at 290 s so the
 * browser reconnects before the platform cuts it.
 */

export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function errorResponse(
  code: "unauthorized" | "not_found" | "validation_failed" | "rate_limited",
  status: number,
  retryAfterSeconds?: number,
): Response {
  // The same envelope the API door uses, without a door: this route streams
  // and cannot be wrapped by the request/response pipeline.
  const envelope = toEnvelope(new DomainError(code), crypto.randomUUID());
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
  if (retryAfterSeconds !== undefined) headers["retry-after"] = String(retryAfterSeconds);
  return new Response(JSON.stringify(envelope), { status, headers });
}

export async function GET(request: NextRequest): Promise<Response> {
  // Request-time only: the handler reads the session cookie and the database,
  // never a static prerender of the build.
  await connection();
  const identity = await loadPanelIdentity();
  if (identity.kind !== "user") return errorResponse("unauthorized", 401);

  // Off by default: an instance that has not opted in has no such endpoint.
  if (!(await loadLiveUpdatesEnabled())) return errorResponse("not_found", 404);

  const screen = parseLiveScreen(request.nextUrl.searchParams.get("screen"));
  if (!screen) return errorResponse("validation_failed", 400);

  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return errorResponse("not_found", 404);

  // A foreign id and an unknown one answer the same 404, like the pages do.
  if (!(await loadLiveScreenAccess(identity.user, screen, id))) {
    return errorResponse("not_found", 404);
  }

  // Each accepted channel bills one long function: cap the tabs of one member
  // and the viewers of one group before opening it (audit H3).
  const { deps } = await getInfra();
  const perIdentity = await checkLiveIdentity(deps.rateLimitStorage, identity.user.id);
  if (!perIdentity.allowed) {
    return errorResponse("rate_limited", 429, perIdentity.retryAfterSeconds);
  }
  const perPair = await checkLivePair(deps.rateLimitStorage, screen, id);
  if (!perPair.allowed) {
    return errorResponse("rate_limited", 429, perPair.retryAfterSeconds);
  }

  // On a browser reconnection the header is authoritative; the query `since`
  // covers an explicit reopen (a screen that came back to the foreground).
  const since = request.headers.get("last-event-id") ?? request.nextUrl.searchParams.get("since");
  return liveStreamResponse({
    marker: () => loadLiveMarker(screen, id),
    // Access is not a one-time ticket: a member removed from the group loses
    // the channel on the next check instead of watching revisions forever.
    access: () => loadLiveScreenAccess(identity.user, screen, id),
    since,
    signal: request.signal,
  });
}
