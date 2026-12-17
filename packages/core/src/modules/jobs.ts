import { DomainError } from "../errors";
import { resetSessionSettings } from "./session-settings";
import { enqueueEvent } from "../realtime/service";
import type { QueryClient } from "../api/rate-limit-storage";
import type { JsonValue } from "../api/types";
import { isDueAt } from "./cron";
import type { ModulesDeps } from "./service";

type Job = { key: string; schedule: string; fn: string; timeout_seconds: number };

/**
 * What a module job may ask the Core to announce. Module SQL cannot write the
 * outbox (it never references `public`), so a job that has to notify somebody
 * without a user opening the app returns the notices it wants and the
 * dispatcher enqueues them in the same transaction as the stamps.
 */
type JobNotice = {
  type: string;
  target: string;
  subject_id?: string | null;
  resource: JsonValue;
  payload?: JsonValue | null;
  notify?: string[] | null;
};

const NOTICE_TYPE = /^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_.]*$/;
const MAX_NOTICES = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The `notices` array of a job's result, trusted only for the module that
 * returned it: the type must live in its own namespace and every entry goes
 * through the outbox's own validation before an insert.
 */
function noticesOf(result: unknown, moduleKey: string): JobNotice[] {
  if (typeof result !== "object" || result === null) return [];
  const raw = (result as { notices?: unknown }).notices;
  if (!Array.isArray(raw)) return [];
  if (raw.length > MAX_NOTICES) {
    throw new DomainError("validation_failed", "a module job returned too many notices");
  }
  // Two conventions coexist: the raw key (`notice-module.`) and the underscored
  // one the manifests use (`owe_no.`). Both are this module's namespace; neither
  // lets it speak for another.
  const namespaces = [moduleKey, moduleKey.replace(/-/g, "_")];
  return raw.map((entry) => {
    const notice = entry as Partial<JobNotice>;
    if (typeof notice.type !== "string" || !NOTICE_TYPE.test(notice.type)) {
      throw new DomainError("validation_failed", "a module notice has no valid type");
    }
    const noticeType = notice.type;
    if (!namespaces.some((prefix) => noticeType.startsWith(`${prefix}.`))) {
      throw new DomainError("validation_failed", "a module notice is outside its namespace");
    }
    if (typeof notice.target !== "string") {
      throw new DomainError("validation_failed", "a module notice has no target");
    }
    // A module job may speak to its own channels and to a concrete person. It
    // never gets the broadcast targets (`all`, `admins`): the installer
    // sandboxes module SQL, and a job must not reach every device.
    if (notice.target === "user") {
      if (typeof notice.subject_id !== "string" || !UUID.test(notice.subject_id)) {
        throw new DomainError("validation_failed", "a module notice to a user needs a valid user id");
      }
    } else if (!notice.target.startsWith("channel:")) {
      throw new DomainError("validation_failed", "a module notice cannot use that target");
    }
    if (typeof notice.resource !== "object" || notice.resource === null) {
      throw new DomainError("validation_failed", "a module notice has no resource");
    }
    return {
      type: notice.type,
      target: notice.target,
      subject_id: notice.subject_id ?? null,
      resource: notice.resource as JsonValue,
      payload: notice.payload ?? null,
      notify: notice.notify ?? null,
    };
  });
}

export type JobRunResult = {
  module_key: string;
  job_key: string;
  status: "ok" | "error" | "skipped";
  duration_ms?: number;
  error?: string;
};

export type DispatchResult = { runs: JobRunResult[]; executed: number; failed: number };

const IDENT = /^[a-z][a-z0-9_]{0,62}$/;

function schemaFor(key: string): string {
  return `module_${key.replace(/-/g, "_")}`;
}

/**
 * The module's own settings and the instance timezone, exposed to the job
 * function through transaction-local session settings because module SQL may
 * not read `public`: `app.module_settings` is a JSON object keyed by the full
 * setting key (`finances.statement_reminder_days` → value) and
 * `app.instance_timezone` is the IANA zone from `localization.timezone`.
 */
