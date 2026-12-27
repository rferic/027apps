import { describe, expect, it } from "vitest";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { formatMoney } from "./format";
import {
  activeModulesLabel,
  filterModuleRows,
  moduleStatus,
  modulesWithStatus,
  normalizeSearch,
} from "./module-status";
import type { AppModule, AppWidget } from "./types";

const tr = pwaTranslator("es");

function module(key: string, name: string, overrides: Partial<AppModule> = {}): AppModule {
  return {
    key,
    name,
    version: "1.0.0",
    state: "active",
    actions: [],
    color: "emerald",
    iconSvg: null,
    ...overrides,
  };
}

function widget(key: string, moduleKey: string, data: AppWidget["data"]): AppWidget {
  return { key, moduleKey, title: key, icon: "box", order: 0, type: "summary", data };
}

describe("moduleStatus", () => {
  it("summarizes OweNo with its active groups", () => {
    const owe = module("owe-no", "OweNo");
    const status = moduleStatus(
      owe,
      [widget("owe-no.summary", "owe-no", { value: "3", label: "groups", detail: null })],
      { locale: "es", tr },
    );

    expect(status).toEqual({ text: "3 grupos", badge: null, urgent: false, news: false });
  });

  it("summarizes NotNow with open tasks, a counter and news", () => {
    const todo = module("todo", "NotNow");
    const four = moduleStatus(
      todo,
      [widget("todo.my_tasks", "todo", { value: "4", label: "Your tasks", detail: "With a date" })],
      { locale: "es", tr },
    );
    const one = moduleStatus(
      todo,
      [widget("todo.my_tasks", "todo", { value: "1", label: "Your tasks", detail: "No due dates" })],
      { locale: "es", tr },
    );
    const none = moduleStatus(
      todo,
      [widget("todo.my_tasks", "todo", { value: "0", label: "Your tasks", detail: "Nothing pending" })],
      { locale: "es", tr },
    );

    expect(four).toEqual({ text: "4 tareas abiertas", badge: "4", urgent: false, news: true });
    expect(one.text).toBe("1 tarea abierta");
    expect(one.badge).toBe("1");
    expect(none).toEqual({ text: "Nada pendiente", badge: null, urgent: false, news: false });
  });

  it("summarizes Finances with the formatted month spending", () => {
    const finances = module("finances", "Finanzas");
    const status = moduleStatus(
      finances,
      [
        widget("finances.summary", "finances", {
          value: "124000",
          label: "EUR",
          detail: "1",
          currency: "EUR",
          amountMinor: 124000,
        }),
      ],
      { locale: "es", tr },
    );

    expect(status.text).toBe(`${formatMoney(124000, "EUR", "es")} · Gasto del mes`);
    expect(status.news).toBe(false);
  });

  it("summarizes Dates with the next event, translating the module key and params", () => {
    const dates = module("dates", "Fechas");
    const translations = new Map([
      [
        "dates",
        {
          "Next: {title}": "Próximo: {title}",
          "No upcoming events.": "No hay próximos eventos.",
        },
      ],
    ]);
    const next = moduleStatus(
      dates,
      [
        widget("dates.next", "dates", {
          value: "2",
          label: "Days to next event",
          detail: "{title}",
          params: { title: "Dentista" },
        }),
      ],
      { locale: "es", tr, translations },
    );
    const none = moduleStatus(
      dates,
      [widget("dates.next", "dates", { value: "0", label: "Days to next event", detail: null })],
      { locale: "es", tr, translations },
    );

    expect(next.text).toBe("Próximo: Dentista");
    expect(next.news).toBe(false);
    expect(none.text).toBe("No hay próximos eventos.");
  });

  it("summarizes Papers with its renewal, days left and urgency", () => {
    const papers = module("papers", "Papeles");
    const translations = new Map([
      [
        "papers",
        {
          "Next renewal": "Próxima renovación",
          "No expiry date": "Sin vencimiento",
          "Identity card": "DNI",
        },
      ],
    ]);
    const soon = moduleStatus(
      papers,
      [widget("papers.summary", "papers", { value: "12", label: "Next renewal", detail: "Identity card" })],
      { locale: "es", tr, translations },
    );
    const later = moduleStatus(
      papers,
      [widget("papers.summary", "papers", { value: "45", label: "Next renewal", detail: "Identity card" })],
      { locale: "es", tr, translations },
    );
    const never = moduleStatus(
      papers,
      [widget("papers.summary", "papers", { value: "0", label: "No expiry date", detail: null })],
      { locale: "es", tr, translations },
    );

    expect(soon).toEqual({
      text: "Próxima renovación: DNI · 12 días",
      badge: null,
      urgent: true,
      news: true,
    });
    expect(later.text).toBe("Próxima renovación: DNI · 45 días");
    expect(later.urgent).toBe(false);
    expect(later.news).toBe(false);
    expect(never.text).toBe("Sin vencimiento");
  });

  it("falls back to the widget's own detail or label for a module without bespoke copy", () => {
    const notes = module("notes", "Notes");
    const status = moduleStatus(
      notes,
      [
        widget("notes.summary", "notes", {
          value: "2",
          label: "Notes",
          detail: "Two notes waiting",
          count: 2,
        }),
      ],
      { locale: "es", tr },
    );

    expect(status.text).toBe("Two notes waiting");
    expect(status.news).toBe(true);
  });

  it("returns an empty status when the module has no widget data", () => {
    const status = moduleStatus(module("todo", "NotNow"), [], { locale: "es", tr });

    expect(status).toEqual({ text: null, badge: null, urgent: false, news: false });
  });
});

