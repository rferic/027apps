#!/usr/bin/env node
/**
 * Generates the closed Papers catalogue from the sprint 28 spec tables:
 * - packages/papers/src/catalogue.generated.ts (groups, categories, states, expiry copy)
 * - packages/papers/locales/<locale>.json (the nine locale maps)
 * - the SQL seed block in packages/papers/sql/001-init.sql
 *
 * The spec tables are the source; this script never invents a key or a label.
 * Run it with `pnpm --filter @027apps/papers generate:catalogue`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SPEC = resolve(ROOT, "docs/tasks/sprint-28-documentos/spec.md");
const PACKAGE = resolve(ROOT, "packages/papers");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const EXPECTED_GROUPS = 5;
const EXPECTED_CATEGORIES = 17;
const EXPECTED_STATES = 3;
const EXPECTED_EXPIRY = 7;

/** Existing `--module-*` tokens the UI and Android already map in both themes. */
const CATEGORY_COLORS = [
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
];

/** The closed icon set mirrored by the web/Android icon components. */
const CATEGORY_ICONS = [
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
];

/** Semantic style per group (also used by the future folder view). */
const GROUP_STYLES = {
  personal: { color: "sky", icon: "user" },
  vehicle: { color: "indigo", icon: "car" },
  home: { color: "amber", icon: "home" },
  health_travel: { color: "emerald", icon: "heart-pulse" },
  other: { color: "graphite", icon: "folder" },
};

/** Semantic style per category, matched to each document's meaning. */
const CATEGORY_STYLES = {
  "personal.dni": { color: "sky", icon: "id-card" },
  "personal.passport": { color: "indigo", icon: "passport" },
  "personal.driving_licence": { color: "teal", icon: "car" },
  "personal.health_card": { color: "emerald", icon: "heart-pulse" },
  "personal.vaccination_certificate": { color: "cyan", icon: "syringe" },
  "vehicle.inspection": { color: "amber", icon: "clipboard-check" },
  "vehicle.insurance": { color: "rose", icon: "shield" },
  "vehicle.registration": { color: "slate", icon: "file-badge" },
  "vehicle.bill_of_sale": { color: "violet", icon: "file-pen" },
  "home.insurance": { color: "amber", icon: "umbrella" },
  "home.lease": { color: "teal", icon: "key" },
  "home.deed": { color: "violet", icon: "scroll" },
  "home.energy_certificate": { color: "emerald", icon: "zap" },
  "health_travel.travel_insurance": { color: "sky", icon: "plane" },
  "health_travel.visa": { color: "indigo", icon: "stamp" },
  "health_travel.medical_insurance": { color: "rose", icon: "stethoscope" },
  "other.other": { color: "graphite", icon: "file" },
};

function requireStyle(styles, key, kind) {
  const style = styles[key];
  if (!style) throw new Error(`missing ${kind} style for ${key}`);
  if (!CATEGORY_COLORS.includes(style.color)) {
    throw new Error(`unknown ${kind} color for ${key}: ${style.color}`);
  }
  if (!CATEGORY_ICONS.includes(style.icon)) {
    throw new Error(`unknown ${kind} icon for ${key}: ${style.icon}`);
  }
  return { color: style.color, icon: style.icon };
}

/** Reads one markdown table whose first column is a backticked key. */
function parseTable(markdown, heading, labelOffset = 1) {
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
    const labelCells = cells.slice(labelOffset).map((cell) => {
      const wrapped = /^`(.*)`$/.exec(cell);
      return wrapped ? wrapped[1] : cell;
    });
    if (labelCells.length !== LOCALES.length) {
      throw new Error(
        `row ${keyMatch[1]} has ${labelCells.length} labels, expected ${LOCALES.length}`,
      );
    }
    rows.push({
      key: keyMatch[1],
      labels: Object.fromEntries(LOCALES.map((locale, index) => [locale, labelCells[index]])),
      cells,
    });
  }
  return rows;
}

const markdown = readFileSync(SPEC, "utf8");
const groupRows = parseTable(markdown, "**Grupos (5).**");
const categoryRows = parseTable(markdown, "**Categorías (17).**", 2);
const stateRows = parseTable(markdown, "| `state` | en | es |");
const expiryRows = parseTable(markdown, "| Caducidad (en) |");

