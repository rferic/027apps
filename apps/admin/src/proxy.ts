import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { createPostgresRateLimitStorage } from "@027apps/core/api/rate-limit-storage.js";
import { DomainError, toEnvelope } from "@027apps/core/errors.js";
import { enforcedCsp, strictReportOnlyCsp } from "@/lib/content-security-policy";
import { checkLiveIp } from "@/lib/app/live-limit";
import { entryGate } from "@/lib/instance-gate";
import { proxyDatabase, readInstanceState } from "@/lib/instance-state";
import { inviteVariant } from "@/lib/invite-variant";
import { hasSupabaseSessionCookie, landingRoute } from "@/lib/platform";
import { isPublicPath } from "@/lib/public-paths";
import { isSameOriginMutation } from "@/lib/same-origin";
import { classifyRefreshError, type SessionRefreshOutcome } from "@/lib/session-refresh";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";

/** Paths whose access depends on the instance state (the gate's inputs). */
const GATED_PATHS = new Set(["/setup", "/login", "/panel"]);

/**
 * The OAuth consent screen (`[auth.oauth_server] authorization_url_path`).
 * Supabase sends the browser here mid-authorization, so it needs a session;
 * the gate must answer at the edge because a `redirect()` inside the page
 * would stream the static shell first and answer 200 (NEXT_REDIRECT digest).
 */
const CONSENT_PATH = "/oauth/consent";

/**
 * The signed-in web client. `/app/manifest.webmanifest`, `/app/sw.js` and
 * `/app/offline` are public and returned earlier, so every path that reaches
 * here must carry a session. Gating here gives an anonymous visitor a real 307
 * to `/login`; a `redirect()` inside the layout would stream the shell first
 * and answer 200, the same reason the panel is gated in this file.
 *
 * `/app/api/*` is not a page: its own route handlers answer (the live channel
 * answers 401, not a 307), so the edge does not redirect them.
 */
function isAppPage(pathname: string): boolean {
  if (pathname.startsWith("/app/api/")) return false;
  return pathname === "/app" || pathname.startsWith("/app/");
}

/** Paths whose routing decision needs a verified user, not just a cookie. */
function needsSession(pathname: string): boolean {
  return GATED_PATHS.has(pathname) || isAppPage(pathname) || pathname === CONSENT_PATH;
}

/**
 * Android has the native app, so `/app` and every page below it belong to it:
 * the visitor is sent to `/`, whose Android entry carries the deep link and the
 * APK. `/` never sends Android back to `/app`, so the hop ends there.
 *
 * It runs before the session is verified and before anything renders: no shell
 * is streamed, nothing flashes, and no Supabase round trip is paid for a page
 * that will not be served. Only page requests are redirected: a non-GET is not
 * a navigation, and a 307 would carry its method to `/`, which has no handler.
 */
function isAndroidAppEntry(request: NextRequest): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (!isAppPage(request.nextUrl.pathname)) return false;
  return inviteVariant(request.headers.get("user-agent")) === "android";
}

/** `/mcp` and `/mcp/<module>`: JSON-RPC endpoints, never pages. */
function isMcpPath(pathname: string): boolean {
  return pathname === "/mcp" || pathname.startsWith("/mcp/");
}

/**
 * Requests that must answer before the session is touched: public pages, and
 * MCP. MCP is JSON-RPC over HTTP and authenticates with its own Bearer API
 * key, never the session cookie: no session refresh, no redirect to `/login`
 * or `/app` (an agent would only see a 307 it cannot follow), no instance-state
 * gate. The MCP route handler answers its own 401/403.
 */
function aheadOfSession(
  request: NextRequest,
  requestHeaders: Headers,
  contentSecurityPolicy: string,
  reportOnlyPolicy: string,
): NextResponse | null {
  const pathname = request.nextUrl.pathname;
  if (!isPublicPath(pathname) && !isMcpPath(pathname)) return null;
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  applyContentSecurityPolicies(response, contentSecurityPolicy, reportOnlyPolicy);
  return response;
}