async function jobContext(
  db: QueryClient,
  moduleKey: string,
): Promise<{ settings: Record<string, unknown>; timeZone: string }> {
  const category = moduleKey.replace(/-/g, "_");
  const { rows } = await db.query(
    `select key, value from public.settings
      where category_key = $1 or key = 'localization.timezone'`,
    [category],
  );
  const settings: Record<string, unknown> = {};
  let timeZone = "UTC";
  for (const row of rows) {
    const key = String(row.key ?? "");
    if (key === "localization.timezone") {
      if (typeof row.value === "string" && row.value.trim() !== "") timeZone = row.value.trim();
      continue;
    }
    if (key.startsWith(`${category}.`)) settings[key] = row.value ?? null;
  }
  return { settings, timeZone };
}

/** Minute precision: the claim key for one scheduled execution. */
function scheduledFor(now: Date): Date {
  const minute = new Date(now);
  minute.setUTCSeconds(0, 0);
  return minute;
}

function message(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, 500);
}

/**
 * Claims one execution and runs it. The row in `module_job_runs` is the claim
 * (unique per module/job/timestamp), so a second dispatcher call in the same
 * minute gets `skipped`. The function runs inside a real transaction: that is
 * what makes `SET LOCAL statement_timeout` and `search_path` survive to the
 * call. A failure is recorded and returned, never thrown to the batch.
 */
async function executeJob(
  deps: ModulesDeps,
  moduleKey: string,
  job: Job,
  claimAt: Date,
): Promise<JobRunResult> {
  if (!deps.withTransaction) throw new DomainError("internal", "jobs need a transaction runner");
  if (!IDENT.test(job.fn)) {
    return { module_key: moduleKey, job_key: job.key, status: "error", error: "invalid function" };
  }

  const { rows: claim } = await deps.db.query(
    `insert into public.module_job_runs (module_key, job_key, scheduled_for)
     values ($1, $2, $3)
     on conflict (module_key, job_key, scheduled_for) do nothing
     returning id`,
    [moduleKey, job.key, claimAt.toISOString()],
  );
  const runId = claim[0]?.id;
  if (!runId) return { module_key: moduleKey, job_key: job.key, status: "skipped" };

  const started = Date.now();
  try {
    await deps.withTransaction(async (db: QueryClient) => {
      try {
        await db.query(`set local statement_timeout = ${Number(job.timeout_seconds) * 1000}`);
        // Unqualified tables resolve against the module schema, as in migrations.
        await db.query(`set local search_path to ${quote(schemaFor(moduleKey))}`);
        // A module job cannot read `public` (the installer forbids it), so the
        // module's settings and the instance timezone arrive as session locals.
        const context = await jobContext(db, moduleKey);
        await db.query(
          `select set_config('app.module_settings', $1, true),
                  set_config('app.instance_timezone', $2, true)`,
          [JSON.stringify(context.settings), context.timeZone],
        );
        const { rows } = await db.query(`select ${quote(job.fn)}() as result`);
        for (const notice of noticesOf(rows[0]?.result, moduleKey)) {
          await enqueueEvent(db, { module_key: moduleKey, ...notice });
        }
      } finally {
        await resetSessionSettings(db);
      }
    });
    const duration = Date.now() - started;
    await deps.db.query(
      `update public.module_job_runs
          set status = 'ok', finished_at = now(), duration_ms = $2
        where id = $1`,
      [runId, duration],
    );
    return { module_key: moduleKey, job_key: job.key, status: "ok", duration_ms: duration };
  } catch (error) {
    const duration = Date.now() - started;
    await deps.db.query(
      `update public.module_job_runs
          set status = 'error', finished_at = now(), duration_ms = $2, error = $3
        where id = $1`,
      [runId, duration, message(error)],
    );
    return {
      module_key: moduleKey,
      job_key: job.key,
      status: "error",
      duration_ms: duration,
      error: message(error),
    };
  }
}

