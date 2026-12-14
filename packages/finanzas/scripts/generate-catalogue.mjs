#!/usr/bin/env node
/**
 * Generates the closed Finances catalogue from the sprint 26 spec table:
 * - packages/finanzas/src/catalogue.generated.ts (keys, labels, directions)
 * - packages/finanzas/locales/<locale>.json (the nine locale maps)
 * - the SQL seed block in packages/finanzas/sql/001-init.sql
 *
 * The spec table is the source; this script never invents a key or a label.
 * Run it with `pnpm --filter @027apps/finanzas generate:catalogue`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SPEC = resolve(ROOT, "docs/tasks/sprint-26-finanzas/spec.md");
const PACKAGE = resolve(ROOT, "packages/finanzas");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const EXPECTED_GROUPS = 13;
const EXPECTED_CATEGORIES = 56;

/** Reads one markdown table whose first column is a backticked key. */
function parseTable(markdown, heading) {
  const start = markdown.indexOf(heading);
  if (start === -1) throw new Error(`heading not found: ${heading}`);
  const lines = markdown.slice(start).split("\n");
  const rows = [];
  let seenHeader = false;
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
    if (cells.length !== LOCALES.length + 1) {
      throw new Error(`row ${keyMatch[1]} has ${cells.length - 1} labels, expected ${LOCALES.length}`);
    }
    rows.push({
      key: keyMatch[1],
      labels: Object.fromEntries(LOCALES.map((locale, index) => [locale, cells[index + 1]])),
    });
  }
  return rows;
}

function directionFor(key) {
  const group = key.slice(0, key.indexOf("."));
  if (group === "income") return "income";
  if (group === "internal") return "internal";
  return "expense";
}

const markdown = readFileSync(SPEC, "utf8");
const groupRows = parseTable(markdown, "**Grupos (13).**");
const categoryRows = parseTable(markdown, "**Hojas (56).**");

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

const groups = groupRows.map((row, index) => {
  if (!/^[a-z_]+$/.test(row.key)) throw new Error(`invalid group key: ${row.key}`);
  return { key: row.key, label: row.labels.en, sort_order: index + 1, labels: row.labels };
});
const categories = categoryRows.map((row, index) => {
  if (!/^[a-z_]+\.[a-z_]+$/.test(row.key)) throw new Error(`invalid category key: ${row.key}`);
  const groupKey = row.key.slice(0, row.key.indexOf("."));
  if (!groupKeys.has(groupKey)) throw new Error(`category ${row.key} has unknown group ${groupKey}`);
  return {
    key: row.key,
    group_key: groupKey,
    direction: directionFor(row.key),
    sort_order: index + 1,
    label: row.labels.en,
    labels: row.labels,
  };
});
if (new Set(groups.map((row) => row.key)).size !== groups.length) {
  throw new Error("duplicate group key in spec");
}
if (new Set(categories.map((row) => row.key)).size !== categories.length) {
  throw new Error("duplicate category key in spec");
}

const ts = `// Generated from docs/tasks/sprint-26-finanzas/spec.md §5.1 by
// packages/finanzas/scripts/generate-catalogue.mjs. Do not edit by hand.
export const FINANZAS_LOCALES = ${JSON.stringify(LOCALES)} as const;
export type FinanzasLocale = (typeof FINANZAS_LOCALES)[number];
export type FinanzasLabels = Record<FinanzasLocale, string>;
export interface FinanzasGroup {
  readonly key: string;
  readonly label: string;
  readonly sort_order: number;
  readonly labels: FinanzasLabels;
}
export interface FinanzasCategory {
  readonly key: string;
  readonly group_key: string;
  readonly direction: "expense" | "income" | "internal";
  readonly sort_order: number;
  readonly label: string;
  readonly labels: FinanzasLabels;
}
export const FINANZAS_GROUPS: readonly FinanzasGroup[] = ${JSON.stringify(groups, null, 2)};
export const FINANZAS_CATEGORIES: readonly FinanzasCategory[] = ${JSON.stringify(categories, null, 2)};
`;
writeFileSync(resolve(PACKAGE, "src/catalogue.generated.ts"), ts);

for (const locale of LOCALES) {
  const map = {};
  const entries = [...groups, ...categories]
    .map((row) => [row.labels.en, row.labels[locale]])
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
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
  const ordered = Object.fromEntries(
    Object.entries(map).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
  );
  writeFileSync(
    resolve(PACKAGE, "locales", `${locale}.json`),
    `${JSON.stringify(ordered, null, 2)}\n`,
  );
}

const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
const seed = [
  "-- Generated from docs/tasks/sprint-26-finanzas/spec.md §5.1 by",
  "-- packages/finanzas/scripts/generate-catalogue.mjs; edit the spec, regenerate.",
  "insert into category_groups (key, label, sort_order) values",
  groups
    .map((row) => `  (${quote(row.key)}, ${quote(row.label)}, ${row.sort_order})`)
    .join(",\n") + ";",
  "",
  "insert into categories (key, group_key, label, direction, sort_order) values",
  categories
    .map(
      (row) =>
        `  (${quote(row.key)}, ${quote(row.group_key)}, ${quote(row.label)}, ${quote(row.direction)}, ${row.sort_order})`,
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

process.stdout.write(
  `finanzas catalogue: ${groups.length} groups and ${categories.length} categories generated\n`,
);
