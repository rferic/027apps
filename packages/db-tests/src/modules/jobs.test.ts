import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import {
  activateModule,
  deactivateModule,
  installModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import {
  runDueModuleJobs,
  runModuleJobNow,
  TICK_LOOKBACK_MINUTES,
} from "@027apps/core/modules/jobs.js";
import { sha256 } from "@027apps/core/modules/manifest.js";
import type { Caller } from "@027apps/core/api/types.js";

const UP = `
create table job_log (id bigserial primary key, ran_at timestamptz not null default now());
create function job_ping() returns void
language sql
as $$ insert into job_log default values; $$;
create function job_boom() returns void
language plpgsql
as $$ begin raise exception 'boom'; end $$;
`;
const DOWN = "drop table if exists job_log cascade;";

const email = (name: string) => `job-${name}-${Date.now()}-${Math.random()}@test.local`;

async function inRollback(fn: (c: ClientBase) => Promise<void>): Promise<void> {
  await withClient(async (c) => {
    await c.query("BEGIN");
    try {
      await fn(c);
    } finally {
      await c.query("ROLLBACK");
    }
  });
}

function deps(c: ClientBase): ModulesDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint module_op");
      try {
        const result = await fn(db);
        await c.query("release savepoint module_op");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint module_op");
        throw error;
      }
    },
    moduleRoot: (key) => `/modules/${key}`,
    readFile: async (path) =>
      path.endsWith(".svg") ? '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor"></svg>' : "# Module",
  };
}

function manifest(key: string, job: string, overrides: Record<string, unknown> = {}) {
  return {
    key,
    name: key,
    branding: { description: key, icon: "assets/icon.svg", color: "teal" },
    version: "1.0.0",
    contract: 1,
    is_public: false,
    migrations: [
      { version: "1.0.0", up: UP, down: DOWN, digest: sha256(UP), down_digest: sha256(DOWN) },
    ],
    settings: [],
    i18n: ["en"],
    scopes: [],
    mcp_tools: [],
    channels: [],
    events: [],
    admin_pages: [],
    dashboard_widgets: [],
    jobs: [{ key: job, schedule: "* * * * *", fn: job === "ping" ? "job_ping" : "job_boom", timeout_seconds: 5 }],
    docs: { readme: "README.md" },
    ...overrides,
  };
}

async function session(
  c: ClientBase,
  role: "super_admin" | "admin",
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: email(role), role });
  return { kind: "session", userId: id, role };
}