/**
 * `/` hands iOS with a session to the app from the edge. The landing is public,
 * so this answers before any Supabase round trip; and because it is a real 307
 * instead of a page-level `redirect()`, the visitor gets one deterministic
 * response instead of a cached 200 shell whose RSC payload carries the jump.
 *
 * Only the `app` branch moves: Android keeps its own entry at `/`, and the
 * landing stays for iOS without a session and for every desktop.
 */
function landingEntryRedirect(
  request: NextRequest,
  contentSecurityPolicy: string,
  reportOnlyPolicy: string,
): NextResponse | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (request.nextUrl.pathname !== "/") return null;
  const route = landingRoute(
    request.headers.get("user-agent"),
    hasSupabaseSessionCookie(request.cookies.getAll().map(({ name }) => name)),
  );
  if (route !== "app") return null;
  const redirect = NextResponse.redirect(new URL("/app", request.url));
  applyContentSecurityPolicies(redirect, contentSecurityPolicy, reportOnlyPolicy);
  return redirect;
}

/**
 * Answers that must not pay for a session: the landing's app hand-off, and the
 * public pages (plus MCP) that never touch Supabase.
 */
function beforeSession(
  request: NextRequest,
  requestHeaders: Headers,
  contentSecurityPolicy: string,
  reportOnlyPolicy: string,
): NextResponse | null {
  return (
    landingEntryRedirect(request, contentSecurityPolicy, reportOnlyPolicy) ??
    aheadOfSession(request, requestHeaders, contentSecurityPolicy, reportOnlyPolicy)
  );
}

/**
 * Session refresh at the edge (Next.js 16 proxy file — `middleware.ts` is
 * deprecated). Runs before every page render and every `/api/v1` call: verifies
 * the Supabase session and refreshes the access token (JWT expiry = 900 s).
 *
 * For `/api/v1` it forwards the access token as `Authorization: Bearer`, which
 * is how the door authenticates (ADR 0004): the browser keeps the session in
 * HttpOnly cookies and never sees the token. The door verifies it again.
 *
 * It also emits two Content-Security-Policy headers. The enforced one is
 * pragmatic: it pins scripts, frames, forms and connections to our own origin
 * while still allowing inline scripts, because with Cache Components every route
 * prerenders a static shell that cannot carry a per-request nonce. The strict
 * nonce-based policy runs alongside it in Report-Only mode, so violations show
 * up in the browser console as observation; hardening the enforced policy means
 * dropping the prerendered shells first (`lib/content-security-policy.ts`).
 */
