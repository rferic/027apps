import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { query } from "../pg.js";
import { deps, inRollback, ROOT, session } from "./todo-fixture.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  upgradeModule,
} from "@027apps/core/modules/service.js";

/**
 * The 1.8.0 migration is the one that removes data on purpose (the categories
 * and their assignments), so it is pinned here: the column and the table are
 * gone after the upgrade, the tasks survive, and the manifest digests are the
 * bytes on disk. The `down` is run too: it must bring the schema back empty.
 */

const sha = (sql: string) => `sha256:${createHash("sha256").update(sql).digest("hex")}`;

type Migration = {
  version: string;
  up: string;
  down: string;
  digest: string;
  down_digest: string;
};

async function shippedManifest(): Promise<Record<string, unknown> & { migrations: Migration[] }> {
  return JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
}

describe("todo 1.7.0 → 1.8.0", () => {
  it("drops the category column and table, keeps the tasks and matches the digests", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      const root = await session(c, "super_admin");
      const manifest = await shippedManifest();
      const previous = {
        ...manifest,
        version: "1.7.0",
        migrations: manifest.migrations.filter((migration) => migration.version !== "1.8.0"),
      };

      // The local instance may already have the module: start from a clean one.
      const { rows: installed } = await query(
        c,
        "select state from public.module_registry where key = 'todo'",
      );
      if (installed[0]) await uninstallModule(deps(c), root, "todo", manifest, true);

      await installModule(deps(c), admin, previous);
      await activateModule(deps(c), admin, "todo");

      // What 1.7.0 allowed: a catalog row and a task that points at it.
      const { rows: category } = await query(
        c,
        "insert into module_todo.todo_categories (name) values ('Hogar') returning id",
      );
      const { rows: group } = await query(
        c,
        "insert into module_todo.todo_groups (name) values ('Casa') returning id",
      );
      await query(
        c,
        `insert into module_todo.todo_tasks (group_id, title, category_id)
         values ($1, 'Comprar pan', $2)`,
        [group[0]!.id, category[0]!.id],
      );

      const upgraded = await upgradeModule(deps(c), admin, "todo", manifest);
      expect(upgraded.version).toBe("1.8.0");
      expect(upgraded.state).toBe("active");

      const { rows: columns } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_todo' and table_name = 'todo_tasks'
            and column_name = 'category_id'`,
      );
      expect(columns).toEqual([]);

      const { rows: tables } = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_todo' and table_name = 'todo_categories'`,
      );
      expect(tables).toEqual([]);

      // Removing the axis never touches the tasks themselves.
      const { rows: tasks } = await query(c, "select title from module_todo.todo_tasks");
      expect(tasks.map((row) => row.title)).toEqual(["Comprar pan"]);

      const { rows: applied } = await query(
        c,
        `select version, ddl_digest from public.module_migrations
          where module_key = 'todo' and direction = 'up' order by version`,
      );
      expect(applied.map((row) => row.version)).toEqual([
        "1.0.0",
        "1.1.0",
        "1.2.0",
        "1.3.0",
        "1.4.0",
        "1.5.0",
        "1.7.0",
        "1.8.0",
      ]);

      const entry = manifest.migrations.find((migration) => migration.version === "1.8.0")!;
      const upSql = await readFile(resolve(ROOT, "sql/008-remove-categories.sql"), "utf8");
      const downSql = await readFile(resolve(ROOT, "sql/008-remove-categories.down.sql"), "utf8");
      expect(entry.digest).toBe(sha(upSql));
      expect(entry.down_digest).toBe(sha(downSql));
      expect(applied.find((row) => row.version === "1.8.0")?.ddl_digest).toBe(entry.digest);

      // The down brings the schema back, empty: no data is recovered. The
      // installer runs migrations with the module schema first on the path; the
      // file is unqualified like every other migration.
      await c.query("set local search_path = module_todo, public");
      await c.query(downSql);
      const { rows: restored } = await query(
        c,
        "select count(*)::int as rows from module_todo.todo_categories",
      );
      expect(restored[0]?.rows).toBe(0);
      const { rows: restoredColumn } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_todo' and table_name = 'todo_tasks'
            and column_name = 'category_id'`,
      );
      expect(restoredColumn).toHaveLength(1);
    });
  });
});