export type DispatchOptions = {
  /**
   * Also evaluate the N minutes before `now`. A minute ticker leaves it at 0;
   * a coarser scheduler (a 5-minute platform cron) passes its interval so a
   * `0 * * * *` job still runs when the tick lands at :05. The per-minute claim
   * keeps the lookback idempotent.
   */
  lookback_minutes?: number;
};

/** A late scheduler must not replay an unbounded backlog in one request. */
export const MAX_LOOKBACK_MINUTES = 30;

/**
 * The window a cron tick evaluates. GitHub honours only a fraction of the
 * five-minute schedule it is asked for (53 ticks in 18 days on this
 * repository), so a five-minute window leaves most slots unclaimed: the hourly
 * job at :05 never runs when the tick lands at :23. The widest window the
 * dispatcher allows lets a late tick catch up what it missed, and the
 * per-minute claim keeps each slot a single run.
 */
export const TICK_LOOKBACK_MINUTES = MAX_LOOKBACK_MINUTES;

/**
 * Runs every job that is due in this minute (and, with a lookback, in the
 * previous ones) for active modules.
 */
export async function runDueModuleJobs(
  deps: ModulesDeps,
  now: Date = new Date(),
  options: DispatchOptions = {},
): Promise<DispatchResult> {
  const last = scheduledFor(now);
  const lookback = Math.min(
    Math.max(Math.trunc(options.lookback_minutes ?? 0), 0),
    MAX_LOOKBACK_MINUTES,
  );
  const minutes: Date[] = [];
  for (let offset = lookback; offset >= 0; offset -= 1) {
    minutes.push(new Date(last.getTime() - offset * 60_000));
  }

  const { rows } = await deps.db.query(
    `select key, jobs from public.module_registry
      where state = 'active' and jsonb_array_length(jobs) > 0`,
  );

  const runs: JobRunResult[] = [];
  let executed = 0;
  let failed = 0;

  for (const row of rows) {
    const moduleKey = String(row.key);
    for (const job of (row.jobs as Job[] | null) ?? []) {
      for (const at of minutes) {
        if (!isDueAt(job.schedule, at)) continue;
        const result = await executeJob(deps, moduleKey, job, at);
        runs.push(result);
        if (result.status === "ok") executed += 1;
        else if (result.status === "error") failed += 1;
      }
    }
  }

  return { runs, executed, failed };
}

/**
 * Manual run from the panel. The claim uses the exact timestamp, not the
 * minute, so a manual click never steals the scheduled slot (and vice versa).
 */
export async function runModuleJobNow(
  deps: ModulesDeps,
  key: string,
  jobKey: string,
  now: Date = new Date(),
): Promise<JobRunResult> {
  const { rows } = await deps.db.query(
    "select state, jobs from public.module_registry where key = $1",
    [key],
  );
  const row = rows[0];
  if (!row) throw new DomainError("not_found");
  if (row.state !== "active") {
    throw new DomainError("conflict", "module is not active", { code: "module_inactive" });
  }
  const job = ((row.jobs as Job[] | null) ?? []).find((candidate) => candidate.key === jobKey);
  if (!job) throw new DomainError("not_found");
  return executeJob(deps, key, job, now);
}

/** Job history for the panel, newest first. */
export async function listModuleJobRuns(
  deps: ModulesDeps,
  moduleKey: string,
  limit = 20,
): Promise<JobRunResult[]> {
  const { rows } = await deps.db.query(
    `select job_key, status, duration_ms, error
       from public.module_job_runs
      where module_key = $1
      order by started_at desc
      limit $2`,
    [moduleKey, limit],
  );
  return rows.map((row) => ({
    module_key: moduleKey,
    job_key: String(row.job_key),
    status: row.status as JobRunResult["status"],
    ...(row.duration_ms === null ? {} : { duration_ms: Number(row.duration_ms) }),
    ...(row.error === null ? {} : { error: String(row.error) }),
  }));
}

function quote(identifier: string): string {
  return `"${identifier}"`;
}
