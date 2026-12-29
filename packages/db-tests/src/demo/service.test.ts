import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import { installTodo } from "../modules/todo-fixture.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import { sha256 } from "@027apps/core/modules/manifest.js";
import {
  DEMO_CATEGORY,
  DEMO_INVITATION,
  DEMO_USERS,
  clearDemo,
  demoStatus,
  seedDemo,
  type DemoDeps,
} from "@027apps/core/demo/service.js";
import { demoSeedRoute, type DemoRouteDeps } from "@027apps/core/demo/api.js";
import type { Caller } from "@027apps/core/api/types.js";

const email = (name: string) => `demo-${name}-${Date.now()}-${Math.random()}@test.local`;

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

function packageModulesDeps(c: ClientBase, root: string): ModulesDeps {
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
    moduleRoot: () => root,
    readFile: (path) => readFile(path, "utf8"),
  };
}

function modulesDeps(c: ClientBase): ModulesDeps {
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
    moduleRoot: () => "/modules",
    readFile: async (path) =>
      path.endsWith(".svg")
        ? '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor"></svg>'
        : "# Module",
  };
}

const FINANCES_ROOT = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../../finances",
);

async function installFinances(c: ClientBase): Promise<void> {
  const manifest = JSON.parse(
    await readFile(resolve(FINANCES_ROOT, "manifest.json"), "utf8"),
  ) as Record<string, unknown>;
  const deps = packageModulesDeps(c, FINANCES_ROOT);
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'finances'",
  );
  if (installed[0]) await uninstallModule(deps, superAdmin, "finances", manifest, true);
  await installModule(deps, admin, manifest);
  await activateModule(deps, admin, "finances");
}

const DATES_ROOT = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../../dates",
);

async function installDates(c: ClientBase): Promise<void> {
  const manifest = JSON.parse(
    await readFile(resolve(DATES_ROOT, "manifest.json"), "utf8"),
  ) as Record<string, unknown>;
  const deps = packageModulesDeps(c, DATES_ROOT);
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'dates'",
  );
  if (installed[0]) await uninstallModule(deps, superAdmin, "dates", manifest, true);
  await installModule(deps, admin, manifest);
  await activateModule(deps, admin, "dates");
}

const PAPERS_ROOT = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../../papers",
);

async function installPapers(c: ClientBase): Promise<void> {
  const manifest = JSON.parse(
    await readFile(resolve(PAPERS_ROOT, "manifest.json"), "utf8"),
  ) as Record<string, unknown>;
  const deps = packageModulesDeps(c, PAPERS_ROOT);
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'papers'",
  );
  if (installed[0]) await uninstallModule(deps, superAdmin, "papers", manifest, true);
  await installModule(deps, admin, manifest);
  await activateModule(deps, admin, "papers");
}

function demoDeps(
  c: ClientBase,
  env: { nodeEnv?: string; allowDemo?: string } = {},
): DemoDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint demo_op");
      try {
        const result = await fn(db);
        await c.query("release savepoint demo_op");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint demo_op");
        throw error;
      }
    },
    auth: {
      async createUser(userEmail) {
        const id = randomUUID();
        await c.query(
          `insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at,
                                   raw_app_meta_data, raw_user_meta_data, aud, role)
           values ($1, '00000000-0000-0000-0000-000000000000', $2, 'x', now(),
                   '{"provider":"email","providers":["email"]}', '{}', 'authenticated', 'authenticated')`,
          [id, userEmail],
        );
        return { userId: id };
      },
      async deleteUser(userId) {
        await c.query("delete from auth.users where id = $1", [userId]);
      },
    },
    env,
  };
}

async function setDemoEnabled(c: ClientBase, enabled: boolean): Promise<void> {
  await c.query(
    `insert into public.settings (category_key, key, label, value, is_secret, is_public, mcp_access, sort_order)
     values ('instance', 'demo.enabled', 'Demo data', $1::jsonb, false, false, 'none', 30)
     on conflict (category_key, key) do update set value = excluded.value`,
    [JSON.stringify(enabled)],
  );
}

