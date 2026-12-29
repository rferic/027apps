/**
 * Closed Routines category catalogue: 8 categories with a semantic design
 * token colour, a shared-palette icon name and labels in the nine locales.
 *
 * The SQL check constraint on `routines.category` mirrors these keys. Icon
 * names belong to the shared icon registry (`@027apps/core/icons`), whose
 * `packages/core/src/icons/registry.json` is the single source of truth for
 * the SVG path of every category and the module cycle.
 */

import type { IconName } from "@027apps/core/icons";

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
] as const satisfies readonly IconName[];
export type RoutineCategoryIcon = (typeof ROUTINE_CATEGORY_ICONS)[number];

/** Shared-palette icon names Routines introduces (8 categories + the module cycle). */
export const ROUTINE_PALETTE_ICONS = [
  ...ROUTINE_CATEGORY_ICONS,
  "routines-cycle",
] as const satisfies readonly IconName[];
export type RoutinePaletteIcon = (typeof ROUTINE_PALETTE_ICONS)[number];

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