if (groupRows.length !== EXPECTED_GROUPS) {
  throw new Error(`expected ${EXPECTED_GROUPS} groups, parsed ${groupRows.length}`);
}
if (categoryRows.length !== EXPECTED_CATEGORIES) {
  throw new Error(`expected ${EXPECTED_CATEGORIES} categories, parsed ${categoryRows.length}`);
}
if (stateRows.length !== EXPECTED_STATES) {
  throw new Error(`expected ${EXPECTED_STATES} states, parsed ${stateRows.length}`);
}
if (expiryRows.length !== EXPECTED_EXPIRY) {
  throw new Error(`expected ${EXPECTED_EXPIRY} expiry labels, parsed ${expiryRows.length}`);
}

const groups = groupRows.map((row, index) => {
  if (!/^[a-z_]+$/.test(row.key)) throw new Error(`invalid group key: ${row.key}`);
  return {
    key: row.key,
    label: row.labels.en,
    sort_order: index + 1,
    ...requireStyle(GROUP_STYLES, row.key, "group"),
    labels: row.labels,
  };
});
const groupKeys = new Set(groups.map((row) => row.key));
if (groupKeys.size !== groups.length) throw new Error("duplicate group key in spec");

const categories = categoryRows.map((row, index) => {
  if (!/^[a-z_]+\.[a-z_]+$/.test(row.key)) throw new Error(`invalid category key: ${row.key}`);
  const groupKey = row.key.slice(0, row.key.indexOf("."));
  if (!groupKeys.has(groupKey)) throw new Error(`category ${row.key} has unknown group ${groupKey}`);
  const specGroup = /^`([^`]+)`$/.exec(row.cells[1] ?? "")?.[1];
  if (specGroup !== groupKey) {
    throw new Error(`category ${row.key} group column ${row.cells[1]} disagrees with key prefix`);
  }
  return {
    key: row.key,
    group_key: groupKey,
    label: row.labels.en,
    sort_order: index + 1,
    is_fallback: row.key === "other.other",
    ...requireStyle(CATEGORY_STYLES, row.key, "category"),
    labels: row.labels,
  };
});
if (new Set(categories.map((row) => row.key)).size !== categories.length) {
  throw new Error("duplicate category key in spec");
}
if (!categories.some((row) => row.key === "other.other" && row.is_fallback)) {
  throw new Error("other.other fallback category missing from spec");
}

const states = stateRows.map((row) => ({
  key: row.key,
  label: row.labels.en,
  labels: row.labels,
}));
const expiry = expiryRows.map((row) => ({
  key: row.key,
  label: row.labels.en,
  labels: row.labels,
}));

const MODULE_NAME = {
  en: "Papers",
  es: "Papeles",
  ca: "Papers",
  it: "Carte",
  fr: "Papiers",
  de: "Papiere",
  pt: "Papéis",
  gl: "Papeis",
  eu: "Paperak",
};

/**
 * Short expiry copy used outside the event title (spec §6.1): the list row
 * label without the category prefix and the visual band label. They are
 * presentation strings, never stored.
 */
const EXPIRY_UI_COPY = [
  {
    key: "Expires in {days} days",
    labels: {
      en: "Expires in {days} days",
      es: "Caduca en {days} días",
      ca: "Caduca en {days} dies",
      it: "Scade tra {days} giorni",
      fr: "Expire dans {days} jours",
      de: "Läuft in {days} Tagen ab",
      pt: "Expira em {days} dias",
      gl: "Caduca en {days} días",
      eu: "{days} egun barru iraungiko da",
    },
  },
  {
    key: "≤ {days} days",
    labels: {
      en: "≤ {days} days",
      es: "≤ {days} días",
      ca: "≤ {days} dies",
      it: "≤ {days} giorni",
      fr: "≤ {days} jours",
      de: "≤ {days} Tagen",
      pt: "≤ {days} dias",
      gl: "≤ {days} días",
      eu: "≤ {days} egun",
    },
  },
];

const expiryUi = EXPIRY_UI_COPY.map((row) => ({
  key: row.key,
  label: row.labels.en,
  labels: row.labels,
}));

const SETTINGS_COPY = [
  {
    key: "Default visibility",
    labels: {
      en: "Default visibility",
      es: "Visibilidad por defecto",
      ca: "Visibilitat per defecte",
      it: "Visibilità predefinita",
      fr: "Visibilité par défaut",
      de: "Standard-Sichtbarkeit",
      pt: "Visibilidade predefinida",
      gl: "Visibilidade por defecto",
      eu: "Ikusgarritasun lehenetsia",
    },
  },
  {
    key: "household or private.",
    labels: {
      en: "household or private.",
      es: "household o private.",
      ca: "household o private.",
      it: "household o private.",
      fr: "household ou private.",
      de: "household oder private.",
      pt: "household ou private.",
      gl: "household ou private.",
      eu: "household edo private.",
    },
  },
];

const ts = `// Generated from docs/tasks/sprint-28-documentos/spec.md §4.8 and §13.1 by
// packages/papers/scripts/generate-catalogue.mjs. Do not edit by hand.
export const DOCUMENT_LOCALES = ${JSON.stringify(LOCALES)} as const;
export type DocumentLocale = (typeof DOCUMENT_LOCALES)[number];
export const DOCUMENT_CATEGORY_COLORS = ${JSON.stringify(CATEGORY_COLORS)} as const;
export type DocumentCategoryColor = (typeof DOCUMENT_CATEGORY_COLORS)[number];
export const DOCUMENT_CATEGORY_ICONS = ${JSON.stringify(CATEGORY_ICONS)} as const;
export type DocumentCategoryIcon = (typeof DOCUMENT_CATEGORY_ICONS)[number];
export type DocumentLabels = Record<DocumentLocale, string>;
export interface DocumentGroup {
  readonly key: string;
  readonly label: string;
  readonly sort_order: number;
  readonly color: DocumentCategoryColor;
  readonly icon: DocumentCategoryIcon;
  readonly labels: DocumentLabels;
}
export interface DocumentCategory {
  readonly key: string;
  readonly group_key: string;
  readonly label: string;
  readonly sort_order: number;
  readonly is_fallback: boolean;
  readonly color: DocumentCategoryColor;
  readonly icon: DocumentCategoryIcon;
  readonly labels: DocumentLabels;
}
export interface DocumentLabelSet {
  readonly key: string;
  readonly label: string;
  readonly labels: DocumentLabels;
}
export const DOCUMENT_GROUPS: readonly DocumentGroup[] = ${JSON.stringify(groups, null, 2)};
export const DOCUMENT_CATEGORIES: readonly DocumentCategory[] = ${JSON.stringify(categories, null, 2)};
export const DOCUMENT_STATES: readonly DocumentLabelSet[] = ${JSON.stringify(states, null, 2)};
export const DOCUMENT_EXPIRY_LABELS: readonly DocumentLabelSet[] = ${JSON.stringify(expiry, null, 2)};
export const DOCUMENT_EXPIRY_UI_LABELS: readonly DocumentLabelSet[] = ${JSON.stringify(expiryUi, null, 2)};
`;
writeFileSync(resolve(PACKAGE, "src", "catalogue.generated.ts"), ts);

for (const locale of LOCALES) {
  const map = {};
  const entries = [
    ...groups,
    ...categories,
    ...states,
    ...expiry,
    ...expiryUi,
    ...SETTINGS_COPY,
  ].map((row) => [row.labels.en, row.labels[locale]]);
  for (const [textEn, translated] of entries) map[textEn] = translated;
  map.Papers = MODULE_NAME[locale];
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
  "-- Generated from docs/tasks/sprint-28-documentos/spec.md §4.8 by",
  "-- packages/papers/scripts/generate-catalogue.mjs; edit the spec, regenerate.",
  "insert into paper_categories (key, group_key, label, sort_order, is_fallback) values",
  categories
    .map(
      (row) =>
        `  (${quote(row.key)}, ${quote(row.group_key)}, ${quote(row.label)}, ${row.sort_order}, ${row.is_fallback})`,
    )
    .join(",\n") + ";",
].join("\n");

const sqlPath = resolve(PACKAGE, "sql", "001-init.sql");
const current = readFileSync(sqlPath, "utf8");
const BEGIN = "-- BEGIN GENERATED CATALOGUE SEED";
const END = "-- END GENERATED CATALOGUE SEED";
const start = current.indexOf(BEGIN);
const end = current.indexOf(END);
if (start === -1 || end === -1) {
  throw new Error("missing catalogue seed markers in sql/001-init.sql");
}
const updated = current.slice(0, start + BEGIN.length) + "\n" + seed + "\n" + current.slice(end);
writeFileSync(sqlPath, updated);

process.stdout.write(
  `papers catalogue: ${groups.length} groups, ${categories.length} categories, ${states.length} states and ${expiry.length} expiry labels generated\n`,
);