describe("activeModulesLabel", () => {
  it("uses the singular, plural and none forms", () => {
    expect(activeModulesLabel(0, tr)).toBe("Sin módulos activos");
    expect(activeModulesLabel(1, tr)).toBe("1 módulo activo");
    expect(activeModulesLabel(8, tr)).toBe("8 módulos activos");
  });
});

describe("filterModuleRows", () => {
  const modules = [
    module("owe-no", "OweNo"),
    module("todo", "NotNow"),
    module("finances", "Finanzas"),
    module("dates", "Fechas"),
    module("papers", "Papeles"),
  ];
  const widgets = [
    widget("owe-no.summary", "owe-no", { value: "3", label: "groups", detail: null }),
    widget("todo.my_tasks", "todo", { value: "4", label: null, detail: "With a date" }),
    widget("finances.summary", "finances", {
      value: "1000",
      label: "EUR",
      detail: "0",
      currency: "EUR",
      amountMinor: 1000,
    }),
    widget("dates.next", "dates", { value: "0", label: null, detail: null }),
    widget("papers.summary", "papers", { value: "12", label: "Next renewal", detail: "Passport" }),
  ];
  const rows = modulesWithStatus(modules, widgets, {
    locale: "es",
    tr,
    translations: new Map([
      ["papers", { "Next renewal": "Próxima renovación", "No expiry date": "Sin vencimiento" }],
    ]),
  });

  it("normalizes case and accents", () => {
    expect(normalizeSearch("  Papeles  ")).toBe("papeles");
    expect(normalizeSearch("Días")).toBe("dias");
  });

  it("filters by name without reordering", () => {
    const result = filterModuleRows(rows, "papel", false);
    expect(result.map((row) => row.module.key)).toEqual(["papers"]);
    expect(filterModuleRows(rows, "a", false).map((row) => row.module.key)).toEqual([
      "todo",
      "finances",
      "dates",
      "papers",
    ]);
  });

  it("filters by visible status text", () => {
    const tareas = filterModuleRows(rows, "tareas", false);
    expect(tareas.map((row) => row.module.key)).toEqual(["todo"]);
    const renovacion = filterModuleRows(rows, "renovación", false);
    expect(renovacion.map((row) => row.module.key)).toEqual(["papers"]);
  });

  it("combines the news chip with the query and keeps panel order", () => {
    const news = filterModuleRows(rows, "", true);
    expect(news.map((row) => row.module.key)).toEqual(["todo", "papers"]);
    const combined = filterModuleRows(rows, "papel", true);
    expect(combined.map((row) => row.module.key)).toEqual(["papers"]);
    expect(filterModuleRows(rows, "no existe", true)).toEqual([]);
  });

  it("returns every row in panel order with an empty query and no chip", () => {
    expect(filterModuleRows(rows, "   ", false).map((row) => row.module.key)).toEqual([
      "owe-no",
      "todo",
      "finances",
      "dates",
      "papers",
    ]);
  });
});