export async function proxy(request: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const contentSecurityPolicy = enforcedCsp(isDev);
  const reportOnlyPolicy = strictReportOnlyCsp(nonce, isDev);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

  // `/` is public, so the iOS app hand-off answers before the session client.
  const ahead = beforeSession(
    request,
    requestHeaders,
    contentSecurityPolicy,
    reportOnlyPolicy,
  );
  if (ahead) return ahead;

  // The PWA's own entry points (`/app/manifest.webmanifest`, `/app/sw.js`,
  // `/app/offline`) are public and already returned, and `/app/api/*` is not a
  // page: `isAppPage` leaves it out, so its route handler keeps answering.
  if (isAndroidAppEntry(request)) {
    const redirect = NextResponse.redirect(new URL("/", request.url));
    applyContentSecurityPolicies(redirect, contentSecurityPolicy, reportOnlyPolicy);
    return redirect;
  }

  // The live channel is the most expensive request: shed a burst from one
  // source before it starts a 290 s function. The route still applies the
  // per-member and per-group caps, so this edge check is only the coarse layer.
  if (request.method === "GET" && request.nextUrl.pathname === "/app/api/stream") {
    const retryAfter = await liveChannelIpBlock(request);
    if (retryAfter !== null) {
      return rateLimitedResponse(retryAfter, contentSecurityPolicy, reportOnlyPolicy);
    }
  }

  // The door accepts either a Bearer token or the session cookie. Browsers
  // attach cookies to cross-site requests, so a cookie-authenticated mutation
  // must prove its origin before the session is refreshed or the token
  // forwarded. Bearer-only callers (API keys, mobile) are not affected.
  if (request.nextUrl.pathname.startsWith("/api/v1") && !isSameOriginMutation(request)) {
    return NextResponse.json(
      { error: { code: "forbidden", message: "Cross-origin request rejected" } },
      { status: 403 },
    );
  }

  const { supabase, refreshedCookies } = sessionClient(request);
  const { outcome, hasSession } = await refreshSession(
    supabase,
    request.nextUrl.pathname,
    requestHeaders,
  );

  // A network, timeout or 5xx failure is not a logout: answer a retryable 503
  // and do not send the cleared cookies the Supabase client may have queued.
  if (outcome === "unavailable") {
    return unavailableResponse(request, contentSecurityPolicy, reportOnlyPolicy);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  applyContentSecurityPolicies(response, contentSecurityPolicy, reportOnlyPolicy);
  for (const { name, value, options } of refreshedCookies) response.cookies.set(name, value, options);

  return routeAfterSession(request, response, hasSession);
}

/**
 * Post-refresh routing for a page request: the OAuth consent gate, the web
 * client, then the instance-state entry gate. Kept out of `proxy` so its
 * branch count stays low.
 */
async function routeAfterSession(
  request: NextRequest,
  response: NextResponse,
  hasSession: boolean,
): Promise<NextResponse> {
  if (request.method !== "GET" && request.method !== "HEAD") return response;
  // The OAuth consent screen needs a signed-in user before it renders. The
  // `redirect` carries the authorization it was serving so signing in returns
  // to the same request instead of starting the flow over.
  if (request.nextUrl.pathname === CONSENT_PATH) {
    if (hasSession) return response;
    const back = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    return redirectWithSession(request, response, `/login?redirect=${encodeURIComponent(back)}`);
  }
  // The web client needs a session too, but not the instance state: `/login`
  // already routes to the setup wizard when the instance is not installed.
  // The destination travels with the redirect: signing in must land on the app
  // page that asked for it, never on the panel (a member gets a 403 there).
  if (isAppPage(request.nextUrl.pathname)) {
    if (hasSession) return response;
    const back = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    return redirectWithSession(request, response, `/login?redirect=${encodeURIComponent(back)}`);
  }
  // Only the three entry pages need the instance state: avoid a DB round trip
  // on every other GET (API routes, pages behind the panel).
  if (!GATED_PATHS.has(request.nextUrl.pathname)) return response;

  const state = await readInstanceState();
  const target = entryGate(request.nextUrl.pathname, {
    installed: state.installed,
    setupIncomplete: state.setupIncomplete,
    hasSession,
  });
  return target ? redirectWithSession(request, response, target) : response;
}

/** Supabase SSR client whose refreshed cookies are collected for the response. */
function sessionClient(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase env vars are not configured (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY)");
  }

  const refreshedCookies: Array<{ name: string; value: string; options?: CookieOptions }> = [];
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        refreshedCookies.push(...cookiesToSet);
      },
    },
  });
  return { supabase, refreshedCookies };
}

type SessionClient = ReturnType<typeof sessionClient>["supabase"];

/** What one refresh pass leaves for the request: a verdict, and whether a user was seen. */
type SessionRefresh = { outcome: SessionRefreshOutcome; hasSession: boolean };

/**
 * One verification per request:
 * - `/api/v1`: the door verifies the JWT; the proxy only forwards (and
 *   refreshes) the cookie session.
 * - gated entry pages, `/app` and the OAuth consent screen: their routing
 *   needs the session, so verify it here.
 * - any other page: the panel layout verifies it; the proxy only refreshes the
 *   cookie when the token is about to expire.
 */

