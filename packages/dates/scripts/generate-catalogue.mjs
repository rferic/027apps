#!/usr/bin/env node
/**
 * Generates the Dates event catalogue from one source of truth:
 * - packages/dates/src/catalogue.generated.ts (groups, categories, source style and 9-locale labels)
 * - packages/dates/locales/<locale>.json (the nine module locale maps)
 *
 * The catalogue is a closed set of keys: the SQL check constraint and the API
 * schemas mirror it, and the package manifest test asserts they agree. Run it
 * with `pnpm --filter @027apps/dates generate:catalogue`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];

/** Existing `--module-*` colour tokens mapped by the web and Android themes. */
const COLORS = [
  "teal",
  "emerald",
  "indigo",
  "violet",
  "amber",
  "rose",
  "sky",
  "slate",
  "graphite",
  "fuchsia",
];

/** Closed stroke icon set mirrored by the web and Android icon components. */
const ICONS = [
  "cake",
  "heart",
  "smile",
  "gem",
  "graduation-cap",
  "palette",
  "stethoscope",
  "syringe",
  "sparkles",
  "plane",
  "dumbbell",
  "file-text",
  "receipt",
  "car",
  "home",
  "bell",
  "briefcase",
  "tag",
  "users",
  "heart-pulse",
  "folder",
  "link",
];

const GROUPS = [
  {
    key: "family",
    color: "rose",
    icon: "users",
    labels: {
      en: "Family",
      es: "Familia",
      ca: "Família",
      it: "Famiglia",
      fr: "Famille",
      de: "Familie",
      pt: "Família",
      gl: "Familia",
      eu: "Familia",
    },
  },
  {
    key: "school",
    color: "indigo",
    icon: "graduation-cap",
    labels: {
      en: "School",
      es: "Colegio",
      ca: "Escola",
      it: "Scuola",
      fr: "École",
      de: "Schule",
      pt: "Escola",
      gl: "Escola",
      eu: "Eskola",
    },
  },
  {
    key: "health",
    color: "emerald",
    icon: "heart-pulse",
    labels: {
      en: "Health",
      es: "Salud",
      ca: "Salut",
      it: "Salute",
      fr: "Santé",
      de: "Gesundheit",
      pt: "Saúde",
      gl: "Saúde",
      eu: "Osasuna",
    },
  },
  {
    key: "leisure_travel",
    color: "sky",
    icon: "plane",
    labels: {
      en: "Leisure and travel",
      es: "Ocio y viajes",
      ca: "Lleure i viatges",
      it: "Tempo libero e viaggi",
      fr: "Loisirs et voyages",
      de: "Freizeit und Reisen",
      pt: "Lazer e viagens",
      gl: "Ocio e viaxes",
      eu: "Aisia eta bidaiak",
    },
  },
  {
    key: "home_life",
    color: "amber",
    icon: "home",
    labels: {
      en: "Home and life",
      es: "Casa y vida",
      ca: "Casa i vida",
      it: "Casa e vita",
      fr: "Maison et vie",
      de: "Haus und Leben",
      pt: "Casa e vida",
      gl: "Casa e vida",
      eu: "Etxea eta bizitza",
    },
  },
  {
    key: "other",
    color: "graphite",
    icon: "folder",
    labels: {
      en: "Other",
      es: "Otros",
      ca: "Altres",
      it: "Altro",
      fr: "Autres",
      de: "Sonstiges",
      pt: "Outros",
      gl: "Outros",
      eu: "Besteak",
    },
  },
];

