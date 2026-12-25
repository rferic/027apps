/**
 * The door: the thin edge every /api/v1 route goes through (ADR 0004).
 *
 * Pipeline (ADR 0007 + core-api spec): request id → CORS preflight → auth →
 * rate limit → zod validation → handler → error envelope. Every response,
 * success or failure, carries X-Request-Id and never leaks internals.
 *
 * Scope enforcement (ADR 0004) arrives with the authorization guard in task-02;
 * `options.scopes` is the declaration the guard will consume. No route uses
 * this door yet, so nothing ships without the guard.
 */

import { DomainError, httpStatusFor, toEnvelope } from '../errors';
import { authorize } from '../auth/guard';
import { checkRateLimit } from './rate-limit';
import type {
  Caller,
  DoorDeps,
  DoorOptions,
  JsonValue,
  LogEntry,
  RequestContext,
} from './types';

const BODY_METHODS = new Set(['POST', 'PATCH', 'PUT']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/**
 * The maintenance guard exempts its own endpoints: the cron must be able to
 * finish a run (and mark it) while the instance is read-only. Login lives
 * outside the door, so it is never blocked either.
 */
function maintenanceExempt(req: Request): boolean {
  const pathname = new URL(req.url).pathname;
  return pathname === '/api/v1/maintenance' || pathname.startsWith('/api/v1/maintenance/');
}

/**
 * The one write allowed while maintenance is on: changing the flag itself.
 * The panel writes it through the generic settings PATCH (single key or batch),
 * so both shapes are recognised; a batch that touches anything else is blocked.
 */
function maintenanceToggle(req: Request, body: unknown): boolean {
  if (req.method !== 'PATCH') return false;
  const pathname = new URL(req.url).pathname;
  if (pathname === '/api/v1/settings/instance/maintenance_mode') return true;
  if (pathname !== '/api/v1/settings') return false;
  const updates = (body as { updates?: { key?: unknown }[] } | undefined)?.updates;
  return (
    Array.isArray(updates) &&
    updates.length > 0 &&
    updates.every((update) => update?.key === 'instance.maintenance_mode')
  );
}
const ALLOW_METHODS = 'GET,POST,PATCH,PUT,DELETE,OPTIONS';
const ALLOW_HEADERS = 'Authorization,Content-Type';
const WINDOW_SECONDS = 60;
/** Maximum accepted request body (1 MB) when the client declares a length. */
/** Body size cap for requests with no trustworthy `content-length` header. */
const MAX_BODY_BYTES = 1024 * 1024;

interface CorsContext {
  allowed: boolean;
  origin: string | null;
}

function resolveCors(req: Request, options: DoorOptions): CorsContext {
  if (!options.cors) return { allowed: false, origin: null };
  const origin = req.headers.get('origin');
  if (!origin) return { allowed: false, origin: null };
  return { allowed: options.cors.allowlist.includes(origin), origin };
}

function corsHeaders(cors: CorsContext): Record<string, string> {
  if (!cors.allowed || !cors.origin) return {};
  return {
    'access-control-allow-origin': cors.origin,
    'access-control-expose-headers': 'X-Request-Id',
    vary: 'Origin',
  };
}

function baseHeaders(requestId: string, cors: CorsContext): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-request-id': requestId,
    ...corsHeaders(cors),
  };
}

export interface RequestHeaders {
  get(name: string): string | null;
}

export type RequestPlatform = 'vercel' | 'self-hosted';

/** Vercel sets `VERCEL=1` in its Functions and Routing Middleware runtime. */
export function requestPlatform(): RequestPlatform {
  return process.env.VERCEL === '1' ? 'vercel' : 'self-hosted';
}

/**
 * Client address used for rate-limit and abuse buckets.
 *
 * Vercel overwrites `x-forwarded-for` from the connection and derives
 * `x-real-ip` and `x-vercel-forwarded-for` from the same address (Vercel docs:
 * Request headers), so on Vercel the platform-owned `x-vercel-forwarded-for`
 * wins first: a client-supplied `x-real-ip`/`x-forwarded-for` cannot rotate
 * the bucket. Self-hosted deployments keep `x-real-ip` first because their
 * reverse proxy owns it and must strip incoming forwarding headers before
 * reaching the app; `x-forwarded-for` remains the last-resort fallback.
 */
