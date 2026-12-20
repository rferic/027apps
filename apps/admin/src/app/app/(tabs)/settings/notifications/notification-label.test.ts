import { describe, expect, it } from "vitest";
import { NOTIFICATION_TYPES } from "@027apps/core/notifications/catalog.js";
import type { Locale } from "@027apps/i18n/types.js";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { notificationLabel } from "./notification-label";

const EVENT_LABELS: Record<Locale, string> = {
  en: "Event reminders",
  es: "Recordatorios de eventos",
  ca: "Recordatoris d'esdeveniments",
  it: "Promemoria eventi",
  fr: "Rappels d'événements",
  de: "Ereigniserinnerungen",
  pt: "Lembretes de eventos",
  gl: "Lembretes de eventos",
  eu: "Gertaeren oroigarriak",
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
  it("names events.reminder in the nine locales", () => {
    for (const [locale, label] of Object.entries(EVENT_LABELS) as [Locale, string][]) {
      expect(notificationLabel("events.reminder", pwaTranslator(locale))).toBe(label);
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