async function refreshSession(
  supabase: SessionClient,
  pathname: string,
  headers: Headers,
): Promise<SessionRefresh> {
  try {
    if (pathname.startsWith("/api/v1")) {
      await forwardSessionToken(supabase, headers);
      return { outcome: "ok", hasSession: false };
    }
    if (needsSession(pathname)) {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      return { outcome: "ok", hasSession: data.user !== null };
    }
    const { error } = await supabase.auth.getSession();
    if (error) throw error;
    return { outcome: "ok", hasSession: false };
  } catch (error) {
    return { outcome: classifyRefreshError(error), hasSession: false };
  }
}

/** Copies the session token onto the upstream request for `/api/v1` calls. */
async function forwardSessionToken(
  supabase: SessionClient,
  headers: Headers,
): Promise<void> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (token) headers.set("authorization", `Bearer ${token}`);
}

/** Client address for the live-channel IP cap; same precedence as the door. */
function liveChannelIp(request: NextRequest): string {
  const headers = ["x-real-ip", "x-vercel-forwarded-for", "x-forwarded-for"];
  for (const header of headers) {
    const value = request.headers.get(header)?.split(",")[0]?.trim();
    if (value) return value;
  }
  return "unknown";
}

/**
 * Coarse per-IP cap for `/app/api/stream`: `null` when the request may proceed,
 * otherwise the seconds to wait. A database failure never turns the channel
 * off: the route's per-user limit still applies.
 */
async function liveChannelIpBlock(request: NextRequest): Promise<number | null> {
  try {
    const result = await checkLiveIp(
      createPostgresRateLimitStorage(proxyDatabase()),
      liveChannelIp(request),
    );
    return result.allowed ? null : result.retryAfterSeconds;
  } catch {
    return null;
  }
}

function rateLimitedResponse(
  retryAfterSeconds: number,
  contentSecurityPolicy: string,
  reportOnlyPolicy: string,
): NextResponse {
  const envelope = toEnvelope(new DomainError("rate_limited"), crypto.randomUUID());
  const response = NextResponse.json(envelope, {
    status: 429,
    headers: { "retry-after": String(retryAfterSeconds) },
  });
  applyContentSecurityPolicies(response, contentSecurityPolicy, reportOnlyPolicy);
  return response;
}

/**
 * Retryable outage: a Supabase network error must not look like a logout. The
 * session cookies stay untouched and the browser can retry.
 */
function unavailableResponse(
  request: NextRequest,
  contentSecurityPolicy: string,
  reportOnlyPolicy: string,
): NextResponse {
  const isApi = request.nextUrl.pathname.startsWith("/api/v1");
  const response = isApi
    ? NextResponse.json(
        { error: { code: "service_unavailable", message: "Temporarily unavailable" } },
        { status: 503 },
      )
    : new NextResponse("Temporarily unavailable. Please retry.", {
        status: 503,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
  response.headers.set("retry-after", "30");
  applyContentSecurityPolicies(response, contentSecurityPolicy, reportOnlyPolicy);
  return response;
}

/** Redirect while keeping the refreshed session cookies and both CSP headers. */
function redirectWithSession(request: NextRequest, from: NextResponse, target: string) {
  const redirect = NextResponse.redirect(new URL(target, request.url));
  for (const cookie of from.headers.getSetCookie()) {
    redirect.headers.append("set-cookie", cookie);
  }
  for (const name of ["content-security-policy", "content-security-policy-report-only"]) {
    const value = from.headers.get(name);
    if (value) redirect.headers.set(name, value);
  }
  return redirect;
}

/** Emits the enforced policy and the strict one in Report-Only mode. */
function applyContentSecurityPolicies(
  response: NextResponse,
  enforced: string,
  reportOnly: string,
): void {
  response.headers.set("Content-Security-Policy", enforced);
  response.headers.set("Content-Security-Policy-Report-Only", reportOnly);
}

export const config = {
  matcher: [
    // Pages and `/api/v1` (the proxy adds the Bearer token for the door); no
    // static assets, no images, no `next/link` prefetches.
    {
      source:
        "/((?!_next/static|_next/image|favicon.ico|apple-icon.png|icon.png|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
