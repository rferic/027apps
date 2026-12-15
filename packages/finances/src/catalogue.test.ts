import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  FINANCES_CATEGORIES,
  FINANCES_COLOR_SLOTS,
  FINANCES_GROUPS,
  FINANCES_LOCALES,
} from "./catalogue.generated";
import {
  FINANCES_ATTRIBUTE_DOMAINS,
  localizedCatalogue,
} from "./catalogue";
import { FINANCES_ICON_KEYS, FINANCES_ICON_PATHS, financesIconPaths, isFinancesIconKey } from "./icons";

/**
 * The closed catalogue is content from the spec (§5.1): 14 groups and 60 leaves
 * with their keys, directions and nine-locale labels. The generated files are
 * compared against the spec table itself so a typo or a missing leaf fails here,
 * and the SQL seed must carry every key exactly once.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC = resolve(ROOT, "../../docs/tasks/sprint-26-finanzas/spec.md");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"] as const;

function specTable(
  heading: string,
  extras: readonly string[],
): { key: string; labels: Record<string, string>; [extra: string]: unknown }[] {
  const markdown = readFileSync(SPEC, "utf8");
  const start = markdown.indexOf(heading);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const lines = markdown.slice(start).split("\n").slice(1);
  const rows: { key: string; labels: Record<string, string>; [extra: string]: unknown }[] = [];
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
    const row: { key: string; labels: Record<string, string>; [extra: string]: unknown } = {
      key: match[1]!,
      labels: Object.fromEntries(LOCALES.map((locale, index) => [locale, cells[index + 1]!])),
    };
    for (const [index, extra] of extras.entries()) {
      row[extra] = (cells[LOCALES.length + 1 + index] ?? "").replace(/^`|`$/g, "");
    }
    rows.push(row);
  }
  return rows;
}

describe("finances category catalogue", () => {
  it("seeds exactly 14 groups and 60 leaves with unique keys", () => {
    expect(FINANCES_GROUPS).toHaveLength(14);
    expect(FINANCES_CATEGORIES).toHaveLength(60);
    expect(new Set(FINANCES_GROUPS.map((row) => row.key)).size).toBe(14);
    expect(new Set(FINANCES_CATEGORIES.map((row) => row.key)).size).toBe(60);
  });

  it("matches the spec table key by key, label by label and icon/colour by icon/colour", () => {
    const groups = specTable("**Grupos (14).**", ["color_slot", "icon"]);
    const categories = specTable("**Hojas (60).**", ["icon"]);
    expect(groups).toHaveLength(14);
    expect(categories).toHaveLength(60);
    expect(
      FINANCES_GROUPS.map((row) => ({
        key: row.key,
        labels: row.labels,
        color_slot: row.color_slot,
        icon: row.icon,
      })),
    ).toEqual(groups);
    expect(
      FINANCES_CATEGORIES.map((row) => ({
        key: row.key,
        labels: row.labels,
        icon: row.icon,
      })),
    ).toEqual(categories);
  });

  it("gives every group a valid colour slot and every group and leaf a real palette icon", () => {
    expect(FINANCES_COLOR_SLOTS).toEqual([
      "teal",
      "indigo",
      "violet",
      "amber",
      "rose",
      "emerald",
      "sky",
      "slate",
    ]);
    const used = new Set<string>();
    for (const group of FINANCES_GROUPS) {
      expect(FINANCES_COLOR_SLOTS, group.key).toContain(group.color_slot);
      expect(isFinancesIconKey(group.icon), `${group.key} ${group.icon}`).toBe(true);
      expect(financesIconPaths(group.icon).length, group.key).toBeGreaterThan(0);
      used.add(group.icon);
    }
    for (const category of FINANCES_CATEGORIES) {
      expect(isFinancesIconKey(category.icon), `${category.key} ${category.icon}`).toBe(true);
      expect(financesIconPaths(category.icon).length, category.key).toBeGreaterThan(0);
      used.add(category.icon);
    }
    // The palette is curated for the catalogue: every icon shape is used and
    // every path is a non-empty SVG path string on the shared 24px grid.
    expect([...used].sort()).toEqual([...FINANCES_ICON_KEYS].sort());
    for (const icon of FINANCES_ICON_KEYS) {
      for (const path of FINANCES_ICON_PATHS[icon]!) {
        expect(path, icon).toMatch(/^[Mm]/);
        expect(path, icon).not.toMatch(/[<>]/);
      }
    }
    expect(financesIconPaths("does-not-exist")).toEqual(FINANCES_ICON_PATHS.shapes);
  });

  it("keeps every key well formed, every leaf under a real group and every direction closed", () => {
    const groupKeys = new Set(FINANCES_GROUPS.map((row) => row.key));
    for (const group of FINANCES_GROUPS) {
      expect(group.key).toMatch(/^[a-z_]+$/);
      expect(group.key).not.toContain(".");
      expect(group.sort_order).toBeGreaterThan(0);
    }
    for (const category of FINANCES_CATEGORIES) {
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
    expect([...FINANCES_LOCALES].sort()).toEqual([...LOCALES].sort());
    for (const locale of LOCALES) {
      const path = resolve(ROOT, "locales", `${locale}.json`);
      expect(existsSync(path), locale).toBe(true);
      const copy = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
      for (const group of FINANCES_GROUPS) {
        expect(copy[group.label], `${locale} ${group.key}`).toBe(group.labels[locale]);
      }
      for (const category of FINANCES_CATEGORIES) {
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
    expect(spanish.groups[0]).toEqual({
      key: "home",
      label: "Hogar",
      sort_order: 1,
      color_slot: "teal",
      icon: "house",
    });
    expect(spanish.leaves.find((leaf) => leaf.key === "food.groceries")).toEqual({
      key: "food.groceries",
      group_key: "food",
      direction: "expense",
      label: "Supermercado",
      sort_order: 12,
      icon: "shopping-cart",
    });
    expect(spanish.groups.find((group) => group.key === "banca")).toEqual({
      key: "banca",
      label: "Ahorro e inversión",
      sort_order: 10,
      color_slot: "emerald",
      icon: "piggy-bank",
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
    expect(spanish.attribute_domains).toBe(FINANCES_ATTRIBUTE_DOMAINS);

    const unknown = localizedCatalogue("xx");
    expect(unknown.locale).toBe("en");
    expect(unknown.groups[0]?.label).toBe("Home");
  });

  it("mirrors every icon key in the Android icon map", () => {
    const android = readFileSync(
      resolve(
        ROOT,
        "../../apps/android/app/src/main/java/com/rferic/zero27apps/ui/screens/FinancesIcons.kt",
      ),
      "utf8",
    );
    for (const icon of FINANCES_ICON_KEYS) {
      expect(android, icon).toContain(`"${icon}" to listOf(`);
      for (const path of FINANCES_ICON_PATHS[icon]!) {
        expect(android, `${icon}: ${path}`).toContain(path.replace(/\\/g, "\\\\").replace(/"/g, '\\"'));
      }
    }
  });

  it("keeps the 1.7.0 upgrade SQL in sync with the curated icon/colour mapping", () => {
    const upgrade = readFileSync(resolve(ROOT, "sql/008-category-icons.sql"), "utf8");
    for (const group of FINANCES_GROUPS) {
      expect(upgrade).toContain(`('${group.key}', '${group.color_slot}', '${group.icon}')`);
    }
    for (const category of FINANCES_CATEGORIES) {
      expect(upgrade).toContain(`('${category.key}', '${category.icon}')`);
    }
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
    for (const group of FINANCES_GROUPS) {
      expect(sql.split(`('${group.key}'`).length - 1, group.key).toBeGreaterThanOrEqual(1);
      expect(groupsBlock).toContain(
        `('${group.key}', '${group.label}', ${group.sort_order}, '${group.color_slot}', '${group.icon}')`,
      );
    }
    for (const category of FINANCES_CATEGORIES) {
      expect(categoriesBlock).toContain(
        `('${category.key}', '${category.group_key}', '${category.label}', '${category.direction}', ${category.sort_order}, '${category.icon}')`,
      );
    }
    const groupTuples = groupsBlock.match(/^\s+\(/gm) ?? [];
    const categoryTuples = categoriesBlock.match(/^\s+\(/gm) ?? [];
    expect(groupTuples).toHaveLength(14);
    expect(categoryTuples).toHaveLength(60);
  });
});
