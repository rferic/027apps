#!/usr/bin/env node
/**
 * Generates the closed Finances catalogue from the sprint 26 spec table:
 * - packages/finances/src/catalogue.generated.ts (keys, labels, directions,
 *   colour slots and icon keys)
 * - packages/finances/src/icons.generated.ts (curated single-tone icon paths)
 * - packages/finances/locales/<locale>.json (the nine locale maps, preserving
 *   the module's other UI strings)
 * - packages/finances/sql/014-shopping-categories.sql and its down (the
 *   1.13.0 upgrade that adds the shopping leaves on top of the frozen seed)
 * - packages/finances/sql/015-other-transfers.sql and its down (the 1.14.0
 *   upgrade that adds the external-transfers leaf under otros)
 * - packages/finances/manifest.json digests (including 1.13.0 and 1.14.0)
 *
 * The applied migrations 001-init.sql, 008-category-icons.sql and
 * 009-category-palette.sql (with their down files) are frozen: their bytes and
 * digests must never change, so this script only verifies their digests.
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
const EXPECTED_GROUPS = 14;
const EXPECTED_CATEGORIES = 69;
// The 60 leaves seeded by the frozen 1.0.0 migration; anything else in the
// spec is added by the 1.13.0 shopping and 1.14.0 transfers migrations on top of it.
const FROZEN_BASE_CATEGORY_KEYS = [
  "home.rent", "home.mortgage", "home.community", "home.insurance", "home.repairs", "home.goods",
  "utilities.electricity", "utilities.gas", "utilities.water", "utilities.internet", "utilities.mobile",
  "food.groceries", "food.restaurants", "food.cafes",
  "vehicle.fuel", "vehicle.maintenance", "vehicle.insurance", "vehicle.taxes", "vehicle.parking", "vehicle.public",
  "health.pharmacy", "health.doctor", "health.dental", "health.insurance", "health.physiotherapy",
  "family.education", "family.childcare", "family.extracurriculars", "family.pets", "family.care",
  "leisure.subscriptions", "leisure.travel", "leisure.events", "leisure.sport",
  "shopping.clothing", "shopping.electronics", "shopping.personal_care",
  "finance.fees", "finance.interest", "finance.taxes",
  "banca.savings", "banca.pots", "banca.investment", "banca.pensions",
  "internal.transfer", "internal.cash", "internal.adjustment",
  "income.salary", "income.pension", "income.benefits", "income.refund",
  "otros.donaciones", "otros.varios",
  "trabajo.travel", "trabajo.trips", "trabajo.meals", "trabajo.equipment", "trabajo.training",
  "trabajo.software", "trabajo.other",
];
// Applied migrations are immutable: their bytes must keep these sha256 digests.
const FROZEN_MIGRATION_DIGESTS = {
  "sql/001-init.sql": "sha256:ad811abc2f9f9e87bc69147798df0f7311930b8a86a2c169e51344ceb1e7fb7c",
  "sql/001-init.down.sql": "sha256:6e5f5bb5039c43d86b585f38b6025af86f69722cf3c1b084424ae72e5bb563e9",
  "sql/008-category-icons.sql": "sha256:71971b74a4f225a50a66fdcc85721288475212ef776c731bdade024dd99539ab",
  "sql/008-category-icons.down.sql": "sha256:51e6a0e8af50c70a19c7aeea6aac5c4f395c7d9a0527750dcdf437ec584a924d",
  "sql/009-category-palette.sql": "sha256:b414d047acc41f892ba3f8939dac5dc966f81cfc122e0812f5128cca75ff015c",
  "sql/009-category-palette.down.sql": "sha256:0ea5ad2e83204fda2333d47caeb3dbec84928608c84e0a347d8b093d044a6496",
};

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
const categoryRows = parseTable(markdown, "**Hojas (69).**", ["icon"]);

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
const baseKeySet = new Set(FROZEN_BASE_CATEGORY_KEYS);
if (baseKeySet.size !== 60) throw new Error("frozen base catalogue must list 60 keys");
for (const key of baseKeySet) {
  if (!categoryKeys.has(key)) throw new Error(`frozen base category missing from spec: ${key}`);
}
const newCategories = categories.filter((row) => !baseKeySet.has(row.key));
const shoppingCategories = newCategories.filter((row) => row.group_key === "shopping");
const transferCategories = newCategories.filter((row) => row.key === "otros.transferencias");
if (shoppingCategories.length !== 8) {
  throw new Error(`expected 8 shopping categories in 1.13.0, parsed ${shoppingCategories.length}`);
}
if (transferCategories.length !== 1 || newCategories.length !== 9) {
  throw new Error(`expected otros.transferencias as the single 1.14.0 category, parsed ${newCategories.length - shoppingCategories.length}`);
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

// Applied migrations 001, 008 and 009 are frozen: fail loudly if their bytes
// changed instead of silently rewriting them below.
const digestOf = (relative) =>
  `sha256:${createHash("sha256")
    .update(readFileSync(resolve(PACKAGE, relative)))
    .digest("hex")}`;
for (const [relative, expected] of Object.entries(FROZEN_MIGRATION_DIGESTS)) {
  const actual = digestOf(relative);
  if (actual !== expected) {
    throw new Error(`frozen migration changed: ${relative} (${actual}, expected ${expected})`);
  }
}

const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
const shoppingUpgrade = `-- Finances 1.13.0 (owner feedback item 176): add eight shopping leaves
-- to the closed catalogue (home, sports, toys, books, gifts, jewelry, pets and
-- general) after shopping.personal_care inside the shopping group. Generated
-- by packages/finances/scripts/generate-catalogue.mjs from
-- docs/tasks/sprint-26-finanzas/spec.md §5.1; edit the spec and regenerate.
--
-- Purely additive: existing categories, labels, icons and sort_order values
-- stay untouched, the eight rows reuse palette icons and sort_order places
-- them after shopping.personal_care within the shopping group.
insert into categories (key, group_key, label, direction, sort_order, icon)
select v.key, v.group_key, v.label, v.direction, v.sort_order, v.icon
  from (values
${shoppingCategories.map((row) => `    (${quote(row.key)}, ${quote(row.group_key)}, ${quote(row.label)}, ${quote(row.direction)}, ${row.sort_order}, ${quote(row.icon)})`).join(",\n")}
  ) as v(key, group_key, label, direction, sort_order, icon)
 where not exists (select 1 from categories c where c.key = v.key);
`;
writeFileSync(resolve(PACKAGE, "sql/014-shopping-categories.sql"), shoppingUpgrade);

const shoppingDowngrade = `-- Reverse 014-shopping-categories.sql (Finances 1.13.0): remove the eight
-- shopping leaves added in 1.13.0 only when no rule or movement uses them, so
-- a downgrade never breaks existing data. Existing categories are untouched.
delete from categories c
 where c.key in (
${shoppingCategories.map((row) => `    ${quote(row.key)}`).join(",\n")}
   )
   and not exists (select 1 from rules r where r.category_key = c.key)
   and not exists (select 1 from movements m where m.category_key = c.key);
`;
writeFileSync(resolve(PACKAGE, "sql/014-shopping-categories.down.sql"), shoppingDowngrade);

const transferUpgrade = `-- Finances 1.14.0 (owner feedback): add the external-transfers leaf
-- under the otros group so transfers to third parties have their own expense
-- category, separate from internal.transfer (moving money between own accounts).
-- Generated by packages/finances/scripts/generate-catalogue.mjs from
-- docs/tasks/sprint-26-finanzas/spec.md §5.1; edit the spec and regenerate.
insert into categories (key, group_key, label, direction, sort_order, icon)
select v.key, v.group_key, v.label, v.direction, v.sort_order, v.icon
  from (values
${transferCategories.map((row) => `    (${quote(row.key)}, ${quote(row.group_key)}, ${quote(row.label)}, ${quote(row.direction)}, ${row.sort_order}, ${quote(row.icon)})`).join(",\n")}
  ) as v(key, group_key, label, direction, sort_order, icon)
 where not exists (select 1 from categories c where c.key = v.key);
`;
writeFileSync(resolve(PACKAGE, "sql/015-other-transfers.sql"), transferUpgrade);

const transferDowngrade = `-- Reverse 015-other-transfers.sql (Finances 1.14.0): remove the external
-- transfers leaf only when no rule or movement uses it, so a downgrade never
-- breaks existing data.
delete from categories c
 where c.key in (
${transferCategories.map((row) => `    ${quote(row.key)}`).join(",\n")}
   )
   and not exists (select 1 from rules r where r.category_key = c.key)
   and not exists (select 1 from movements m where m.category_key = c.key);
`;
writeFileSync(resolve(PACKAGE, "sql/015-other-transfers.down.sql"), transferDowngrade);

// Keep the manifest in step with the generated SQL files.
const manifestPath = resolve(PACKAGE, "manifest.json");
const manifestText = readFileSync(manifestPath, "utf8");
const manifest = JSON.parse(manifestText);
if (!manifest.migrations.some((migration) => migration.version === "1.13.0")) {
  manifest.migrations.push({
    version: "1.13.0",
    up: "./sql/014-shopping-categories.sql",
    down: "./sql/014-shopping-categories.down.sql",
    digest: "",
    down_digest: "",
  });
}
if (!manifest.migrations.some((migration) => migration.version === "1.14.0")) {
  manifest.migrations.push({
    version: "1.14.0",
    up: "./sql/015-other-transfers.sql",
    down: "./sql/015-other-transfers.down.sql",
    digest: "",
    down_digest: "",
  });
}
manifest.version = "1.14.0";
for (const migration of manifest.migrations) {
  migration.digest = digestOf(migration.up.replace(/^\.\//, ""));
  migration.down_digest = digestOf(migration.down.replace(/^\.\//, ""));
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

process.stdout.write(
  `finances catalogue: ${groups.length} groups and ${categories.length} categories generated with ${iconKeys.length} icons\n`,
);
