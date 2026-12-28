/**
 * Closed Routines category catalogue: 8 categories with a semantic design
 * token colour, a shared-palette icon name and labels in the nine locales.
 *
 * The SQL check constraint on `routines.category` mirrors these keys. The
 * icon names are validated against the shared icon registry as soon as T01
 * ships `packages/core/src/icons/registry.json`; until then the local
 * `ROUTINE_ICON_PATHS` record keeps the same contract (`name` + single SVG
 * `path`, viewBox 24, `currentColor`) and is ready to be lifted into it.
 */

export const ROUTINE_LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"] as const;
export type RoutineLocale = (typeof ROUTINE_LOCALES)[number];

export const ROUTINE_CATEGORY_KEYS = [
  "medication",
  "baby",
  "hygiene",
  "home",
  "food",
  "exercise",
  "pets",
  "other",
] as const;
export type RoutineCategoryKey = (typeof ROUTINE_CATEGORY_KEYS)[number];

export const ROUTINE_CATEGORY_COLORS = [
  "sky",
  "rose",
  "cyan",
  "indigo",
  "emerald",
  "amber",
  "teal",
  "slate",
] as const;
export type RoutineCategoryColor = (typeof ROUTINE_CATEGORY_COLORS)[number];

export const ROUTINE_CATEGORY_ICONS = [
  "pill",
  "baby",
  "droplet",
  "home",
  "utensils",
  "dumbbell",
  "paw",
  "tag",
] as const;
export type RoutineCategoryIcon = (typeof ROUTINE_CATEGORY_ICONS)[number];

/** Shared-palette icon names Routines introduces (8 categories + the module cycle). */
export const ROUTINE_PALETTE_ICONS = [
  ...ROUTINE_CATEGORY_ICONS,
  "routines-cycle",
] as const;
export type RoutinePaletteIcon = (typeof ROUTINE_PALETTE_ICONS)[number];

/**
 * Temporary local copy of the Routines SVG paths, shaped exactly like the
 * future shared registry (`{ name, path }`, viewBox 24, `currentColor`). The
 * branding asset `assets/icon.svg` is the module A1 mark.
 */
export const ROUTINE_ICON_PATHS: Readonly<Record<RoutinePaletteIcon, string>> = {
  pill: "M8.2 3.1a5 5 0 0 1 7.1 0l5.6 5.6a5 5 0 0 1-7.1 7.1L8.2 10.2a5 5 0 0 1 0-7.1Zm1.4 1.4a3 3 0 0 0 0 4.2l4.2 4.2a3 3 0 0 0 4.2-4.2L13.8 4.5a3 3 0 0 0-4.2 0Z",
  baby: "M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-5.5 9.2c1.5-.9 3.4-1.4 5.5-1.4s4 .5 5.5 1.4c1.1.7 1.7 1.8 1.7 3.1V19a2 2 0 0 1-2 2H6.8a2 2 0 0 1-2-2v-1.7c0-1.3.6-2.4 1.7-3.1Z",
  droplet: "M12 2.5c3 3.6 5.7 6.8 5.7 10.2a5.7 5.7 0 0 1-11.4 0C6.3 9.3 9 6.1 12 2.5Z",
  home: "M12 3.2 3 10.7V21h6.3v-6.1h5.4V21H21V10.7L12 3.2Z",
  utensils: "M7 2.5v7.2a2.8 2.8 0 0 1-1.7 2.6V21.5H3.9V12.3A2.8 2.8 0 0 1 2.2 9.7V2.5h1.4v6.8h1V2.5h1.4v6.8h1V2.5H7Zm9.5 0c1.8 0 3.2 2 3.2 4.9 0 2.1-.9 3.9-2.3 4.6v9.5h-1.7V12c-1.4-.7-2.3-2.5-2.3-4.6 0-2.9 1.4-4.9 3.1-4.9Z",
  dumbbell: "M4.5 9.2h2V7.5h2.3v9H6.5v-1.7h-2V9.2Zm11 0h2v5.6h-2v1.7h-2.3v-9h2.3v1.7ZM9.8 10.6h4.4v2.8H9.8v-2.8Z",
  paw: "M7.2 4.3c1.4 0 2.5 1.4 2.5 3.1S8.6 10.5 7.2 10.5 4.7 9.1 4.7 7.4 5.8 4.3 7.2 4.3Zm9.6 0c1.4 0 2.5 1.4 2.5 3.1s-1.1 3.1-2.5 3.1-2.5-1.4-2.5-3.1 1.1-3.1 2.5-3.1Zm-7.5 6.8c1.1-.9 1.8-2 2.7-2s1.6 1.1 2.7 2c1.5 1.2 3 2.6 3 4.5A3.4 3.4 0 0 1 14.3 19c-1.3 0-1.9-.5-2.3-.5s-1 .5-2.3.5a3.4 3.4 0 0 1-3.4-3.4c0-1.9 1.5-3.3 3-4.5Z",
  tag: "M3 4.5A1.5 1.5 0 0 1 4.5 3h6.2c.4 0 .8.2 1.1.4l8.2 8.2a1.5 1.5 0 0 1 0 2.1l-6.3 6.3a1.5 1.5 0 0 1-2.1 0L3.4 11.8A1.5 1.5 0 0 1 3 10.7V4.5Zm5 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z",
  "routines-cycle":
    "M12 3.5a8.5 8.5 0 1 0 8.1 10.9l-2-.7a6.4 6.4 0 1 1-.2-3.2l2.2 1.5V6.5l-3.1 2.1A8.5 8.5 0 0 0 12 3.5Zm-2.4 9.1 1.5-1.5 2 2 4.2-4.3 1.5 1.5-5.7 5.8-3.5-3.5Z",
};