export function clientIpFromHeaders(
  headers: RequestHeaders,
  platform: RequestPlatform = requestPlatform(),
): string {
  const order: readonly string[] =
    platform === 'vercel'
      ? ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for']
      : ['x-real-ip', 'x-vercel-forwarded-for', 'x-forwarded-for'];
  for (const name of order) {
    const value = headers.get(name)?.split(',')[0]?.trim();
    if (value) return value;
  }
  return 'unknown';
}

function identityFor(caller: Caller, req: Request, kind: 'user' | 'key' | 'ip'): string {
  switch (kind) {
    case 'user':
      if (caller.kind === 'session' || caller.kind === 'delegated') return caller.userId;
      // A service key gets its own bucket; otherwise every key collapses together.
      if (caller.kind === 'service') return caller.keyId;
      return 'anonymous';
    case 'key':
      if (caller.kind === 'service' || caller.kind === 'delegated') return caller.keyId;
      return 'anonymous';
    case 'ip':
      return clientIpFromHeaders(req.headers);
  }
}

/** Method + path for logs; ids/tokens are redacted (never the raw value). */
export function routeOf(req: Request, pathname = new URL(req.url).pathname): string {
  const redacted = pathname
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/[A-Za-z0-9_-]{24,}/g, '/:token');
  return `${req.method} ${redacted}`;
}

function errorResponse(
  err: unknown,
  requestId: string,
  cors: CorsContext,
  deps: DoorDeps,
  route: string,
  extraHeaders: Record<string, string> = {},
): Response {
  const envelope = toEnvelope(err, requestId);
  const status = err instanceof DomainError ? httpStatusFor(err.code) : 500;

  const entry: LogEntry = {
    level: err instanceof DomainError ? 'warn' : 'error',
    requestId,
    code: envelope.error.code,
    // Never log a raw 500 message: it may carry SQL or PII.
    message: err instanceof DomainError ? err.message : 'Internal server error',
    ...(err instanceof Error && err.stack ? { stack: err.stack } : {}),
  };
  deps.logger(entry);
  if (status >= 500 && deps.captureError) {
    deps.captureError(err, { requestId, route, code: envelope.error.code });
  }

  const headers = { ...baseHeaders(requestId, cors), ...extraHeaders };
  if (status === 401) {
    headers['www-authenticate'] = 'Bearer';
  }
  return new Response(JSON.stringify(envelope), {
    status,
    headers,
  });
}

/** Clones a handler Response to add the correlation header without losing its body. */
function withRequestId(res: Response, requestId: string, cors: CorsContext): Response {
  const headers = new Headers(res.headers);
  headers.set('x-request-id', requestId);
  for (const [key, value] of Object.entries(corsHeaders(cors))) headers.set(key, value);
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

/**
 * Reads the request body as text under a hard byte cap. Used when no
 * trustworthy `content-length` header is present (chunked transfer, proxies
 * that strip the header): the stream is consumed incrementally and aborted as
 * soon as the cap is exceeded, so an attacker cannot stream an unbounded body.
 */
async function readBodyText(req: Request): Promise<string> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new DomainError('payload_too_large');
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return text;
}

