#!/usr/bin/env node
/**
 * Generates the closed Finances catalogue from the sprint 26 spec table:
 * - packages/finances/src/catalogue.generated.ts (keys, labels, directions,
 *   colour slots and icon keys)
 * - packages/finances/src/icons.generated.ts (curated single-tone icon paths)
 * - packages/finances/locales/<locale>.json (the nine locale maps, preserving
 *   the module's other UI strings)
 * - the SQL seed block in packages/finances/sql/001-init.sql
 * - packages/finances/sql/008-category-icons.sql (the 1.7.0 upgrade, frozen)
 * - packages/finances/sql/009-category-palette.sql and its down (the 1.8.0
 *   upgrade to 14 distinct group colours)
 *
 * The spec table is the source for keys, labels, colours and icon keys; the
 * icon palette in scripts/icon-palette.mjs is the source for the artwork. This
 * script never invents a key, a label or a colour.
 * Run it with `pnpm --filter @027apps/finances generate:catalogue`.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ICON_PALETTE } from "./icon-palette.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SPEC = resolve(ROOT, "docs/tasks/sprint-26-finanzas/spec.md");
const PACKAGE = resolve(ROOT, "packages/finances");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const COLOR_SLOTS = [
  "teal",
  "cyan",
  "amber",
  "orange",
  "rose",
  "emerald",
  "violet",
  "fuchsia",
  "blue",
  "sky",
  "slate",
  "red",
  "indigo",
  "lime",
];
// Historical palette of envelopes and of the 1.7.0 migration; frozen so an
// applied 1.7.0 migration keeps its digest and envelopes keep their check.
const LEGACY_COLOR_SLOTS = ["teal", "indigo", "violet", "amber", "rose", "emerald", "sky", "slate"];
const LEGACY_GROUP_COLORS = {
  home: "teal",
  utilities: "sky",
  food: "amber",
  vehicle: "slate",
  health: "rose",
  family: "emerald",
  leisure: "violet",
  shopping: "indigo",
  finance: "teal",
  banca: "emerald",
  internal: "slate",
  income: "emerald",
  otros: "slate",
  trabajo: "violet",
};
const EXPECTED_GROUPS = 14;
const EXPECTED_CATEGORIES = 60;

/** Reads one markdown table whose first column is a backticked key. */
function parseTable(markdown, heading, extras) {
  const start = markdown.indexOf(heading);
  if (start === -1) throw new Error(`heading not found: ${heading}`);
  const lines = markdown.slice(start).split("\n");
  const rows = [];
  let seenHeader = false;
  const expectedCells = LOCALES.length + 1 + extras.length;
  for (const line of lines.slice(1)) {
    if (!line.startsWith("|")) {
      if (rows.length > 0) break;
      continue;
    }
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.every((cell) => /^-+$/.test(cell))) {
      seenHeader = true;
      continue;
    }
    if (!seenHeader) continue;
    const keyMatch = /^`([^`]+)`$/.exec(cells[0] ?? "");
    if (!keyMatch) continue;
    if (cells.length !== expectedCells) {
      throw new Error(
        `row ${keyMatch[1]} has ${cells.length} cells, expected ${expectedCells} (key + ${LOCALES.length} labels + ${extras.join(", ")})`,
      );
    }
    const row = {
      key: keyMatch[1],
      labels: Object.fromEntries(LOCALES.map((locale, index) => [locale, cells[index + 1]])),
    };
    for (const [index, extra] of extras.entries()) {
      row[extra] = cells[LOCALES.length + 1 + index];
    }
    rows.push(row);
  }
  return rows;
}

function directionFor(key) {
  const group = key.slice(0, key.indexOf("."));
  if (group === "income") return "income";
  if (group === "internal") return "internal";
  return "expense";
}

function plainIconKey(value) {
  return value.replace(/^`|`$/g, "");
}

const markdown = readFileSync(SPEC, "utf8");
const groupRows = parseTable(markdown, "**Grupos (14).**", ["color_slot", "icon"]);
const categoryRows = parseTable(markdown, "**Hojas (60).**", ["icon"]);

if (groupRows.length !== EXPECTED_GROUPS) {
  throw new Error(`expected ${EXPECTED_GROUPS} groups, parsed ${groupRows.length}`);
}
if (categoryRows.length !== EXPECTED_CATEGORIES) {
  throw new Error(`expected ${EXPECTED_CATEGORIES} categories, parsed ${categoryRows.length}`);
}

const groupKeys = new Set(groupRows.map((row) => row.key));
const categoryKeys = new Set(categoryRows.map((row) => row.key));
const seenEnglish = new Map();
for (const row of [...groupRows, ...categoryRows]) {
  if (seenEnglish.has(row.labels.en) && seenEnglish.get(row.labels.en) !== JSON.stringify(row.labels)) {
    throw new Error(`duplicate English label with different translations: ${row.labels.en}`);
  }
  seenEnglish.set(row.labels.en, JSON.stringify(row.labels));
}

const usedIcons = new Set();
const checkIcon = (icon, owner) => {
  if (!/^[a-z][a-z0-9-]*$/.test(icon)) throw new Error(`invalid icon key for ${owner}: ${icon}`);
  if (!(icon in ICON_PALETTE)) throw new Error(`unknown icon key for ${owner}: ${icon}`);
  usedIcons.add(icon);
};

const groups = groupRows.map((row, index) => {
  if (!/^[a-z_]+$/.test(row.key)) throw new Error(`invalid group key: ${row.key}`);
  const colorSlot = row.color_slot.replace(/^`|`$/g, "");
  if (!COLOR_SLOTS.includes(colorSlot)) {
    throw new Error(`group ${row.key} has invalid color_slot ${colorSlot}`);
  }
  const icon = plainIconKey(row.icon);
  checkIcon(icon, row.key);
  return {
    key: row.key,
    label: row.labels.en,
    sort_order: index + 1,
    color_slot: colorSlot,
    icon,
    labels: row.labels,
  };
});
const categories = categoryRows.map((row, index) => {
  if (!/^[a-z_]+\.[a-z_]+$/.test(row.key)) throw new Error(`invalid category key: ${row.key}`);
  const groupKey = row.key.slice(0, row.key.indexOf("."));
  if (!groupKeys.has(groupKey)) throw new Error(`category ${row.key} has unknown group ${groupKey}`);
  const icon = plainIconKey(row.icon);
  checkIcon(icon, row.key);
  return {
    key: row.key,
    group_key: groupKey,
    direction: directionFor(row.key),
    sort_order: index + 1,
    label: row.labels.en,
    icon,
    labels: row.labels,
  };
});
if (new Set(groups.map((row) => row.key)).size !== groups.length) {
  throw new Error("duplicate group key in spec");
}
if (new Set(groups.map((row) => row.color_slot)).size !== groups.length) {
  throw new Error("duplicate group colour in spec");
}
if (new Set(categories.map((row) => row.key)).size !== categories.length) {
  throw new Error("duplicate category key in spec");
}
const unusedIcons = Object.keys(ICON_PALETTE).filter((icon) => !usedIcons.has(icon));
if (unusedIcons.length > 0) {
  throw new Error(`icon palette has unused icons: ${unusedIcons.join(", ")}`);
}

const ts = `// Generated from docs/tasks/sprint-26-finanzas/spec.md §5.1 and
// packages/finances/scripts/icon-palette.mjs by
// packages/finances/scripts/generate-catalogue.mjs. Do not edit by hand.
export const FINANCES_LOCALES = ${JSON.stringify(LOCALES)} as const;
export type FinancesLocale = (typeof FINANCES_LOCALES)[number];
export type FinancesLabels = Record<FinancesLocale, string>;
export const FINANCES_COLOR_SLOTS = ${JSON.stringify(COLOR_SLOTS)} as const;
export type FinancesColorSlot = (typeof FINANCES_COLOR_SLOTS)[number];
export interface FinancesGroup {
  readonly key: string;
  readonly label: string;
  readonly sort_order: number;
  readonly color_slot: FinancesColorSlot;
  readonly icon: string;
  readonly labels: FinancesLabels;
}
export interface FinancesCategory {
  readonly key: string;
  readonly group_key: string;
  readonly direction: "expense" | "income" | "internal";
  readonly sort_order: number;
  readonly label: string;
  readonly icon: string;
  readonly labels: FinancesLabels;
}
export const FINANCES_GROUPS: readonly FinancesGroup[] = ${JSON.stringify(groups, null, 2)};
export const FINANCES_CATEGORIES: readonly FinancesCategory[] = ${JSON.stringify(categories, null, 2)};
`;
writeFileSync(resolve(PACKAGE, "src/catalogue.generated.ts"), ts);

const iconKeys = Object.keys(ICON_PALETTE).sort();
const iconsTs = `// Generated from packages/finances/scripts/icon-palette.mjs by
// packages/finances/scripts/generate-catalogue.mjs. Do not edit by hand.
// Single-tone 24x24 stroke icons; renderers apply currentColor.
export const FINANCES_ICON_KEYS = ${JSON.stringify(iconKeys)} as const;
export type FinancesIconKey = (typeof FINANCES_ICON_KEYS)[number];
export const FINANCES_ICON_PATHS: Readonly<Record<string, readonly string[]>> = ${JSON.stringify(ICON_PALETTE, null, 2)};
`;
writeFileSync(resolve(PACKAGE, "src/icons.generated.ts"), iconsTs);

for (const locale of LOCALES) {
  const localePath = resolve(PACKAGE, "locales", `${locale}.json`);
  const existing = existsSync(localePath)
    ? JSON.parse(readFileSync(localePath, "utf8"))
    : {};
  // Preserve the module's existing copy and its order; update/add catalogue
  // keys in place so regenerating never drops or reshuffles UI strings.
  const map = { ...existing };
  const entries = [...groups, ...categories].map((row) => [row.labels.en, row.labels[locale]]);
  for (const [textEn, translated] of entries) map[textEn] = translated;
  map.Finances = {
    en: "Finances",
    es: "Finanzas",
    ca: "Finances",
    it: "Finanze",
    fr: "Finances",
    de: "Finanzen",
    pt: "Finanças",
    gl: "Finanzas",
    eu: "Finantzak",
  }[locale];
  writeFileSync(localePath, `${JSON.stringify(map, null, 2)}\n`);
}

const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
const seed = [
  "-- Generated from docs/tasks/sprint-26-finanzas/spec.md §5.1 by",
  "-- packages/finances/scripts/generate-catalogue.mjs; edit the spec, regenerate.",
  "insert into category_groups (key, label, sort_order, color_slot, icon) values",
  groups
    .map(
      (row) =>
        `  (${quote(row.key)}, ${quote(row.label)}, ${row.sort_order}, ${quote(row.color_slot)}, ${quote(row.icon)})`,
    )
    .join(",\n") + ";",
  "",
  "insert into categories (key, group_key, label, direction, sort_order, icon) values",
  categories
    .map(
      (row) =>
        `  (${quote(row.key)}, ${quote(row.group_key)}, ${quote(row.label)}, ${quote(row.direction)}, ${row.sort_order}, ${quote(row.icon)})`,
    )
    .join(",\n") + ";",
].join("\n");

const sqlPath = resolve(PACKAGE, "sql/001-init.sql");
const current = readFileSync(sqlPath, "utf8");
const BEGIN = "-- BEGIN GENERATED CATALOGUE SEED";
const END = "-- END GENERATED CATALOGUE SEED";
const start = current.indexOf(BEGIN);
const end = current.indexOf(END);
if (start === -1 || end === -1) throw new Error("missing catalogue seed markers in sql/001-init.sql");
const updated = current.slice(0, start + BEGIN.length) + "\n" + seed + "\n" + current.slice(end);
writeFileSync(sqlPath, updated);

const legacyUpgrade = `-- Finances 1.7.0 (staging review 2026-12-15): icon and colour slot for the
-- closed catalogue. Generated by packages/finances/scripts/generate-catalogue.mjs
-- from docs/tasks/sprint-26-finanzas/spec.md §5.1 and scripts/icon-palette.mjs;
-- edit those sources and regenerate.
--
-- Fresh installs already create these columns in 1.0.0 (pre-release migrations
-- 1.0.0-1.6.0 were edited in place); this migration upgrades an existing 1.6.0
-- installation in staging without touching any other data.
alter table category_groups
  add column if not exists color_slot text not null default 'slate'
    check (color_slot in (${LEGACY_COLOR_SLOTS.map(quote).join(", ")}));