const CATEGORIES = [
  {
    key: "birthday",
    group_key: "family",
    color: "rose",
    icon: "cake",
    labels: {
      en: "Birthday",
      es: "Cumpleaños",
      ca: "Aniversari",
      it: "Compleanno",
      fr: "Anniversaire",
      de: "Geburtstag",
      pt: "Aniversário",
      gl: "Aniversario",
      eu: "Urtebetetzea",
    },
  },
  {
    key: "anniversary",
    group_key: "family",
    color: "fuchsia",
    icon: "heart",
    labels: {
      en: "Anniversary",
      es: "Aniversario",
      ca: "Aniversari",
      it: "Anniversario",
      fr: "Anniversaire",
      de: "Jahrestag",
      pt: "Aniversário",
      gl: "Aniversario",
      eu: "Urteurrena",
    },
  },
  {
    key: "child",
    group_key: "family",
    color: "amber",
    icon: "smile",
    labels: {
      en: "Child",
      es: "Niño/a",
      ca: "Nen/a",
      it: "Bambino/a",
      fr: "Enfant",
      de: "Kind",
      pt: "Criança",
      gl: "Neno/a",
      eu: "Haurra",
    },
  },
  {
    key: "wedding",
    group_key: "family",
    color: "violet",
    icon: "gem",
    labels: {
      en: "Wedding",
      es: "Boda",
      ca: "Boda",
      it: "Matrimonio",
      fr: "Mariage",
      de: "Hochzeit",
      pt: "Casamento",
      gl: "Boda",
      eu: "Ezkontza",
    },
  },
  {
    key: "school",
    group_key: "school",
    color: "indigo",
    icon: "graduation-cap",
    labels: {
      en: "School",
      es: "Colegio",
      ca: "Escola",
      it: "Scuola",
      fr: "École",
      de: "Schule",
      pt: "Escola",
      gl: "Escola",
      eu: "Eskola",
    },
  },
  {
    key: "extracurricular",
    group_key: "school",
    color: "sky",
    icon: "palette",
    labels: {
      en: "Extracurricular",
      es: "Extraescolar",
      ca: "Extraescolar",
      it: "Extrascolastico",
      fr: "Périscolaire",
      de: "Außerschulisch",
      pt: "Extraescolar",
      gl: "Extraescolar",
      eu: "Eskolaz kanpokoa",
    },
  },
  {
    key: "medical",
    group_key: "health",
    color: "emerald",
    icon: "stethoscope",
    labels: {
      en: "Medical",
      es: "Médico",
      ca: "Mèdic",
      it: "Medico",
      fr: "Médical",
      de: "Medizinisch",
      pt: "Médico",
      gl: "Médico",
      eu: "Medikoa",
    },
  },
  {
    key: "vaccine",
    group_key: "health",
    color: "teal",
    icon: "syringe",
    labels: {
      en: "Vaccine",
      es: "Vacuna",
      ca: "Vacuna",
      it: "Vaccino",
      fr: "Vaccin",
      de: "Impfung",
      pt: "Vacina",
      gl: "Vacina",
      eu: "Txertoa",
    },
  },
  {
    key: "party",
    group_key: "leisure_travel",
    color: "fuchsia",
    icon: "sparkles",
    labels: {
      en: "Party",
      es: "Fiesta",
      ca: "Festa",
      it: "Festa",
      fr: "Fête",
      de: "Feier",
      pt: "Festa",
      gl: "Festa",
      eu: "Festa",
    },
  },
  {
    key: "trip",
    group_key: "leisure_travel",
    color: "sky",
    icon: "plane",
    labels: {
      en: "Trip",
      es: "Viaje",
      ca: "Viatge",
      it: "Viaggio",
      fr: "Voyage",
      de: "Reise",
      pt: "Viagem",
      gl: "Viaxe",
      eu: "Bidaia",
    },
  },
  {
    key: "sport",
    group_key: "leisure_travel",
    color: "teal",
    icon: "dumbbell",
    labels: {
      en: "Sport",
      es: "Deporte",
      ca: "Esport",
      it: "Sport",
      fr: "Sport",
      de: "Sport",
      pt: "Desporto",
      gl: "Deporte",
      eu: "Kirola",
    },
  },
  {
    key: "paperwork",
    group_key: "home_life",
    color: "indigo",
    icon: "file-text",
    labels: {
      en: "Paperwork",
      es: "Trámite",
      ca: "Tràmit",
      it: "Pratica",
      fr: "Démarche",
      de: "Behördengang",
      pt: "Trâmite",
      gl: "Trámite",
      eu: "Izapidea",
    },
  },
  {
    key: "bill",
    group_key: "home_life",
    color: "amber",
    icon: "receipt",
    labels: {
      en: "Bill / payment",
      es: "Recibo/Pago",
      ca: "Rebut/Pagament",
      it: "Bolletta/Pagamento",
      fr: "Facture/Paiement",
      de: "Rechnung/Zahlung",
      pt: "Recibo/Pagamento",
      gl: "Recibo/Pago",
      eu: "Ordainagiria/Ordainketa",
    },
  },
  {
    key: "car",
    group_key: "home_life",
    color: "slate",
    icon: "car",
    labels: {
      en: "Car",
      es: "Coche",
      ca: "Cotxe",
      it: "Auto",
      fr: "Voiture",
      de: "Auto",
      pt: "Carro",
      gl: "Coche",
      eu: "Kotxea",
    },
  },
  {
    key: "home",
    group_key: "home_life",
    color: "teal",
    icon: "home",
    labels: {
      en: "Home",
      es: "Casa",
      ca: "Casa",
      it: "Casa",
      fr: "Maison",
      de: "Zuhause",
      pt: "Casa",
      gl: "Casa",
      eu: "Etxea",
    },
  },
  {
    key: "reminder",
    group_key: "other",
    color: "graphite",
    icon: "bell",
    labels: {
      en: "Reminder",
      es: "Recordatorio",
      ca: "Recordatori",
      it: "Promemoria",
      fr: "Rappel",
      de: "Erinnerung",
      pt: "Lembrete",
      gl: "Recordatorio",
      eu: "Gogorarazpena",
    },
  },
  {
    key: "work",
    group_key: "other",
    color: "slate",
    icon: "briefcase",
    labels: {
      en: "Work",
      es: "Trabajo",
      ca: "Feina",
      it: "Lavoro",
      fr: "Travail",
      de: "Arbeit",
      pt: "Trabalho",
      gl: "Traballo",
      eu: "Lana",
    },
  },
  {
    key: "other",
    group_key: "other",
    color: "graphite",
    icon: "tag",
    labels: {
      en: "Other",
      es: "Otros",
      ca: "Altres",
      it: "Altro",
      fr: "Autres",
      de: "Sonstiges",
      pt: "Outros",
      gl: "Outros",
      eu: "Besteak",
    },
  },
];