async function readBody(req: Request, options: DoorOptions): Promise<unknown> {
  // Reject oversized bodies before parsing. Only when the header is present
  // and numeric can it be trusted to reflect the real size; otherwise the
  // stream itself is read under the hard cap.
  const declaredLength = req.headers.get('content-length');
  let text: string;
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isFinite(length) || length < 0) {
      text = await readBodyText(req);
    } else if (length > MAX_BODY_BYTES) {
      throw new DomainError('payload_too_large');
    } else {
      text = await req.text();
    }
  } else {
    text = await readBodyText(req);
  }

  // Bodyless POST/PATCH/PUT (e.g. adding an existing member) are legitimate:
  // an empty payload reaches the handler as `undefined`, so the route decides
  // whether it accepts it. Malformed JSON still fails closed.
  if (text.trim() === '') {
    if (!options.schema) return undefined;
    const parsedEmpty = options.schema.safeParse(undefined);
    if (!parsedEmpty.success) {
      throw new DomainError('validation_failed', 'Validation failed', parsedEmpty.error.flatten());
    }
    return parsedEmpty.data;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DomainError('validation_failed', 'Invalid JSON body', {
      formErrors: ['Invalid JSON body'],
      fieldErrors: {},
    });
  }
  if (!options.schema) return raw;
  const parsed = options.schema.safeParse(raw);
  if (!parsed.success) {
    throw new DomainError('validation_failed', 'Validation failed', parsed.error.flatten());
  }
  return parsed.data;
}

/**
 * Module routes name their module (`moduleKey`), so the grant is checked
 * against that module and the requested scopes must be declared by its
 * manifest. A module route never falls back to Core roles: two modules that
 * share a scope name must not open each other. No access and an unknown
 * module answer the same 403, so existence is not leaked.
 */
async function authorizeRequest(
  caller: Caller,
  options: DoorOptions,
  deps: DoorDeps,
): Promise<Caller> {
  if (!options.moduleKey) {
    return options.scopes.length > 0 ? authorize(caller, options.scopes) : caller;
  }
  if (caller.kind === 'anon') throw new DomainError('unauthorized');
  const granted = deps.moduleScopes
    ? await deps.moduleScopes(caller, options.moduleKey)
    : null;
  if (!granted) throw new DomainError('insufficient_scope');
  const missing = options.scopes.filter((scope) => !granted.includes(scope));
  if (missing.length > 0) throw new DomainError('insufficient_scope');
  // The manifest says what the module offers; a delegated key only gets what
  // its own scopes allow. Without this, a read-only key would carry the whole
  // module (write included) just because the module is public and active.
  if (caller.kind === 'delegated') {
    const readWrite = caller.scopes.includes(`${options.moduleKey}:read_write`);
    const read = readWrite || caller.scopes.includes(`${options.moduleKey}:read`);
    const outsideKey = options.scopes.some((scope) => {
      const write = scope.endsWith(':write') || scope.endsWith(':read_write');
      return write ? !readWrite : !read;
    });
    if (outsideKey) throw new DomainError('insufficient_scope');
  }
  return caller;
}

export async function withDoor(
  req: Request,
  options: DoorOptions,
  deps: DoorDeps,
  handler: (ctx: RequestContext) => Promise<Response | JsonValue>,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const started = Date.now();
  let actor: string | undefined;
  const response = await runDoor(req, options, deps, handler, requestId, (caller) => {
    actor = actorLabel(caller);
  });

  if (
    deps.afterWrite &&
    response.status < 400 &&
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
  ) {
    // Fire and forget: the response already left; a slow publish never blocks it.
    void Promise.resolve(deps.afterWrite()).catch(() => undefined);
  }

  deps.logger({
    level: response.status >= 500 ? 'error' : 'info',
    requestId,
    message: 'request completed',
    route: routeOf(req),
    status: response.status,
    durationMs: Date.now() - started,
    ...(actor ? { actor } : {}),
  });
  return response;
}

/** Correlation label for the log: never the email or IP. */
function actorLabel(caller: Caller): string {
  switch (caller.kind) {
    case 'session':
    case 'delegated':
    case 'oauth':
      return `session:${caller.userId}`;
    case 'service':
      return `service:${caller.keyId}`;
    case 'anon':
      return 'anon';
  }
}