describe("module jobs", () => {
  it("runs a due job once per minute and not at all when disabled", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      await installModule(deps(c), admin, manifest("jobs-module", "ping"));
      await activateModule(deps(c), admin, "jobs-module");

      const first = await runDueModuleJobs(deps(c), new Date("2026-11-13T10:05:30Z"));
      const mine = first.runs.filter((run) => run.module_key === "jobs-module");
      expect(mine).toEqual([
        { module_key: "jobs-module", job_key: "ping", status: "ok", duration_ms: expect.any(Number) },
      ]);

      // Same minute: the claim is taken, nothing runs twice.
      const again = await runDueModuleJobs(deps(c), new Date("2026-11-13T10:05:50Z"));
      expect(again.runs.filter((run) => run.module_key === "jobs-module")).toEqual([
        { module_key: "jobs-module", job_key: "ping", status: "skipped" },
      ]);

      const { rows: count } = await query(c, "select count(*)::int as n from module_jobs_module.job_log");
      expect(count[0].n).toBe(1);

      // Next minute runs again.
      await runDueModuleJobs(deps(c), new Date("2026-11-13T10:06:00Z"));
      const { rows: after } = await query(c, "select count(*)::int as n from module_jobs_module.job_log");
      expect(after[0].n).toBe(2);

      // A deactivated module is not dispatched.
      await deactivateModule(deps(c), admin, "jobs-module");
      await runDueModuleJobs(deps(c), new Date("2026-11-13T10:07:00Z"));
      const { rows: disabled } = await query(c, "select count(*)::int as n from module_jobs_module.job_log");
      expect(disabled[0].n).toBe(2);
    });
  });

  it("catches an hourly job from a coarser tick through the lookback", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      await installModule(
        deps(c),
        admin,
        manifest("jobs-module", "ping", {
          jobs: [
            { key: "ping", schedule: "0 * * * *", fn: "job_ping", timeout_seconds: 5 },
          ],
        }),
      );
      await activateModule(deps(c), admin, "jobs-module");

      // The tick lands at 12:05; the job belongs to 12:00.
      const result = await runDueModuleJobs(deps(c), new Date("2026-11-13T12:05:10Z"), {
        lookback_minutes: 5,
      });
      const mine = result.runs.filter((run) => run.module_key === "jobs-module");
      expect(mine).toEqual([
        { module_key: "jobs-module", job_key: "ping", status: "ok", duration_ms: expect.any(Number) },
      ]);

      const { rows } = await query(
        c,
        "select scheduled_for from public.module_job_runs where module_key = 'jobs-module'",
      );
      expect(new Date(String(rows[0].scheduled_for)).toISOString()).toBe(
        "2026-11-13T12:00:00.000Z",
      );

      // A second tick inside the window claims nothing new (12:00 is still in
      // the 12:00–12:05 window; the claim is what reports it as skipped).
      const again = await runDueModuleJobs(deps(c), new Date("2026-11-13T12:05:40Z"), {
        lookback_minutes: 5,
      });
      expect(again.runs.filter((run) => run.module_key === "jobs-module")).toEqual([
        { module_key: "jobs-module", job_key: "ping", status: "skipped" },
      ]);
    });
  });

  it("catches a slot the tick missed by twenty minutes", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      await installModule(
        deps(c),
        admin,
        manifest("jobs-module", "ping", {
          jobs: [
            { key: "ping", schedule: "5 * * * *", fn: "job_ping", timeout_seconds: 5 },
          ],
        }),
      );
      await activateModule(deps(c), admin, "jobs-module");

      // GitHub delivered about three ticks a day instead of 288, so a window of
      // five minutes left the hourly slot at :05 unclaimed. The tick at 12:25
      // has to reach back to 12:05; the claim keeps it a single run.
      const result = await runDueModuleJobs(deps(c), new Date("2026-11-13T12:25:00Z"), {
        lookback_minutes: TICK_LOOKBACK_MINUTES,
      });
      expect(result.runs.filter((run) => run.module_key === "jobs-module")).toEqual([
        { module_key: "jobs-module", job_key: "ping", status: "ok", duration_ms: expect.any(Number) },
      ]);

      const { rows } = await query(
        c,
        "select scheduled_for from public.module_job_runs where module_key = 'jobs-module'",
      );
      expect(new Date(String(rows[0].scheduled_for)).toISOString()).toBe(
        "2026-11-13T12:05:00.000Z",
      );
    });
  });

  it("runs a job on demand and refuses it when the module is inactive", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      await installModule(deps(c), admin, manifest("jobs-module", "ping"));
      await activateModule(deps(c), admin, "jobs-module");

      const first = await runModuleJobNow(
        deps(c),
        "jobs-module",
        "ping",
        new Date("2026-11-13T10:05:00.100Z"),
      );
      const second = await runModuleJobNow(
        deps(c),
        "jobs-module",
        "ping",
        new Date("2026-11-13T10:05:00.900Z"),
      );
      expect(first.status).toBe("ok");
      expect(second.status).toBe("ok");
      const { rows } = await query(c, "select count(*)::int as n from module_jobs_module.job_log");
      expect(rows[0].n).toBe(2);

      await deactivateModule(deps(c), admin, "jobs-module");
      await expect(
        runModuleJobNow(deps(c), "jobs-module", "ping", new Date("2026-11-13T10:06:00Z")),
      ).rejects.toMatchObject({ details: { code: "module_inactive" } });
    });
  });

  it("enqueues the notices a job returns, in the job's own transaction", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      const up = `
        create function job_notice() returns jsonb
        language sql
        as $fn$
          select jsonb_build_object('notices', jsonb_build_array(jsonb_build_object(
            'type', 'notice-module.created',
            'target', 'channel:notice-module-team',
            'resource', jsonb_build_object('title', 'una nota')
          )))
        $fn$;
      `;
      await installModule(
        deps(c),
        admin,
        manifest("notice-module", "notice", {
          migrations: [
            { version: "1.0.0", up, down: "drop function job_notice();", digest: sha256(up), down_digest: sha256("drop function job_notice();") },
          ],
          // A channel is not needed to enqueue: the outbox validates the target
          // shape, not the manifest, so the test keeps the package minimal.
          jobs: [{ key: "notice", schedule: "* * * * *", fn: "job_notice", timeout_seconds: 5 }],
        }),
      );
      await activateModule(deps(c), admin, "notice-module");

      const result = await runDueModuleJobs(deps(c), new Date("2026-11-13T10:05:00Z"));
      expect(
        result.runs.filter((run) => run.module_key === "notice-module"),
      ).toEqual([
        { module_key: "notice-module", job_key: "notice", status: "ok", duration_ms: expect.any(Number) },
      ]);

      const { rows } = await query(
        c,
        `select module_key, type, target, subject_id, resource, notify
           from public.event_outbox
          where type = 'notice-module.created'`,
      );
      expect(rows).toEqual([
        {
          module_key: "notice-module",
          type: "notice-module.created",
          target: "channel:notice-module-team",
          subject_id: null,
          resource: { title: "una nota" },
          // A notice without `notify` is an outbox row with no push, by design.
          notify: null,
        },
      ]);
    });
  });

  it("refuses a notice that speaks for another module", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      const up = `
        create function job_notice() returns jsonb
        language sql
        as $fn$
          select jsonb_build_object('notices', jsonb_build_array(jsonb_build_object(
            'type', 'other-module.created',
            'target', 'channel:notice-module-team',
            'resource', jsonb_build_object('title', 'una nota')
          )))
        $fn$;
      `;
      await installModule(
        deps(c),
        admin,
        manifest("notice-module", "notice", {
          migrations: [
            { version: "1.0.0", up, down: "drop function job_notice();", digest: sha256(up), down_digest: sha256("drop function job_notice();") },
          ],
          jobs: [{ key: "notice", schedule: "* * * * *", fn: "job_notice", timeout_seconds: 5 }],
        }),
      );
      await activateModule(deps(c), admin, "notice-module");

      const result = await runDueModuleJobs(deps(c), new Date("2026-11-13T10:05:00Z"));
      const mine = result.runs.filter((run) => run.module_key === "notice-module");
      expect(mine[0]).toMatchObject({ status: "error" });
      expect(mine[0]?.error).toContain("namespace");

      // The stamp never lands: the transaction rolled back with the refusal.
      const { rows } = await query(
        c,
        "select count(*)::int as n from public.event_outbox where type = 'other-module.created'",
      );
      expect(rows[0]?.n).toBe(0);
    });
  });

  it("refuses a notice addressed to every user or to the admins", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      const up = `
        create function job_broadcast() returns jsonb
        language sql
        as $fn$
          select jsonb_build_object('notices', jsonb_build_array(jsonb_build_object(
            'type', 'notice-module.created',
            'target', 'all',
            'resource', jsonb_build_object('title', 'una nota')
          )))
        $fn$;
      `;
      await installModule(
        deps(c),
        admin,
        manifest("notice-module", "broadcast", {
          migrations: [
            { version: "1.0.0", up, down: "drop function job_broadcast();", digest: sha256(up), down_digest: sha256("drop function job_broadcast();") },
          ],
          jobs: [{ key: "broadcast", schedule: "* * * * *", fn: "job_broadcast", timeout_seconds: 5 }],
        }),
      );
      await activateModule(deps(c), admin, "notice-module");

      const result = await runDueModuleJobs(deps(c), new Date("2026-11-13T10:05:00Z"));
      const mine = result.runs.filter((run) => run.module_key === "notice-module");
      expect(mine[0]).toMatchObject({ status: "error" });
      expect(mine[0]?.error).toContain("target");

      const { rows } = await query(
        c,
        "select count(*)::int as n from public.event_outbox where type = 'notice-module.created'",
      );
      expect(rows[0]?.n).toBe(0);
    });
  });

  it("a notice to one user needs that user's id", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      const up = `
        create function job_directed() returns jsonb
        language sql
        as $fn$
          select jsonb_build_object('notices', jsonb_build_array(jsonb_build_object(
            'type', 'notice-module.created',
            'target', 'user',
            'subject_id', 'not-a-uuid',
            'resource', jsonb_build_object('title', 'una nota')
          )))
        $fn$;
      `;
      await installModule(
        deps(c),
        admin,
        manifest("notice-module", "directed", {
          migrations: [
            { version: "1.0.0", up, down: "drop function job_directed();", digest: sha256(up), down_digest: sha256("drop function job_directed();") },
          ],
          jobs: [{ key: "directed", schedule: "* * * * *", fn: "job_directed", timeout_seconds: 5 }],
        }),
      );
      await activateModule(deps(c), admin, "notice-module");

      const result = await runDueModuleJobs(deps(c), new Date("2026-11-13T10:05:00Z"));
      const mine = result.runs.filter((run) => run.module_key === "notice-module");
      expect(mine[0]).toMatchObject({ status: "error" });
      expect(mine[0]?.error).toContain("valid user id");
    });
  });

  it("records a failure without aborting the batch", async () => {    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      await installModule(deps(c), admin, manifest("boom-module", "boom"));
      await activateModule(deps(c), admin, "boom-module");

      const result = await runDueModuleJobs(deps(c), new Date("2026-11-13T10:05:00Z"));
      const mine = result.runs.filter((run) => run.module_key === "boom-module");
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ status: "error", job_key: "boom" });
      expect(mine[0]?.error).toContain("boom");

      const { rows } = await query(
        c,
        "select status, error from public.module_job_runs where module_key = 'boom-module'",
      );
      expect(rows[0].status).toBe("error");
      expect(String(rows[0].error)).toContain("boom");
    });
  });
});