/** `source` stays reserved for projections and is never selectable on create. */
const SOURCE = {
  key: "source",
  color: "slate",
  icon: "link",
  labels: {
    en: "Linked event",
    es: "Evento enlazado",
    ca: "Esdeveniment enllaçat",
    it: "Evento collegato",
    fr: "Événement lié",
    de: "Verknüpftes Ereignis",
    pt: "Evento ligado",
    gl: "Evento vinculado",
    eu: "Lotutako gertaera",
  },
};

/** `google` is the reserved kind of events imported from Google Calendar. */
const GOOGLE = {
  key: "google",
  color: "sky",
  icon: "link",
  labels: {
    en: "Google Calendar",
    es: "Google Calendar",
    ca: "Google Calendar",
    it: "Google Calendar",
    fr: "Google Agenda",
    de: "Google Kalender",
    pt: "Google Agenda",
    gl: "Google Calendar",
    eu: "Google Calendar",
  },
};

function validateLabels(labels, owner) {
  for (const locale of LOCALES) {
    if (typeof labels[locale] !== "string" || labels[locale].trim() === "") {
      throw new Error(`missing ${locale} label for ${owner}`);
    }
  }
}

function validateStyle(row, owner) {
  if (!COLORS.includes(row.color)) throw new Error(`unknown color for ${owner}: ${row.color}`);
  if (!ICONS.includes(row.icon)) throw new Error(`unknown icon for ${owner}: ${row.icon}`);
}

const groupKeys = new Set(GROUPS.map((group) => group.key));
if (groupKeys.size !== GROUPS.length) throw new Error("duplicate group key");
for (const group of GROUPS) {
  validateStyle(group, `group ${group.key}`);
  validateLabels(group.labels, `group ${group.key}`);
}
if (GROUPS.length !== 6) throw new Error(`expected 6 groups, got ${GROUPS.length}`);

for (const category of CATEGORIES) {
  if (!/^[a-z_]+$/.test(category.key)) throw new Error(`invalid category key: ${category.key}`);
  if (!groupKeys.has(category.group_key)) {
    throw new Error(`category ${category.key} has unknown group ${category.group_key}`);
  }
  validateStyle(category, `category ${category.key}`);
  validateLabels(category.labels, `category ${category.key}`);
}
if (CATEGORIES.length !== 18) {
  throw new Error(`expected 18 selectable categories, got ${CATEGORIES.length}`);
}
if (new Set(CATEGORIES.map((row) => row.key)).size !== CATEGORIES.length) {
  throw new Error("duplicate category key");
}
for (const legacy of ["birthday", "anniversary", "reminder"]) {
  if (!CATEGORIES.some((row) => row.key === legacy)) {
    throw new Error(`legacy category missing: ${legacy}`);
  }
}
validateStyle(SOURCE, "source");
validateLabels(SOURCE.labels, "source");
validateStyle(GOOGLE, "google");
validateLabels(GOOGLE.labels, "google");

