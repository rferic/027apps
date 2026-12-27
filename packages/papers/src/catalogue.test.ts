import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_COLORS,
  DOCUMENT_CATEGORY_ICONS,
  DOCUMENT_GROUPS,
  DOCUMENT_LOCALES,
  DOCUMENT_STATES,
  DOCUMENT_EXPIRY_LABELS,
} from "./catalogue.generated";
import { localizedCatalogue, requireCategory } from "./catalogue";

/** Expected style table: every group and category keeps a meaningful token/icon. */
const EXPECTED_GROUP_STYLES: Record<string, { color: string; icon: string }> = {
  personal: { color: "sky", icon: "user" },
  family: { color: "rose", icon: "user" },
  health: { color: "emerald", icon: "heart-pulse" },
  work: { color: "slate", icon: "clipboard-check" },
  home: { color: "amber", icon: "home" },
  vehicle: { color: "indigo", icon: "car" },
  education: { color: "violet", icon: "scroll" },
  travel: { color: "cyan", icon: "plane" },
  pets: { color: "teal", icon: "heart-pulse" },
  other: { color: "graphite", icon: "folder" },
};

const EXPECTED_CATEGORY_STYLES: Record<string, { color: string; icon: string }> = {
  "personal.dni": { color: "sky", icon: "id-card" },
  "personal.passport": { color: "indigo", icon: "passport" },
  "personal.driving_licence": { color: "teal", icon: "car" },
  "personal.birth_certificate": { color: "violet", icon: "scroll" },
  "personal.marriage_certificate": { color: "rose", icon: "file-badge" },
  "personal.criminal_record": { color: "slate", icon: "shield" },
  "personal.card": { color: "cyan", icon: "id-card" },
  "family.family_book": { color: "rose", icon: "home" },
  "family.custody": { color: "teal", icon: "shield" },
  "family.minor_travel_permit": { color: "sky", icon: "stamp" },
  "family.school_scholarship": { color: "amber", icon: "file-badge" },
  "health.health_card": { color: "emerald", icon: "heart-pulse" },
  "health.vaccination_certificate": { color: "cyan", icon: "syringe" },
  "health.medical_insurance": { color: "rose", icon: "stethoscope" },
  "health.medical_report": { color: "emerald", icon: "clipboard-check" },
  "work.employment_contract": { color: "slate", icon: "file-pen" },
  "work.payslip": { color: "emerald", icon: "file-badge" },
  "work.work_history": { color: "sky", icon: "clipboard-check" },
  "work.employer_certificate": { color: "indigo", icon: "file-badge" },
  "work.severance": { color: "rose", icon: "file-pen" },
  "work.tax_return": { color: "violet", icon: "file" },
  "home.deed": { color: "violet", icon: "scroll" },
  "home.lease": { color: "teal", icon: "key" },
  "home.insurance": { color: "amber", icon: "umbrella" },
  "home.energy_certificate": { color: "emerald", icon: "zap" },
  "home.mortgage": { color: "indigo", icon: "key" },
  "vehicle.registration": { color: "slate", icon: "file-badge" },
  "vehicle.inspection": { color: "amber", icon: "clipboard-check" },
  "vehicle.insurance": { color: "rose", icon: "shield" },
  "vehicle.bill_of_sale": { color: "violet", icon: "file-pen" },
  "education.degree": { color: "violet", icon: "scroll" },
  "education.academic_certificate": { color: "sky", icon: "file-badge" },
  "education.enrollment": { color: "teal", icon: "clipboard-check" },
  "travel.visa": { color: "indigo", icon: "stamp" },
  "travel.travel_insurance": { color: "sky", icon: "plane" },
  "travel.booking": { color: "amber", icon: "clipboard-check" },
  "pets.vet_record": { color: "teal", icon: "heart-pulse" },
  "pets.insurance": { color: "rose", icon: "shield" },
  "other.other": { color: "graphite", icon: "file" },
};