export type RoutineLabels = Record<RoutineLocale, string>;

export interface RoutineCategory {
  readonly key: RoutineCategoryKey;
  readonly label: string;
  readonly sort_order: number;
  readonly color: RoutineCategoryColor;
  readonly icon: RoutineCategoryIcon;
  readonly labels: RoutineLabels;
}

export const ROUTINE_CATEGORIES: readonly RoutineCategory[] = [
  {
    key: "medication",
    label: "Medication & health",
    sort_order: 1,
    color: "sky",
    icon: "pill",
    labels: {
      en: "Medication & health",
      es: "Medicación / salud",
      ca: "Medicació / salut",
      it: "Medicazione / salute",
      fr: "Médicament / santé",
      de: "Medikamente / Gesundheit",
      pt: "Medicação / saúde",
      gl: "Medicación / saúde",
      eu: "Medikazioa / osasuna",
    },
  },
  {
    key: "baby",
    label: "Baby & care",
    sort_order: 2,
    color: "rose",
    icon: "baby",
    labels: {
      en: "Baby & care",
      es: "Bebé / cuidados",
      ca: "Bebè / cures",
      it: "Bebè / cure",
      fr: "Bébé / soins",
      de: "Baby / Pflege",
      pt: "Bebé / cuidados",
      gl: "Bebé / coidados",
      eu: "Haurra / zaintza",
    },
  },
  {
    key: "hygiene",
    label: "Hygiene",
    sort_order: 3,
    color: "cyan",
    icon: "droplet",
    labels: {
      en: "Hygiene",
      es: "Higiene",
      ca: "Higiene",
      it: "Igiene",
      fr: "Hygiène",
      de: "Hygiene",
      pt: "Higiene",
      gl: "Hixiene",
      eu: "Higienea",
    },
  },
  {
    key: "home",
    label: "Home",
    sort_order: 4,
    color: "indigo",
    icon: "home",
    labels: {
      en: "Home",
      es: "Hogar",
      ca: "Llar",
      it: "Casa",
      fr: "Maison",
      de: "Haushalt",
      pt: "Casa",
      gl: "Fogar",
      eu: "Etxea",
    },
  },
  {
    key: "food",
    label: "Food",
    sort_order: 5,
    color: "emerald",
    icon: "utensils",
    labels: {
      en: "Food",
      es: "Comida",
      ca: "Menjar",
      it: "Cibo",
      fr: "Nourriture",
      de: "Essen",
      pt: "Comida",
      gl: "Comida",
      eu: "Janaria",
    },
  },
  {
    key: "exercise",
    label: "Exercise",
    sort_order: 6,
    color: "amber",
    icon: "dumbbell",
    labels: {
      en: "Exercise",
      es: "Ejercicio",
      ca: "Exercici",
      it: "Esercizio",
      fr: "Exercice",
      de: "Sport",
      pt: "Exercício",
      gl: "Exercicio",
      eu: "Ariketa",
    },
  },
  {
    key: "pets",
    label: "Pets",
    sort_order: 7,
    color: "teal",
    icon: "paw",
    labels: {
      en: "Pets",
      es: "Mascotas",
      ca: "Mascotes",
      it: "Animali domestici",
      fr: "Animaux",
      de: "Haustiere",
      pt: "Animais de estimação",
      gl: "Mascotas",
      eu: "Maskotak",
    },
  },
  {
    key: "other",
    label: "Other",
    sort_order: 8,
    color: "slate",
    icon: "tag",
    labels: {
      en: "Other",
      es: "Otros",
      ca: "Altres",
      it: "Altro",
      fr: "Autre",
      de: "Sonstiges",
      pt: "Outros",
      gl: "Outros",
      eu: "Besteak",
    },
  },
];

export interface LocalizedRoutineCategory {
  key: RoutineCategoryKey;
  label: string;
  sort_order: number;
  color: RoutineCategoryColor;
  icon: RoutineCategoryIcon;
}

export interface LocalizedRoutineCatalogue {
  locale: RoutineLocale;
  categories: LocalizedRoutineCategory[];
}

export function isRoutineCategory(value: unknown): value is RoutineCategoryKey {
  return typeof value === "string" && (ROUTINE_CATEGORY_KEYS as readonly string[]).includes(value);
}

export function normalizeRoutineLocale(locale: string | null | undefined): RoutineLocale {
  const base = String(locale ?? "").toLowerCase().split("-")[0];
  return (ROUTINE_LOCALES as readonly string[]).includes(base) ? (base as RoutineLocale) : "en";
}

export function categoryStyleFor(key: RoutineCategoryKey): {
  key: RoutineCategoryKey;
  color: RoutineCategoryColor;
  icon: RoutineCategoryIcon;
} {
  const row = ROUTINE_CATEGORIES.find((entry) => entry.key === key) ?? ROUTINE_CATEGORIES[7]!;
  return { key: row.key, color: row.color, icon: row.icon };
}

export function categoryLabel(key: RoutineCategoryKey, locale: string | null | undefined): string {
  const row = ROUTINE_CATEGORIES.find((entry) => entry.key === key);
  if (!row) return key;
  const resolved = normalizeRoutineLocale(locale);
  return row.labels[resolved] ?? row.labels.en;
}

export function localizedCatalogue(locale: string | null | undefined): LocalizedRoutineCatalogue {
  const resolved = normalizeRoutineLocale(locale);
  return {
    locale: resolved,
    categories: ROUTINE_CATEGORIES.map((row) => ({
      key: row.key,
      label: row.labels[resolved] ?? row.labels.en,
      sort_order: row.sort_order,
      color: row.color,
      icon: row.icon,
    })),
  };
}