const groups = GROUPS.map((group, index) => ({
  key: group.key,
  label: group.labels.en,
  sort_order: index + 1,
  color: group.color,
  icon: group.icon,
  labels: group.labels,
}));

const categories = CATEGORIES.map((category, index) => ({
  key: category.key,
  group_key: category.group_key,
  label: category.labels.en,
  sort_order: index + 1,
  color: category.color,
  icon: category.icon,
  labels: category.labels,
}));

const source = {
  key: SOURCE.key,
  label: SOURCE.labels.en,
  color: SOURCE.color,
  icon: SOURCE.icon,
  labels: SOURCE.labels,
};

const google = {
  key: GOOGLE.key,
  label: GOOGLE.labels.en,
  color: GOOGLE.color,
  icon: GOOGLE.icon,
  labels: GOOGLE.labels,
};

const generated = `// Generated by packages/dates/scripts/generate-catalogue.mjs. Do not edit by hand.
export const EVENT_LOCALES = ${JSON.stringify(LOCALES)} as const;
export type EventLocale = (typeof EVENT_LOCALES)[number];
export const EVENT_CATEGORY_KEYS = ${JSON.stringify(CATEGORIES.map((row) => row.key))} as const;
export type EventCategoryKey = (typeof EVENT_CATEGORY_KEYS)[number];
export const EVENT_KINDS = ${JSON.stringify([...CATEGORIES.map((row) => row.key), "source", "google"])} as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const EVENT_GROUP_KEYS = ${JSON.stringify(GROUPS.map((row) => row.key))} as const;
export type EventGroupKey = (typeof EVENT_GROUP_KEYS)[number];
export const EVENT_CATEGORY_COLORS = ${JSON.stringify(COLORS)} as const;
export type EventCategoryColor = (typeof EVENT_CATEGORY_COLORS)[number];
export const EVENT_CATEGORY_ICONS = ${JSON.stringify(ICONS)} as const;
export type EventCategoryIcon = (typeof EVENT_CATEGORY_ICONS)[number];
export type EventLabels = Record<EventLocale, string>;
export interface EventGroup {
  readonly key: string;
  readonly label: string;
  readonly sort_order: number;
  readonly color: EventCategoryColor;
  readonly icon: EventCategoryIcon;
  readonly labels: EventLabels;
}
export interface EventCategory {
  readonly key: string;
  readonly group_key: string;
  readonly label: string;
  readonly sort_order: number;
  readonly color: EventCategoryColor;
  readonly icon: EventCategoryIcon;
  readonly labels: EventLabels;
}
export interface EventSourceCategory {
  readonly key: "source";
  readonly label: string;
  readonly color: EventCategoryColor;
  readonly icon: EventCategoryIcon;
  readonly labels: EventLabels;
}
export interface EventGoogleCategory {
  readonly key: "google";
  readonly label: string;
  readonly color: EventCategoryColor;
  readonly icon: EventCategoryIcon;
  readonly labels: EventLabels;
}
export const EVENT_GROUPS: readonly EventGroup[] = ${JSON.stringify(groups, null, 2)};
export const EVENT_CATEGORIES: readonly EventCategory[] = ${JSON.stringify(categories, null, 2)};
export const EVENT_SOURCE_CATEGORY: EventSourceCategory = ${JSON.stringify(source, null, 2)};
export const EVENT_GOOGLE_CATEGORY: EventGoogleCategory = ${JSON.stringify(google, null, 2)};
`;

writeFileSync(resolve(PACKAGE, "src", "catalogue.generated.ts"), generated);

for (const locale of LOCALES) {
  const path = resolve(PACKAGE, "locales", `${locale}.json`);
  const current = JSON.parse(readFileSync(path, "utf8"));
  const additions = [
    ...groups.map((row) => [row.labels.en, row.labels[locale]]),
    ...categories.map((row) => [row.labels.en, row.labels[locale]]),
    [source.labels.en, source.labels[locale]],
    [google.labels.en, google.labels[locale]],
  ];
  for (const [key, translated] of additions) {
    if (!(key in current)) current[key] = translated;
  }
  const ordered = Object.fromEntries(
    Object.entries(current).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
  );
  writeFileSync(path, `${JSON.stringify(ordered, null, 2)}\n`);
}

process.stdout.write(
  `dates catalogue: ${groups.length} groups, ${categories.length} categories, reserved source and google kinds and ${LOCALES.length} locales generated\n`,
);
