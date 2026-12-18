import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import {
  recurringCategoryLabel,
  recurringFrequencyLabel,
  recurringIsEstimated,
  recurringOccurrencesText,
  recurringPriceTrendLabel,
  recurringSourceLabel,
  recurringStatusLabel,
} from "./recurring";

const messages = JSON.parse(
  readFileSync(new URL("../../../../../packages/finances/locales/es.json", import.meta.url), "utf8"),
) as TranslationMap;
const catalogue = localizedCatalogue("es");
const tr = (text: string, params?: Record<string, string | number>) => {
  const resolved = messages[text] ?? text;
  if (!params) return resolved;
  return resolved.replace(/\{([^{}]+)\}/g, (_match, name: string) =>
    params[name] === undefined ? _match : String(params[name]),
  );
};

describe("recurring UI helpers", () => {
  it("labels categories, frequencies, statuses and price trends in the locale", () => {
    expect(
      recurringCategoryLabel(
        { category_key: "leisure.subscriptions", group_key: "leisure" },
        catalogue,
      ),
    ).toBe("Streaming y suscripciones");
    expect(
      recurringCategoryLabel({ category_key: "missing.leaf", group_key: "leisure" }, catalogue),
    ).toBe("Ocio");
    expect(recurringFrequencyLabel("weekly", tr)).toBe("Semanal");
    expect(recurringFrequencyLabel("biweekly", tr)).toBe("Cada 2 semanas");
    expect(recurringFrequencyLabel("monthly", tr)).toBe("Mensual");
    expect(recurringFrequencyLabel("quarterly", tr)).toBe("Cada 3 meses");
    expect(recurringFrequencyLabel("annual", tr)).toBe("Anual");
    expect(recurringStatusLabel("detected", tr)).toBe("Detectado");
    expect(recurringStatusLabel("confirmed", tr)).toBe("Confirmado");
    expect(recurringStatusLabel("muted", tr)).toBe("Silenciada");
    expect(recurringPriceTrendLabel({ price_changed: true, price_trend: "increase" }, tr)).toBe(
      "Precio subido",
    );
    expect(recurringPriceTrendLabel({ price_changed: true, price_trend: "decrease" }, tr)).toBe(
      "Precio bajado",
    );
    expect(recurringPriceTrendLabel({ price_changed: false, price_trend: "stable" }, tr)).toBeNull();
    expect(recurringOccurrencesText(3, tr)).toBe("3 ocurrencias");
    expect(recurringSourceLabel({ source: "marked" }, tr)).toBe("Marcado");
    expect(recurringSourceLabel({ source: "detected" }, tr)).toBe("Detectado");
  });

  it("marks only a single-occurrence marked series as estimated", () => {
    expect(recurringIsEstimated({ source: "marked", occurrence_count: 1 })).toBe(true);
    expect(recurringIsEstimated({ source: "marked", occurrence_count: 2 })).toBe(false);
    expect(recurringIsEstimated({ source: "detected", occurrence_count: 2 })).toBe(false);
  });
});