async function runDoor(
  req: Request,
  options: DoorOptions,
  deps: DoorDeps,
  handler: (ctx: RequestContext) => Promise<Response | JsonValue>,
  requestId: string,
  onCaller: (caller: Caller) => void,
): Promise<Response> {
  const cors = resolveCors(req, options);

  // CORS preflight: answered before auth and rate limiting (no credentials needed).
  if (req.method === 'OPTIONS' && options.cors) {
    if (cors.origin && !cors.allowed) {
      return errorResponse(new DomainError('cors_origin_not_allowed'), requestId, cors, deps, routeOf(req));
    }
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders(cors),
        'access-control-allow-methods': ALLOW_METHODS,
        'access-control-allow-headers': ALLOW_HEADERS,
        'x-request-id': requestId,
      },
    });
  }

  try {
    // Public routes tolerate an invalid/expired token so mobile clients can keep
    // fetching /instance and /health between refreshes; scoped routes keep 401.
    let caller: Caller;
    try {
      caller = await options.auth(req);
    } catch (err) {
      if (options.scopes.length === 0 && err instanceof DomainError && err.code === 'unauthorized') {
        caller = { kind: 'anon' };
      } else {
        throw err;
      }
    }

    // Scope enforcement (ADR 0004): the guard consumes options.scopes before
    // rate limiting, so unauthorized callers never consume rate-limit budget.
    // With an empty scopes list the route is public: the caller passes through.
    const authorizedCaller = await authorizeRequest(caller, options, deps);
    onCaller(authorizedCaller);

    if (options.rateLimit) {
      const identity = identityFor(authorizedCaller, req, options.rateLimit.identity);
      // A named bucket is shared on purpose; without one the budget is the
      // route's own, so a screen full of reads can never spend a write's few
      // (and a write's low limit never 429s the reads around it).
      const key = options.rateLimit.bucket
        ? `${options.rateLimit.bucket}:${identity}`
        : `${options.rateLimit.identity}:${options.rateLimit.route ?? routeOf(req)}:${identity}`;
      const result = await checkRateLimit(
        deps.rateLimitStorage,
        key,
        { limit: options.rateLimit.limit, windowSeconds: options.rateLimit.windowSeconds ?? WINDOW_SECONDS },
      );
      if (!result.allowed) {
        return errorResponse(new DomainError('rate_limited'), requestId, cors, deps, routeOf(req), {
          'retry-after': String(result.retryAfterSeconds),
        });
      }
    }

    const body =
      BODY_METHODS.has(req.method) && options.bodyMode !== 'multipart'
        ? await readBody(req, options)
        : undefined;

    // Maintenance mode is a write guard, not a read lock: GET/HEAD/OPTIONS keep
    // serving the app and the panel. It runs after auth and rate limiting so an
    // anonymous flood cannot turn it into an unauthenticated DB read. Its own
    // cron endpoints are exempt so a run can finish and report, and the write
    // that turns it off must pass too: the restored instance boots with the
    // flag already on and the owner needs a way back.
    if (
      !SAFE_METHODS.has(req.method) &&
      deps.maintenanceMode &&
      !maintenanceExempt(req) &&
      !maintenanceToggle(req, body) &&
      (await deps.maintenanceMode())
    ) {
      return errorResponse(new DomainError('maintenance'), requestId, cors, deps, routeOf(req));
    }

    const ctx: RequestContext = {
      requestId,
      caller: authorizedCaller,
      body,
      searchParams: new URL(req.url).searchParams,
    };

    const result = await handler(ctx);

    if (result instanceof Response) {
      return withRequestId(result, requestId, cors);
    }

    // Handler convention: { status, body } customizes the HTTP status (e.g. 201).
    if (
      result !== null &&
      typeof result === 'object' &&
      'status' in result &&
      'body' in result
    ) {
      const { status, body: responseBody } = result as { status: number; body: JsonValue };
      // 204/205/304 must not carry a body: the Response constructor throws, which
      // turned every successful delete into a 500 after the write had happened.
      const bodyless = status === 204 || status === 205 || status === 304;
      return new Response(bodyless ? null : JSON.stringify(responseBody), {
        status,
        headers: baseHeaders(requestId, cors),
      });
    }

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: baseHeaders(requestId, cors),
    });
  } catch (err) {
    return errorResponse(err, requestId, cors, deps, routeOf(req));
  }
}
