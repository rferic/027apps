import type { RateLimitStorage } from './rate-limit-storage';
import type { ZodType } from 'zod';

/** Who is calling the API. The shape is resolved by the auth function. */
export type Caller =
  | { kind: 'session'; userId: string; role: 'super_admin' | 'admin' | 'user' }
  | { kind: 'service'; keyId: string; scopes: string[]; roleCap: 'admin' | 'super_admin' }
  | {
      kind: 'delegated';
      keyId: string;
      scopes: string[];
      roleCap: 'user' | 'admin' | 'super_admin';
      userId: string;
    }
  | {
      /**
       * An OAuth 2.1 access token the instance's authorization server (Supabase
       * Auth) issued to a third-party client with `client_id`. Same reach as a
       * delegated key: a plain user, bounded by the module scopes the token was
       * issued with, and never instance administration.
       */
      kind: 'oauth';
      userId: string;
      clientId: string;
      scopes: string[];
    }
  | { kind: 'anon' };

export interface RequestContext {
  requestId: string;
  caller: Caller;
  body?: unknown;
  searchParams: URLSearchParams;
}

export interface CorsOptions {
  /** Exact origins allowed, e.g. ["https://admin.example.com"]. No wildcards. */
  allowlist: string[];
}

export interface DoorOptions {
  /** Scopes the action requires. Consumed by the authorization guard (task-02). */
  scopes: string[];
  /**
   * Module the route belongs to. When set, the door resolves the caller's
   * access to that module and validates `scopes` against its manifest, instead
   * of the Core role scopes.
   */
  moduleKey?: string;
  auth: (req: Request) => Promise<Caller>;
  /**
   * Fixed one-minute window. Identity is derived from the caller. `bucket`
   * separates budgets of routes that share an identity: the shell's background
   * polling must never spend the budget a user action needs.
   */
  /**
   * Fixed window rate limit. `windowSeconds` defaults to the door's 60 s minute
   * window; routes with a slower budget (e.g. an invitation request that must
   * fan out a push to every admin) declare a larger window explicitly.
   */
  rateLimit?: {
    identity: 'user' | 'key' | 'ip';
    limit: number;
    windowSeconds?: number;
    bucket?: string;
    /**
     * The method + path the budget is keyed on when a transparent alias reaches
     * the same handler; defaults to `routeOf(req)`. Logs keep the path the
     * client actually called, so deprecated aliases stay visible.
     */
    route?: string;
  };
  /** Omit to skip CORS handling entirely. */
  cors?: CorsOptions;
  /** Validates bodies of POST/PATCH/PUT with `.safeParse()` (strictness lives in the schema). */
  schema?: ZodType;
  /**
   * How the door reads the body of POST/PATCH/PUT requests. `json` (default)
   * reads and validates the JSON body; `multipart` leaves the stream untouched
   * so the handler can call `req.formData()` and enforce its own size cap.
   */
  bodyMode?: "json" | "multipart";
}

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  level: LogLevel;
  requestId: string;
  code?: string;
  message: string;
  stack?: string;
  /** Request telemetry (correlation only; no PII). */
  route?: string;
  status?: number;
  durationMs?: number;
  actor?: string;
}

export interface DoorDeps {
  rateLimitStorage: RateLimitStorage;
  /**
   * Scopes the caller holds for a module, or `null` when it has no access
   * (unknown, inactive or ungranted). Used by routes that set `moduleKey`.
   */
  moduleScopes?: (caller: Caller, moduleKey: string) => Promise<readonly string[] | null>;
  logger: (entry: LogEntry) => void;
  /**
   * Reads `instance.maintenance_mode` once per unsafe request. When it is on,
   * writes answer 503 `maintenance` after auth and before the handler. Optional:
   * tests, scripts and read-only hosts keep working without the wiring.
   */
  maintenanceMode?: () => Promise<boolean>;
  /**
   * Runs after a successful write (2xx, non-GET). The admin uses it to publish
   * the outbox at once, so realtime and push do not wait for a scheduler.
   */
  afterWrite?: () => void | Promise<void>;
  /** Optional 5xx reporter (e.g. Sentry). Never called for 4xx. */
  captureError?: (
    err: unknown,
    context: { requestId: string; route: string; code: string },
  ) => void;
}

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
