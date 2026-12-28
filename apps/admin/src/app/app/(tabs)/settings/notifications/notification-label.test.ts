import { describe, expect, it } from "vitest";
import { NOTIFICATION_TYPES } from "@027apps/core/notifications/catalog.js";
import type { Locale } from "@027apps/i18n/types.js";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { notificationLabel } from "./notification-label";

const DATE_LABELS: Record<Locale, string> = {
  en: "Date reminders",
  es: "Recordatorios de fechas",
  ca: "Recordatoris de dates",
  it: "Promemoria date",
  fr: "Rappels de dates",
  de: "Terminerinnerungen",
  pt: "Lembretes de datas",
  gl: "Recordatorios de datas",
  eu: "Daten gogorarazpenak",
};

const ROUTINE_TAKE_LABELS: Record<Locale, string> = {
  en: "Routine reminders",
  es: "Recordatorios de rutinas",
  ca: "Recordatoris de rutines",
  it: "Promemoria routine",
  fr: "Rappels de routines",
  de: "Routinenerinnerungen",
  pt: "Lembretes de rotinas",
  gl: "Lembretes de rutinas",
  eu: "Erroutinen oroigarriak",
};

const ROUTINE_COURTESY_LABELS: Record<Locale, string> = {
  en: "Routine updates",
  es: "Avisos de rutinas",
  ca: "Avisos de rutines",
  it: "Aggiornamenti routine",
  fr: "Mises à jour de routines",
  de: "Routinen-Updates",
  pt: "Avisos de rotinas",
  gl: "Avisos de rutinas",
  eu: "Erroutinen berriak",
};

const IN_DAYS: Record<Locale, string> = {
  en: "in 2 days",
  es: "dentro de 2 días",
  ca: "d'aquí a 2 dies",
  it: "tra 2 giorni",
  fr: "dans 2 jours",
  de: "in 2 Tagen",
  pt: "daqui a 2 dias",
  gl: "dentro de 2 días",
  eu: "2 egun barru",
};

const IN_HOURS: Record<Locale, string> = {
  en: "in 2 hours",
  es: "dentro de 2 horas",
  ca: "d'aquí a 2 hores",
  it: "tra 2 ore",
  fr: "dans 2 heures",
  de: "in 2 Stunden",
  pt: "daqui a 2 horas",
  gl: "dentro de 2 horas",
  eu: "2 ordu barru",
};

describe("notificationLabel", () => {
  it("names dates.reminder in the nine locales", () => {
    for (const [locale, label] of Object.entries(DATE_LABELS) as [Locale, string][]) {
      expect(notificationLabel("dates.reminder", pwaTranslator(locale))).toBe(label);
    }
  });

  it("names the two routines notification kinds in the nine locales", () => {
    for (const [locale, label] of Object.entries(ROUTINE_TAKE_LABELS) as [Locale, string][]) {
      expect(notificationLabel("routines.take", pwaTranslator(locale))).toBe(label);
    }
    for (const [locale, label] of Object.entries(ROUTINE_COURTESY_LABELS) as [Locale, string][]) {
      expect(notificationLabel("routines.courtesy", pwaTranslator(locale))).toBe(label);
    }
  });

  it("translates the reminder offset phrases in the nine locales", () => {
    for (const [locale, days] of Object.entries(IN_DAYS) as [Locale, string][]) {
      const tr = pwaTranslator(locale);
      expect(tr("in {n} days", { n: 2 })).toBe(days);
      expect(tr("in {n} hours", { n: 2 })).toBe(IN_HOURS[locale]);
    }
  });

  it("gives every catalog kind a label instead of its raw key", () => {
    for (const locale of ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"] as Locale[]) {
      const tr = pwaTranslator(locale);
      for (const type of NOTIFICATION_TYPES) {
        expect(notificationLabel(type.key, tr)).not.toBe(type.key);
      }
    }
  });
});
