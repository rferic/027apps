import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  FINANZAS_CATEGORIES,
  FINANZAS_GROUPS,
  FINANZAS_LOCALES,
} from "./catalogue.generated";
import {
  FINANZAS_ATTRIBUTE_DOMAINS,
  localizedCatalogue,
} from "./catalogue";

/**
 * The closed catalogue is content from the spec (§5.1): 14 groups and 60 leaves
 * with their keys, directions and nine-locale labels. The generated files are
 * compared against the spec table itself so a typo or a missing leaf fails here,
 * and the SQL seed must carry every key exactly once.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC = resolve(ROOT, "../../docs/tasks/sprint-26-finanzas/spec.md");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"] as const;

function specTable(heading: string): { key: string; labels: Record<string, string> }[] {
  const markdown = readFileSync(SPEC, "utf8");
  const start = markdown.indexOf(heading);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const lines = markdown.slice(start).split("\n").slice(1);
  const rows: { key: string; labels: Record<string, string> }[] = [];
  let header = false;
  for (const line of lines) {
    if (!line.startsWith("|")) {
      if (rows.length > 0) break;
      continue;
    }
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.every((cell) => /^-+$/.test(cell))) {
      header = true;
      continue;
    }
    if (!header) continue;
    const match = /^`([^`]+)`$/.exec(cells[0] ?? "");
    if (!match) continue;
    rows.push({
      key: match[1]!,
      labels: Object.fromEntries(LOCALES.map((locale, index) => [locale, cells[index + 1]!])),
    });
  }
  return rows;
}

describe("finanzas category catalogue", () => {
  it("seeds exactly 14 groups and 60 leaves with unique keys", () => {
    expect(FINANZAS_GROUPS).toHaveLength(14);
    expect(FINANZAS_CATEGORIES).toHaveLength(60);
    expect(new Set(FINANZAS_GROUPS.map((row) => row.key)).size).toBe(14);
    expect(new Set(FINANZAS_CATEGORIES.map((row) => row.key)).size).toBe(60);
  });

  it("matches the spec table key by key and label by label in the nine locales", () => {
    const groups = specTable("**Grupos (14).**");
    const categories = specTable("**Hojas (60).**");
    expect(groups).toHaveLength(14);
    expect(categories).toHaveLength(60);
    expect(FINANZAS_GROUPS.map((row) => ({ key: row.key, labels: row.labels }))).toEqual(groups);
    expect(FINANZAS_CATEGORIES.map((row) => ({ key: row.key, labels: row.labels }))).toEqual(
      categories,
    );
  });

  it("keeps every key well formed, every leaf under a real group and every direction closed", () => {
    const groupKeys = new Set(FINANZAS_GROUPS.map((row) => row.key));
    for (const group of FINANZAS_GROUPS) {
      expect(group.key).toMatch(/^[a-z_]+$/);
      expect(group.key).not.toContain(".");
      expect(group.sort_order).toBeGreaterThan(0);
    }
    for (const category of FINANZAS_CATEGORIES) {
      expect(category.key).toMatch(/^[a-z_]+\.[a-z_]+$/);
      expect(groupKeys.has(category.group_key), category.key).toBe(true);
      expect(category.key.startsWith(`${category.group_key}.`), category.key).toBe(true);
      expect(["expense", "income", "internal"]).toContain(category.direction);
      expect(category.sort_order).toBeGreaterThan(0);
      if (category.group_key === "income") expect(category.direction).toBe("income");
      else if (category.group_key === "internal") expect(category.direction).toBe("internal");
      else expect(category.direction).toBe("expense");
    }
  });

  it("has every label translated in all nine locale files", () => {
    expect([...FINANZAS_LOCALES].sort()).toEqual([...LOCALES].sort());
    for (const locale of LOCALES) {
      const path = resolve(ROOT, "locales", `${locale}.json`);
      expect(existsSync(path), locale).toBe(true);
      const copy = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
      for (const group of FINANZAS_GROUPS) {
        expect(copy[group.label], `${locale} ${group.key}`).toBe(group.labels[locale]);
      }
      for (const category of FINANZAS_CATEGORIES) {
        expect(copy[category.label], `${locale} ${category.key}`).toBe(category.labels[locale]);
      }
    }
  });

  it("serves the catalogue localized in the request locale with the five domains", () => {
    const spanish = localizedCatalogue("es-ES");
    expect(spanish.locale).toBe("es");
    expect(spanish.groups).toHaveLength(14);
    expect(spanish.leaves).toHaveLength(60);
    expect(spanish.categories).toBe(spanish.leaves);
    expect(spanish.groups[0]).toEqual({ key: "home", label: "Hogar", sort_order: 1 });
    expect(spanish.leaves.find((leaf) => leaf.key === "food.groceries")).toEqual({
      key: "food.groceries",
      group_key: "food",
      direction: "expense",
      label: "Supermercado",
      sort_order: 12,
    });
    expect(spanish.groups.find((group) => group.key === "banca")).toEqual({
      key: "banca",
      label: "Ahorro e inversión",
      sort_order: 10,
    });
    expect(spanish.leaves.filter((leaf) => leaf.group_key === "banca")).toMatchObject([
      { key: "banca.savings", direction: "expense", label: "Ahorro" },
      { key: "banca.pots", direction: "expense", label: "Huchas" },
      { key: "banca.investment", direction: "expense", label: "Inversión" },
      { key: "banca.pensions", direction: "expense", label: "Pensiones" },
    ]);
    expect(spanish.leaves.find((leaf) => leaf.key === "finance.fees")?.group_key).toBe("finance");
    expect(spanish.attribute_domains).toEqual({
      nature: ["one_off", "subscription", "refund", "fee", "transfer"],
      recurring: ["yes", "no"],
      cost_type: ["fixed", "variable"],
      beneficiary: ["me", "partner", "children", "household", "others"],
      reimbursable: ["yes", "no", "pending"],
    });
    expect(spanish.attribute_domains).toBe(FINANZAS_ATTRIBUTE_DOMAINS);

    const unknown = localizedCatalogue("xx");
    expect(unknown.locale).toBe("en");
    expect(unknown.groups[0]?.label).toBe("Home");
  });

  it("keeps the SQL seed in sync with the generated catalogue", () => {
    const sql = readFileSync(resolve(ROOT, "sql/001-init.sql"), "utf8");
    const groupsBlock = sql.slice(
      sql.indexOf("insert into category_groups"),
      sql.indexOf("insert into categories"),
    );
    const categoriesBlock = sql.slice(
      sql.indexOf("insert into categories"),
      sql.indexOf("alter table accounts enable row level security"),
    );
    for (const group of FINANZAS_GROUPS) {
      expect(sql.split(`('${group.key}'`).length - 1, group.key).toBeGreaterThanOrEqual(1);
      expect(groupsBlock).toContain(`('${group.key}', '${group.label}', ${group.sort_order})`);
    }
    for (const category of FINANZAS_CATEGORIES) {
      expect(categoriesBlock).toContain(
        `('${category.key}', '${category.group_key}', '${category.label}', '${category.direction}', ${category.sort_order})`,
      );
    }
    const groupTuples = groupsBlock.match(/^\s+\(/gm) ?? [];
    const categoryTuples = categoriesBlock.match(/^\s+\(/gm) ?? [];
    expect(groupTuples).toHaveLength(14);
    expect(categoryTuples).toHaveLength(60);
  });
});
