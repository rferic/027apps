import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_GROUPS,
  DOCUMENT_LOCALES,
  DOCUMENT_STATES,
  DOCUMENT_EXPIRY_LABELS,
} from "./catalogue.generated";
import { localizedCatalogue, requireCategory } from "./catalogue";

/**
 * The closed categories catalogue is content from the spec (§4.8, §13.1):
 * 5 groups, 17 categories, 3 states and the expiry copy in nine locales. The
 * generated files are compared against the spec tables so a typo or a missing
 * category fails here, and the SQL seed must carry every key exactly once.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC = resolve(ROOT, "../../docs/tasks/sprint-28-documentos/spec.md");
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
    // The categories table carries the group column between the key and the labels.
    const offset = cells.length === LOCALES.length + 2 ? 2 : 1;
    const clean = (cell: string) => {
      const wrapped = /^`(.*)`$/.exec(cell);
      return wrapped ? wrapped[1]! : cell;
    };
    rows.push({
      key: match[1]!,
      labels: Object.fromEntries(
        LOCALES.map((locale, index) => [locale, clean(cells[index + offset]!)]),
      ),
    });
  }
  return rows;
}

describe("documents category catalogue", () => {
  it("seeds exactly 5 groups and 17 categories with unique keys", () => {
    expect(DOCUMENT_GROUPS).toHaveLength(5);
    expect(DOCUMENT_CATEGORIES).toHaveLength(17);
    expect(new Set(DOCUMENT_GROUPS.map((row) => row.key)).size).toBe(5);
    expect(new Set(DOCUMENT_CATEGORIES.map((row) => row.key)).size).toBe(17);
    expect(DOCUMENT_STATES).toHaveLength(3);
    expect(DOCUMENT_EXPIRY_LABELS).toHaveLength(7);
  });

  it("matches the spec tables key by key and label by label in the nine locales", () => {
    const groups = specTable("**Grupos (5).**");
    const categories = specTable("**Categorías (17).**");
    const states = specTable("| `state` | en | es |");
    const expiry = specTable("| Caducidad (en) |");
    expect(groups).toHaveLength(5);
    expect(categories).toHaveLength(17);
    expect(states).toHaveLength(3);
    expect(expiry).toHaveLength(7);
    expect(DOCUMENT_GROUPS.map((row) => ({ key: row.key, labels: row.labels }))).toEqual(groups);
    expect(DOCUMENT_CATEGORIES.map((row) => ({ key: row.key, labels: row.labels }))).toEqual(
      categories,
    );
    expect(DOCUMENT_STATES.map((row) => ({ key: row.key, labels: row.labels }))).toEqual(states);
    expect(DOCUMENT_EXPIRY_LABELS.map((row) => ({ key: row.key, labels: row.labels }))).toEqual(
      expiry,
    );
  });

  it("keeps every key well formed, every category under a real group and other.other as fallback", () => {
    const groupKeys = new Set(DOCUMENT_GROUPS.map((row) => row.key));
    for (const group of DOCUMENT_GROUPS) {
      expect(group.key).toMatch(/^[a-z_]+$/);
      expect(group.sort_order).toBeGreaterThan(0);
    }
    for (const category of DOCUMENT_CATEGORIES) {
      expect(category.key).toMatch(/^[a-z_]+\.[a-z_]+$/);
      expect(groupKeys.has(category.group_key), category.key).toBe(true);
      expect(category.key.startsWith(`${category.group_key}.`), category.key).toBe(true);
      expect(category.sort_order).toBeGreaterThan(0);
      expect(category.is_fallback).toBe(category.key === "other.other");
    }
    expect(DOCUMENT_CATEGORIES.filter((row) => row.is_fallback)).toHaveLength(1);
    expect(DOCUMENT_CATEGORIES.find((row) => row.key === "other.other")).toMatchObject({
      group_key: "other",
      label: "Other",
      is_fallback: true,
    });
  });

  it("has every group, category, state and expiry label translated in all nine locale files", () => {
    expect([...DOCUMENT_LOCALES].sort()).toEqual([...LOCALES].sort());
    for (const locale of LOCALES) {
      const path = resolve(ROOT, "locales", `${locale}.json`);
      expect(existsSync(path), locale).toBe(true);
      const copy = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
      for (const group of DOCUMENT_GROUPS) {
        expect(copy[group.label], `${locale} ${group.key}`).toBe(group.labels[locale]);
      }
      for (const category of DOCUMENT_CATEGORIES) {
        expect(copy[category.label], `${locale} ${category.key}`).toBe(category.labels[locale]);
      }
      for (const state of DOCUMENT_STATES) {
        expect(copy[state.label], `${locale} ${state.key}`).toBe(state.labels[locale]);
      }
      for (const label of DOCUMENT_EXPIRY_LABELS) {
        expect(copy[label.label], `${locale} ${label.key}`).toBe(label.labels[locale]);
      }
      expect(typeof copy.Documents, locale).toBe("string");
      expect(typeof copy["Default visibility"], locale).toBe("string");
    }
  });

  it("serves the catalogue localized in the request locale and falls back to English", () => {
    const spanish = localizedCatalogue("es-ES");
    expect(spanish.locale).toBe("es");
    expect(spanish.groups).toHaveLength(5);
    expect(spanish.categories).toHaveLength(17);
    expect(spanish.groups[0]).toEqual({ key: "personal", label: "Personal", sort_order: 1 });
    expect(spanish.groups.find((group) => group.key === "vehicle")).toEqual({
      key: "vehicle",
      label: "Vehículo",
      sort_order: 2,
    });
    expect(spanish.categories.find((category) => category.key === "personal.dni")).toEqual({
      key: "personal.dni",
      group_key: "personal",
      label: "DNI",
      sort_order: 1,
      is_fallback: false,
    });
    expect(spanish.categories.find((category) => category.key === "other.other")?.label).toBe(
      "Otros",
    );
    const unknown = localizedCatalogue("xx");
    expect(unknown.locale).toBe("en");
    expect(unknown.groups[0]?.label).toBe("Personal");
    expect(unknown.categories.find((category) => category.key === "vehicle.inspection")?.label).toBe(
      "Vehicle inspection",
    );
  });

  it("rejects a category that is not in the closed catalogue", () => {
    expect(() => requireCategory("personal.unknown")).toThrow(/category_not_found/);
    expect(() => requireCategory("")).toThrow(/category_not_found/);
    expect(requireCategory("other.other").key).toBe("other.other");
    expect(requireCategory("vehicle.insurance").label).toBe("Vehicle insurance");
  });
});

describe("documents SQL seed", () => {
  it("keeps the 1.0.0 seed in sync with the generated catalogue", () => {
    const sql = readFileSync(resolve(ROOT, "sql/001-init.sql"), "utf8");
    const start = sql.indexOf("insert into document_categories");
    const end = sql.indexOf("alter table document_categories enable row level security");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const block = sql.slice(start, end);
    for (const category of DOCUMENT_CATEGORIES) {
      expect(block).toContain(
        `('${category.key}', '${category.group_key}', '${category.label}', ${category.sort_order}, ${category.is_fallback})`,
      );
    }
    expect(block.match(/^\s+\(/gm) ?? []).toHaveLength(17);
  });
});