const enableDemo = (c: ClientBase) => setDemoEnabled(c, true);

async function session(
  c: ClientBase,
  role: "admin" | "super_admin" = "admin",
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: email(role), role });
  return { kind: "session", userId: id, role };
}

function demoRouteDeps(c: ClientBase, caller: Caller): DemoRouteDeps {
  return {
    door: {
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    auth: async () => caller,
    demo: demoDeps(c),
  };
}

function probeManifest() {
  const up = `
    create function seed_demo(ids jsonb) returns jsonb
    language sql as $$ select jsonb_build_object(
      'keys', (select jsonb_agg(k order by k) from (select jsonb_object_keys(ids) as k) as keys),
      'operator_id', ids ->> 'operator_id',
      'users', jsonb_array_length(ids -> 'users')
    ) $$;
    create function clear_demo() returns jsonb
    language sql as $$ select jsonb_build_object('ok', true) $$;
  `;
  const down = "drop function if exists clear_demo(); drop function if exists seed_demo(jsonb);";
  return manifest({
    key: "demo-probe",
    name: "Probe",
    migrations: [{ version: "1.0.0", up, down, digest: sha256(up), down_digest: sha256(down) }],
    i18n: ["en"],
    docs: { readme: "README.md" },
  });
}

function manifest(overrides: Record<string, unknown> = {}) {
  const up = `
    create function seed_demo(ids jsonb) returns jsonb
    language sql as $$ select jsonb_build_object('ok', true) $$;
    create function clear_demo() returns jsonb
    language plpgsql as $$ begin raise exception 'still linked'; end $$;
  `;
  const down = "drop function if exists clear_demo(); drop function if exists seed_demo(jsonb);";
  return {
    key: "demo-blocker",
    name: "Blocker",
    branding: { description: "Blocker", icon: "assets/icon.svg", color: "teal" },
    version: "1.0.0",
    contract: 1,
    is_public: false,
    migrations: [
      { version: "1.0.0", up, down, digest: sha256(up), down_digest: sha256(down) },
    ],
    settings: [],
    i18n: ["en"],
    scopes: [],
    mcp_tools: [],
    channels: [],
    events: [],
    admin_pages: [],
    demo: { seed_fn: "seed_demo", clear_fn: "clear_demo" },
    docs: { readme: "README.md" },
    ...overrides,
  };
}

describe("demo data", () => {
  it("is refused while the setting is off or the build is production", async () => {
    await inRollback(async (c) => {
      // The developer's local instance may already have it on: force the gate.
      await setDemoEnabled(c, false);
      const deps = demoDeps(c);
      expect((await demoStatus(deps)).enabled).toBe(false);
      await expect(seedDemo(deps)).rejects.toMatchObject({
        code: "insufficient_scope",
        details: { code: "demo_disabled" },
      });

      await enableDemo(c);
      const production = demoDeps(c, { nodeEnv: "production" });
      expect((await demoStatus(production)).production).toBe(true);
      await expect(seedDemo(production)).rejects.toMatchObject({
        details: { code: "demo_in_production" },
      });
      // Explicit staging opt-in.
      await expect(seedDemo(demoDeps(c, { nodeEnv: "production", allowDemo: "true" }))).resolves.toMatchObject({
        seeded: true,
      });
    });
  });

  it("seeds the dataset once, keeps it idempotent and clears it", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      const deps = demoDeps(c);

      const first = await seedDemo(deps);
      expect(first.seeded).toBe(true);
      expect(first.members).toBe(DEMO_USERS.length);

      const again = await seedDemo(deps);
      expect(again.members).toBe(DEMO_USERS.length);
      const { rows: categories } = await query(
        c,
        "select 1 from public.user_categories where slug = $1",
        [DEMO_CATEGORY.slug],
      );
      expect(categories).toHaveLength(1);
      const tokenHash = createHash("sha256").update(DEMO_INVITATION.token).digest("hex");
      const { rows: invitations } = await query(
        c,
        "select email, used_at from public.invitations where token_hash = $1",
        [tokenHash],
      );
      expect(invitations).toHaveLength(1);
      expect(invitations[0].email).toBe(DEMO_INVITATION.email);
      expect(invitations[0].used_at).toBeNull();

      // The demo accounts can open every active module: the Demo family
      // category holds the grant and each demo user has the matching
      // user_modules row, so seeding demo data needs no manual grant.
      const { rows: active } = await query(
        c,
        "select key from public.module_registry where state = 'active' order by key",
      );
      const activeKeys = active.map((row) => String(row.key));
      const { rows: categoryGrants } = await query(
        c,
        `select m.module_key from public.user_category_modules m
           join public.user_categories c on c.id = m.user_category_id
          where c.slug = $1 order by m.module_key`,
        [DEMO_CATEGORY.slug],
      );
      expect(categoryGrants.map((row) => row.module_key)).toEqual(activeKeys);
      const { rows: memberGrants } = await query(
        c,
        `select u.email,
                coalesce(
                  array_agg(g.module_key order by g.module_key)
                    filter (where g.module_key is not null),
                  array[]::text[]
                ) as modules
           from auth.users u
           join public.profiles p on p.id = u.id
           left join public.user_modules g on g.user_id = u.id and g.revoked_at is null
          where u.email like 'demo.%@example.test'
          group by u.email order by u.email`,
      );
      expect(memberGrants.map((row) => row.modules)).toEqual([
        activeKeys,
        activeKeys,
        activeKeys,
      ]);

      const cleared = await clearDemo(deps);
      expect(cleared.seeded).toBe(false);
      expect(cleared.members).toBe(0);
      const { rows: leftovers } = await query(
        c,
        "select (select count(*)::int from auth.users where email like 'demo.%@example.test') as users, (select count(*)::int from public.invitations where token_hash = $1) as invitations",
        [tokenHash],
      );
      expect(leftovers[0]).toMatchObject({ users: 0, invitations: 0 });
    });
  });

  it("refuses to clear while a module still holds demo data", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      const admin = await session(c);
      await installModule(modulesDeps(c), admin, manifest());
      await activateModule(modulesDeps(c), admin, "demo-blocker");

      const deps = demoDeps(c);
      await seedDemo(deps);
      await expect(clearDemo(deps)).rejects.toMatchObject({
        code: "conflict",
        details: { code: "demo_linked", module_key: "demo-blocker" },
      });
      // The failed clear rolled back: the marker is still there.
      expect((await demoStatus(deps)).seeded).toBe(true);
    });
  });

  it("seeds and clears the shipped NotNow module through its demo hooks", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      // The real package: manifest, digests, migrations and `seed_demo`.
      await installTodo(c);
      const deps = demoDeps(c);
      const counts = `select
          (select count(*)::int from module_todo.todo_groups where name = 'Demo family') as groups,
          (select count(*)::int from module_todo.todo_tasks) as tasks`;

      const seeded = await seedDemo(deps);
      expect(seeded.seeded).toBe(true);
      expect(seeded.pending).toEqual([]);
      expect(seeded.modules).toEqual([{ module_key: "todo", result: { groups: 1, tasks: 5 } }]);
      const { rows: after } = await query(c, counts);
      expect(after[0]).toMatchObject({ groups: 1, tasks: 5 });

      const cleared = await clearDemo(deps);
      expect(cleared.seeded).toBe(false);
      const { rows: left } = await query(c, counts);
      expect(left[0]).toMatchObject({ groups: 0, tasks: 0 });
    });
  });

  it("seeds and clears the shipped Finances module through its demo hooks", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      await installFinances(c);
      const deps = demoDeps(c);
      const counts = `select
          (select count(*)::int from module_finances.accounts where name = 'Familia Demo') as accounts,
          (select count(*)::int from module_finances.members m
             join module_finances.accounts a on a.id = m.account_id
            where a.name = 'Familia Demo') as members,
          (select count(*)::int from module_finances.movements mv
             join module_finances.accounts a on a.id = mv.account_id
            where a.name = 'Familia Demo') as movements,
          (select count(*)::int from module_finances.movements where concept = 'ALQUILER VIVIENDA') as spanish`;

      const seeded = await seedDemo(deps);
      expect(seeded.seeded).toBe(true);
      expect(seeded.modules.find((entry) => entry.module_key === "finances")?.result).toEqual({
        accounts: 1,
        members: 3,
        bank_accounts: 2,
        envelopes: 4,
        rules: 1,
        imports: 1,
        movements: 10,
      });
      const { rows: after } = await query(c, counts);
      expect(after[0]).toMatchObject({ accounts: 1, members: 3, movements: 10, spanish: 1 });

      // A second seed leaves the demo account alone and reports zero created.
      const again = await seedDemo(deps);
      expect(again.modules.find((entry) => entry.module_key === "finances")?.result).toEqual({
        accounts: 0,
      });

      const cleared = await clearDemo(deps);
      expect(cleared.seeded).toBe(false);
      const { rows: left } = await query(c, counts);
      expect(left[0]).toMatchObject({ accounts: 0, members: 0, movements: 0, spanish: 0 });
    });
  });

  it("seeds and clears the shipped Dates module through its demo hooks", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      // The real package: current manifest, digests, migrations and `seed_demo`.
      await installDates(c);
      const deps = demoDeps(c);
      const counts = `select
          (select count(*)::int from module_dates.dates_events e
            where e.title like 'Demo · %') as events,
          (select count(*)::int from module_dates.dates_event_reminders r
             join module_dates.dates_events e on e.id = r.event_id
            where e.title like 'Demo · %') as reminders,
          (select count(*)::int from module_dates.dates_event_participants p
             join module_dates.dates_events e on e.id = p.event_id
            where e.title like 'Demo · %') as participants`;

      const seeded = await seedDemo(deps);
      expect(seeded.seeded).toBe(true);
      expect(seeded.modules.find((entry) => entry.module_key === "dates")?.result).toEqual({
        events: 4,
        reminders: 4,
        participants: 5,
      });
      const { rows: after } = await query(c, counts);
      expect(after[0]).toMatchObject({ events: 4, reminders: 4, participants: 5 });

      // A second seed leaves the demo calendar alone and reports zero created.
      const again = await seedDemo(deps);
      expect(again.modules.find((entry) => entry.module_key === "dates")?.result).toEqual({
        events: 0,
        reminders: 0,
        participants: 0,
      });
      const { rows: still } = await query(c, counts);
      expect(still[0]).toMatchObject({ events: 4, reminders: 4, participants: 5 });

      const cleared = await clearDemo(deps);
      expect(cleared.seeded).toBe(false);
      const { rows: left } = await query(c, counts);
      expect(left[0]).toMatchObject({ events: 0, reminders: 0, participants: 0 });
    });
  });

  it("seeds and clears the shipped Papers module through its demo hooks", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      // The real package: current manifest, digests, migrations and `seed_demo`.
      await installPapers(c);
      const deps = demoDeps(c);
      const counts = `select
          (select count(*)::int from module_papers.papers d
            where d.title like 'Demo · %') as documents,
          (select count(*)::int from module_papers.paper_renewals r
             join module_papers.papers d on d.id = r.document_id
            where d.title like 'Demo · %') as renewals,
          (select count(*)::int from module_papers.paper_numbers n
             join module_papers.papers d on d.id = n.document_id
            where d.title like 'Demo · %') as numbers`;

      const seeded = await seedDemo(deps);
      expect(seeded.seeded).toBe(true);
      expect(seeded.modules.find((entry) => entry.module_key === "papers")?.result).toEqual({
        documents: 3,
        renewals: 1,
      });
      const { rows: after } = await query(c, counts);
      expect(after[0]).toMatchObject({ documents: 3, renewals: 1, numbers: 0 });

      // A second seed leaves the demo papers alone and reports zero created.
      const again = await seedDemo(deps);
      expect(again.modules.find((entry) => entry.module_key === "papers")?.result).toEqual({
        documents: 0,
        renewals: 0,
      });
      const { rows: still } = await query(c, counts);
      expect(still[0]).toMatchObject({ documents: 3, renewals: 1, numbers: 0 });

      const cleared = await clearDemo(deps);
      expect(cleared.seeded).toBe(false);
      const { rows: left } = await query(c, counts);
      expect(left[0]).toMatchObject({ documents: 0, renewals: 0, numbers: 0 });
    });
  });

  it("passes operator_id to module seed hooks and keeps the existing ids keys", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      const admin = await session(c);
      await installModule(modulesDeps(c), admin, probeManifest());
      await activateModule(modulesDeps(c), admin, "demo-probe");
      const deps = demoDeps(c);

      const withOperator = await seedDemo(deps, { operatorId: admin.userId });
      expect(
        withOperator.modules.find((entry) => entry.module_key === "demo-probe")?.result,
      ).toEqual({
        keys: ["category_id", "invitation_id", "operator_id", "users"],
        operator_id: admin.userId,
        users: 3,
      });

      const withoutOperator = await seedDemo(deps);
      expect(
        withoutOperator.modules.find((entry) => entry.module_key === "demo-probe")?.result,
      ).toEqual({
        keys: ["category_id", "invitation_id", "operator_id", "users"],
        operator_id: null,
        users: 3,
      });
    });
  });

  it("forwards the session caller id from POST /api/v1/demo and uses no operator for a service key", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      const admin = await session(c);
      await installModule(modulesDeps(c), admin, probeManifest());
      await activateModule(modulesDeps(c), admin, "demo-probe");

      const withSession = await demoSeedRoute(demoRouteDeps(c, admin))(
        new Request("http://local/api/v1/demo", { method: "POST" }),
      );
      expect(withSession.status).toBe(200);
      const sessionBody = (await withSession.json()) as {
        demo: { modules: { module_key: string; result: Record<string, unknown> | null }[] };
      };
      expect(
        sessionBody.demo.modules.find((entry) => entry.module_key === "demo-probe")?.result,
      ).toMatchObject({ operator_id: admin.userId });

      await clearDemo(demoDeps(c));
      const serviceCaller: Caller = {
        kind: "service",
        keyId: "key-1",
        scopes: ["settings:write"],
        roleCap: "admin",
      };
      const withService = await demoSeedRoute(demoRouteDeps(c, serviceCaller))(
        new Request("http://local/api/v1/demo", { method: "POST" }),
      );
      expect(withService.status).toBe(200);
      const serviceBody = (await withService.json()) as {
        demo: { modules: { module_key: string; result: Record<string, unknown> | null }[] };
      };
      expect(
        serviceBody.demo.modules.find((entry) => entry.module_key === "demo-probe")?.result,
      ).toMatchObject({ operator_id: null });
    });
  });

  it("names an active module the installed dataset does not include", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      const deps = demoDeps(c);
      // Seeded before the module is activated: exactly what staging did.
      await seedDemo(deps);

      const admin = await session(c);
      await installModule(modulesDeps(c), admin, manifest());
      await activateModule(modulesDeps(c), admin, "demo-blocker");

      const status = await demoStatus(deps);
      expect(status.seeded).toBe(true);
      expect(status.pending).toContain("demo-blocker");
      expect(status.modules.some((entry) => entry.module_key === "demo-blocker")).toBe(false);

      // Seeding again fills it in instead of leaving it silently short.
      const again = await seedDemo(deps);
      expect(again.pending).not.toContain("demo-blocker");
      expect(again.modules).toContainEqual({ module_key: "demo-blocker", result: { ok: true } });
    });
  });
});