alter table category_groups
  add column if not exists icon text not null default 'shapes';
alter table categories
  add column if not exists icon text not null default 'shapes';

update category_groups as g
   set color_slot = v.color_slot, icon = v.icon
  from (values
${groups.map((row) => `    (${quote(row.key)}, ${quote(LEGACY_GROUP_COLORS[row.key])}, ${quote(row.icon)})`).join(",\n")}
  ) as v(key, color_slot, icon)
 where g.key = v.key;

update categories as c
   set icon = v.icon
  from (values
${categories.map((row) => `    (${quote(row.key)}, ${quote(row.icon)})`).join(",\n")}
  ) as v(key, icon)
 where c.key = v.key;
`;
writeFileSync(resolve(PACKAGE, "sql/008-category-icons.sql"), legacyUpgrade);

const paletteUpgrade = `-- Finances 1.8.0 (owner review of #427, 2026-12-15): widen the category group
-- colour palette to 14 distinct slots and give every group its own colour.
-- Generated by packages/finances/scripts/generate-catalogue.mjs from
-- docs/tasks/sprint-26-finanzas/spec.md §5.1; edit those sources and
-- regenerate.
--
-- Fresh installs already create the 14-slot check and the unique mapping in
-- 1.0.0 (pre-release migrations 1.0.0-1.7.0 were edited in place); this
-- migration upgrades an existing 1.7.0 installation without touching any other
-- data. Envelopes keep their own eight-slot palette.
alter table category_groups
  drop constraint if exists category_groups_color_slot_check;
alter table category_groups
  add constraint category_groups_color_slot_check
    check (color_slot in (${COLOR_SLOTS.map(quote).join(", ")}));

update category_groups as g
   set color_slot = v.color_slot
  from (values
${groups.map((row) => `    (${quote(row.key)}, ${quote(row.color_slot)})`).join(",\n")}
  ) as v(key, color_slot)
 where g.key = v.key;
`;
writeFileSync(resolve(PACKAGE, "sql/009-category-palette.sql"), paletteUpgrade);

const paletteDowngrade = `-- Reverse 009-category-palette.sql (Finances 1.8.0): restore the eight shared
-- envelope tokens and the 1.7.0 group colours without touching any other data.
update category_groups as g
   set color_slot = v.color_slot
  from (values
${groups.map((row) => `    (${quote(row.key)}, ${quote(LEGACY_GROUP_COLORS[row.key])})`).join(",\n")}
  ) as v(key, color_slot)
 where g.key = v.key;

alter table category_groups
  drop constraint if exists category_groups_color_slot_check;
alter table category_groups
  add constraint category_groups_color_slot_check
    check (color_slot in (${LEGACY_COLOR_SLOTS.map(quote).join(", ")}));
`;
writeFileSync(resolve(PACKAGE, "sql/009-category-palette.down.sql"), paletteDowngrade);

// Keep the manifest digests in step with the generated SQL files.
const manifestPath = resolve(PACKAGE, "manifest.json");
const manifestText = readFileSync(manifestPath, "utf8");
const manifest = JSON.parse(manifestText);
const digestOf = (relative) =>
  `sha256:${createHash("sha256")
    .update(readFileSync(resolve(PACKAGE, relative.replace(/^\.\//, ""))))
    .digest("hex")}`;
for (const migration of manifest.migrations) {
  migration.digest = digestOf(migration.up);
  migration.down_digest = digestOf(migration.down);
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

process.stdout.write(
  `finances catalogue: ${groups.length} groups and ${categories.length} categories generated with ${iconKeys.length} icons\n`,
);