/**
 * The closed categories catalogue is content from the spec (§4.8, §13.1):
 * 10 groups, 39 categories, 3 states and the expiry copy in nine locales. The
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

describe("papers category catalogue", () => {
  it("seeds exactly 10 groups and 39 categories with unique keys", () => {
    expect(DOCUMENT_GROUPS).toHaveLength(10);
    expect(DOCUMENT_CATEGORIES).toHaveLength(39);
    expect(new Set(DOCUMENT_GROUPS.map((row) => row.key)).size).toBe(10);
    expect(new Set(DOCUMENT_CATEGORIES.map((row) => row.key)).size).toBe(39);
    expect(DOCUMENT_STATES).toHaveLength(3);
    expect(DOCUMENT_EXPIRY_LABELS).toHaveLength(7);
  });

  it("matches the spec tables key by key and label by label in the nine locales", () => {
    const groups = specTable("**Grupos (10).**");
    const categories = specTable("**Categorías (39).**");
    const states = specTable("| `state` | en | es |");
    const expiry = specTable("| Vencimiento (en) |");
    expect(groups).toHaveLength(10);
    expect(categories).toHaveLength(39);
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

  it("gives every group and category a valid colour token and icon from the closed sets", () => {
    expect([...DOCUMENT_CATEGORY_COLORS]).toEqual([
      "teal",
      "emerald",
      "indigo",
      "violet",
      "amber",
      "rose",
      "sky",
      "slate",
      "graphite",
      "cyan",
    ]);
    expect([...DOCUMENT_CATEGORY_ICONS]).toEqual([
      "user",
      "id-card",
      "passport",
      "car",
      "heart-pulse",
      "syringe",
      "clipboard-check",
      "shield",
      "file-badge",
      "file-pen",
      "umbrella",
      "home",
      "key",
      "scroll",
      "zap",
      "plane",
      "stamp",
      "stethoscope",
      "file",
      "folder",
    ]);
    const colors = new Set<string>(DOCUMENT_CATEGORY_COLORS);
    const icons = new Set<string>(DOCUMENT_CATEGORY_ICONS);
    for (const group of DOCUMENT_GROUPS) {
      expect(colors.has(group.color), group.key).toBe(true);
      expect(icons.has(group.icon), group.key).toBe(true);
      expect({ color: group.color, icon: group.icon }, group.key).toEqual(
        EXPECTED_GROUP_STYLES[group.key],
      );
    }
    for (const category of DOCUMENT_CATEGORIES) {
      expect(colors.has(category.color), category.key).toBe(true);
      expect(icons.has(category.icon), category.key).toBe(true);
      expect({ color: category.color, icon: category.icon }, category.key).toEqual(
        EXPECTED_CATEGORY_STYLES[category.key],
      );
    }
    expect(Object.keys(EXPECTED_GROUP_STYLES).sort()).toEqual(
      DOCUMENT_GROUPS.map((group) => group.key).sort(),
    );
    expect(Object.keys(EXPECTED_CATEGORY_STYLES).sort()).toEqual(
      DOCUMENT_CATEGORIES.map((category) => category.key).sort(),
    );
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
      expect(typeof copy.Papers, locale).toBe("string");
    }
  });

  it("serves the catalogue localized in the request locale and falls back to English", () => {
    const spanish = localizedCatalogue("es-ES");
    expect(spanish.locale).toBe("es");
    expect(spanish.groups).toHaveLength(10);
    expect(spanish.categories).toHaveLength(39);
    expect(spanish.groups[0]).toEqual({
      key: "personal",
      label: "Personal e identidad",
      sort_order: 1,
      color: "sky",
      icon: "user",
    });
    expect(spanish.groups.find((group) => group.key === "vehicle")).toEqual({
      key: "vehicle",
      label: "Vehículo",
      sort_order: 6,
      color: "indigo",
      icon: "car",
    });
    expect(spanish.groups.find((group) => group.key === "pets")).toEqual({
      key: "pets",
      label: "Mascotas",
      sort_order: 9,
      color: "teal",
      icon: "heart-pulse",
    });
    expect(spanish.categories.find((category) => category.key === "personal.dni")).toEqual({
      key: "personal.dni",
      group_key: "personal",
      label: "DNI",
      sort_order: 1,
      is_fallback: false,
      color: "sky",
      icon: "id-card",
    });
    expect(spanish.categories.find((category) => category.key === "health.health_card")).toEqual({
      key: "health.health_card",
      group_key: "health",
      label: "Tarjeta sanitaria",
      sort_order: 12,
      is_fallback: false,
      color: "emerald",
      icon: "heart-pulse",
    });
    expect(spanish.categories.find((category) => category.key === "other.other")).toEqual({
      key: "other.other",
      group_key: "other",
      label: "Otros",
      sort_order: 39,
      is_fallback: true,
      color: "graphite",
      icon: "file",
    });
    const unknown = localizedCatalogue("xx");
    expect(unknown.locale).toBe("en");
    expect(unknown.groups[0]?.label).toBe("Personal and identity");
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

describe("papers SQL catalogue migrations", () => {
  const OLD_KEYS = [
    "personal.dni",
    "personal.passport",
    "personal.driving_licence",
    "personal.health_card",
    "personal.vaccination_certificate",
    "vehicle.inspection",
    "vehicle.insurance",
    "vehicle.registration",
    "vehicle.bill_of_sale",
    "home.insurance",
    "home.lease",
    "home.deed",
    "home.energy_certificate",
    "health_travel.travel_insurance",
    "health_travel.visa",
    "health_travel.medical_insurance",
    "other.other",
  ] as const;

  const RENAMES: Record<string, string> = {
    "personal.health_card": "health.health_card",
    "personal.vaccination_certificate": "health.vaccination_certificate",
    "health_travel.medical_insurance": "health.medical_insurance",
    "health_travel.visa": "travel.visa",
    "health_travel.travel_insurance": "travel.travel_insurance",
  };

  it("keeps the 1.0.0 seed historical at 17 rows, expands it in 1.5.0 and aligns 39 rows in 1.8.0", () => {
    const init = readFileSync(resolve(ROOT, "sql/001-init.sql"), "utf8");
    const start = init.indexOf("insert into paper_categories");
    const end = init.indexOf("alter table paper_categories enable row level security");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const historical = init.slice(start, end);
    for (const key of OLD_KEYS) expect(historical, key).toContain(`('${key}',`);
    expect(historical.match(/^\s+\(/gm) ?? []).toHaveLength(17);

    const expand = readFileSync(resolve(ROOT, "sql/006-catalogue-expand.sql"), "utf8");
    const current = readFileSync(resolve(ROOT, "sql/010-model-renewals.sql"), "utf8");
    for (const category of DOCUMENT_CATEGORIES) {
      expect(current, category.key).toContain(
        `select '${category.key}', '${category.group_key}', '${category.label}', ${category.sort_order}, ${category.is_fallback}`,
      );
    }
    expect(expand).not.toContain("personal.card");
    expect(current).toContain("select 'personal.card', 'personal', 'Card', 7, false");
    expect(current).toContain("select 'other.other', 'other', 'Other', 39, true");
    for (const [oldKey, newKey] of Object.entries(RENAMES)) {
      expect(expand).toContain(
        `update papers set category_key = '${newKey}' where category_key = '${oldKey}';`,
      );
    }
    expect(expand).toContain(
      "delete from paper_categories\n where key in ('personal.health_card', 'personal.vaccination_certificate', 'health_travel.medical_insurance', 'health_travel.visa', 'health_travel.travel_insurance');",
    );
    expect(expand).toContain("select 'other.other', 'other', 'Other', 38, true");
    expect(expand).toContain("category_key = 'travel.travel_insurance'");
  });

  it("rolls 1.5.0 back to the 17-row catalogue without failing when documents use new categories", () => {
    const down = readFileSync(resolve(ROOT, "sql/006-catalogue-expand.down.sql"), "utf8");
    for (const oldKey of OLD_KEYS) {
      expect(down, oldKey).toContain(`select '${oldKey}',`);
    }
    expect(down.match(/insert into paper_categories \(key, group_key, label, sort_order, is_fallback\)/g) ?? []).toHaveLength(17);
    for (const [oldKey, newKey] of Object.entries(RENAMES)) {
      expect(down).toContain(
        `update papers set category_key = '${oldKey}' where category_key = '${newKey}';`,
      );
    }
    // Categories with no 1.4.0 equivalent fall back to other.other before the
    // delete, so the `on delete restrict` FK never aborts the rollback.
    const fallbackIndex = down.indexOf("set category_key = 'other.other'");
    const deleteIndex = down.indexOf("delete from paper_categories");
    expect(fallbackIndex).toBeGreaterThan(-1);
    expect(deleteIndex).toBeGreaterThan(fallbackIndex);
    expect(down).toContain("where category_key not in (");
    expect(down).toContain("select 'other.other', 'other', 'Other', 17, true");
    expect(down).toContain("'health_travel.travel_insurance'");
  });
});
