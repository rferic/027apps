#!/usr/bin/env node
/**
 * Generates the closed Papers catalogue from the sprint 28 spec tables:
 * - packages/papers/src/catalogue.generated.ts (groups, categories, states, expiry copy)
 * - packages/papers/locales/<locale>.json (the nine locale maps, merged with the
 *   existing UI strings)
 * - the generated catalogue seed block in packages/papers/sql/010-model-renewals.sql
 *
 * The spec tables are the source; this script never invents a key or a label.
 * Migration 001-init.sql and 006-catalogue-expand.sql are historical and are
 * never rewritten: 006 transforms the 5 x 17 seed into the 10 x 38 catalogue
 * and 010 (1.8.0) adds personal.card and aligns the current 10 x 39 catalogue.
 * Run it with `pnpm --filter @027apps/papers generate:catalogue`.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SPEC = resolve(ROOT, "docs/tasks/sprint-28-documentos/spec.md");
const PACKAGE = resolve(ROOT, "packages/papers");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const EXPECTED_GROUPS = 10;
const EXPECTED_CATEGORIES = 39;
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

/** Semantic style per category, matched to each document's meaning. */
const CATEGORY_STYLES = {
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

/** 1.4.0 category keys that move to a new group/key in 1.5.0. */
const CATEGORY_RENAMES = {
  "personal.health_card": "health.health_card",
  "personal.vaccination_certificate": "health.vaccination_certificate",
  "health_travel.medical_insurance": "health.medical_insurance",
  "health_travel.visa": "travel.visa",
  "health_travel.travel_insurance": "travel.travel_insurance",
};

/** The closed 1.4.0 category keys (5 groups x 17 categories). */
const PREVIOUS_CATEGORY_KEYS = [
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
];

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
const groupRows = parseTable(markdown, "**Grupos (10).**");
const categoryRows = parseTable(markdown, "**Categorías (39).**", 2);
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

const finalKeys = new Set(categories.map((row) => row.key));
for (const oldKey of PREVIOUS_CATEGORY_KEYS) {
  const renamed = CATEGORY_RENAMES[oldKey];
  if (renamed) {
    if (!finalKeys.has(renamed)) throw new Error(`renamed category target missing: ${renamed}`);
  } else if (!finalKeys.has(oldKey)) {
    throw new Error(`1.4.0 category ${oldKey} has no final key or rename`);
  }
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
    key: "Expires in 1 day",
    labels: {
      en: "Expires in 1 day",
      es: "Caduca en 1 día",
      ca: "Caduca en 1 dia",
      it: "Scade tra 1 giorno",
      fr: "Expire dans 1 jour",
      de: "Läuft in 1 Tag ab",
      pt: "Expira em 1 dia",
      gl: "Caduca en 1 día",
      eu: "1 egun barru iraungiko da",
    },
  },
  {
    key: "{document} expires in 1 day",
    labels: {
      en: "{document} expires in 1 day",
      es: "{document} caduca en 1 día",
      ca: "{document} caduca en 1 dia",
      it: "{document} scade tra 1 giorno",
      fr: "{document} expire dans 1 jour",
      de: "{document} läuft in 1 Tag ab",
      pt: "{document} expira em 1 dia",
      gl: "{document} caduca en 1 día",
      eu: "{document} 1 egun barru iraungiko da",
    },
  },
  {
    key: "Expired 1 day ago",
    labels: {
      en: "Expired 1 day ago",
      es: "Caducado hace 1 día",
      ca: "Caducat fa 1 dia",
      it: "Scaduto da 1 giorno",
      fr: "Expiré depuis 1 jour",
      de: "Seit 1 Tag abgelaufen",
      pt: "Expirado há 1 dia",
      gl: "Caducado hai 1 día",
      eu: "Duela 1 egun iraungita",
    },
  },
  {
    key: "1 day before expiry",
    labels: {
      en: "1 day before expiry",
      es: "1 día antes de caducar",
      ca: "1 dia abans de caducar",
      it: "1 giorno prima della scadenza",
      fr: "1 jour avant l'expiration",
      de: "1 Tag vor Ablauf",
      pt: "1 dia antes da validade",
      gl: "1 día antes de caducar",
      eu: "Iraungitze-data baino 1 egun lehenago",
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

/** Catalogue labels retired by the 1.5.0 expansion; UI copy stays untouched. */
const OBSOLETE_CATALOGUE_LABELS = ["Personal", "Health and travel"];

for (const locale of LOCALES) {
  const localePath = resolve(PACKAGE, "locales", `${locale}.json`);
  const map = existsSync(localePath)
    ? JSON.parse(readFileSync(localePath, "utf8"))
    : {};
  for (const obsolete of OBSOLETE_CATALOGUE_LABELS) delete map[obsolete];
  const entries = [
    ...groups,
    ...categories,
    ...states,
    ...expiry,
    ...expiryUi,
  ].map((row) => [row.labels.en, row.labels[locale]]);
  for (const [textEn, translated] of entries) map[textEn] = translated;
  map.Papers = MODULE_NAME[locale];
  const ordered = Object.fromEntries(
    Object.entries(map).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
  );
  writeFileSync(localePath, `${JSON.stringify(ordered, null, 2)}\n`);
}

const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;

const insertStatements = categories.map((row) =>
  [
    "insert into paper_categories (key, group_key, label, sort_order, is_fallback)",
    `select ${quote(row.key)}, ${quote(row.group_key)}, ${quote(row.label)}, ${row.sort_order}, ${row.is_fallback}`,
    `where not exists (select 1 from paper_categories where key = ${quote(row.key)});`,
  ].join("\n"),
);

const remapStatements = Object.entries(CATEGORY_RENAMES).map(
  ([oldKey, newKey]) =>
    `update papers set category_key = ${quote(newKey)} where category_key = ${quote(oldKey)};`,
);

const deleteStatement = [
  "delete from paper_categories",
  ` where key in (${Object.keys(CATEGORY_RENAMES).map(quote).join(", ")});`,
].join("\n");

const updateValues = categories
  .map(
    (row) =>
      `  (${quote(row.key)}, ${quote(row.group_key)}, ${quote(row.label)}, ${row.sort_order}, ${row.is_fallback})`,
  )
  .join(",\n");

const alignStatement = [
  "update paper_categories c",
  "   set group_key = v.group_key,",
  "       label = v.label,",
  "       sort_order = v.sort_order,",
  "       is_fallback = v.is_fallback",
  "  from (values",
  updateValues,
  "  ) as v(key, group_key, label, sort_order, is_fallback)",
  " where c.key = v.key;",
].join("\n");

const seed = [
  "-- Final catalogue (10 groups, 39 categories): insert missing rows, then",
  "-- align every row (labels, group key, sort order and fallback flag).",
  ...insertStatements,
  "",
  "-- Align every row with the generated catalogue.",
  alignStatement,
].join("\n");

const sqlPath = resolve(PACKAGE, "sql", "010-model-renewals.sql");
const current = readFileSync(sqlPath, "utf8");
const BEGIN = "-- BEGIN GENERATED CATALOGUE SEED";
const END = "-- END GENERATED CATALOGUE SEED";
const start = current.indexOf(BEGIN);
const end = current.indexOf(END);
if (start === -1 || end === -1) {
  throw new Error("missing catalogue seed markers in sql/010-model-renewals.sql");
}
const updated = current.slice(0, start + BEGIN.length) + "\n" + seed + "\n" + current.slice(end);
writeFileSync(sqlPath, updated);

process.stdout.write(
  `papers catalogue: ${groups.length} groups, ${categories.length} categories, ${states.length} states and ${expiry.length} expiry labels generated\n`,
);
