import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppModule, AppWidget, Translator } from "@/lib/app/types";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import { formatMoney } from "@/lib/app/format";
import { WidgetCards } from "./widget-cards";

/**
 * The server sends an English key in `detail` (`packages/todo/sql/003-widgets.sql`),
 * never a sentence. A key the app knows must be translated; anything else must
 * pass through untouched instead of being swallowed.
 */
const SPANISH: Record<string, string> = {
  "Nothing pending": "Nada pendiente",
  "No due dates": "Sin fecha",
  "With a date": "Con fecha",
  WIDGET: "WIDGET",
  task: "tarea",
  tasks: "tareas",
};

const tr: Translator = (text, params) => {
  const resolved = SPANISH[text] ?? text;
  if (!params) return resolved;
  return resolved.replace(/\{([^{}]+)\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]),
  );
};

function todoWidget(detail: string, value = "6"): AppWidget {
  return {
    key: "todo-mine",
    moduleKey: "todo",
    title: "NotNow",
    data: { value, label: "Your tasks", detail },
  } as AppWidget;
}

function oweWidget(): AppWidget {
  return {
    key: "owe-no.summary",
    moduleKey: "owe-no",
    title: "Your groups",
    data: { value: "4", label: "groups", detail: null },
  } as AppWidget;
}

const OWE_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="7"/></svg>';

function oweModule(overrides: Partial<AppModule> = {}): AppModule {
  return {
    key: "owe-no",
    name: "OweNo",
    version: "1.4.0",
    state: "active",
    actions: [],
    color: "emerald",
    iconSvg: OWE_ICON,
    ...overrides,
  };
}

function render(detail: string, value = "6"): string {
  return renderToStaticMarkup(
    <WidgetCards
      widgets={[todoWidget(detail, value)]}
      modules={new Map<string, AppModule>()}
      tr={tr}
      locale="en"
      oweHome={null}
    />,
  );
}

function renderOwe(appModule: AppModule | undefined): string {
  return renderToStaticMarkup(
    <WidgetCards
      widgets={[oweWidget()]}
      modules={new Map(appModule ? [[appModule.key, appModule]] : [])}
      tr={tr}
      locale="en"
      oweHome={null}
    />,
  );
}

describe("WidgetCards", () => {
  it("translates the pending-detail key the server sends", () => {
    // `value` is not 0, so the detail comes from the server's English key.
    expect(render("Nothing pending")).toContain("Nada pendiente");
    expect(render("With a date")).toContain("Con fecha");
  });

  it("names the pending tasks without a date instead of saying nothing is pending", () => {
    // Backlog entry 2: six pending tasks with no due date used to read
    // "Nothing pending", contradicting the number above it.
    const html = render("No due dates", "6");

    expect(html).toContain("Sin fecha");
    expect(html).not.toContain("Nada pendiente");
  });

  it("translates the zero-pending shortcut too", () => {
    expect(render("With a date", "0")).toContain("Nada pendiente");
  });

  it("leaves a detail the app does not know untouched", () => {
    expect(render("Three are yours")).toContain("Three are yours");
  });

  it("translates a module widget with its locales and interpolates its params", () => {
    const datesWidget: AppWidget = {
      key: "dates.next",
      type: "summary",
      moduleKey: "dates",
      title: "Days to next event",
      icon: "calendar",
      order: 20,
      data: {
        value: "3",
        label: "Days to next event",
        detail: "{title}",
        params: { title: "Dentist" },
      },
    };
    const datesModule: AppModule = {
      key: "dates",
      name: "Fechas",
      version: "1.2.0",
      state: "active",
      actions: [],
      color: "fuchsia",
      iconSvg: null,
    };
    const messages = new Map<string, Record<string, string>>([
      [
        "dates",
        {
          "Days to next event": "Días hasta el próximo evento",
          "{title}": "{title}",
        },
      ],
    ]);

    const html = renderToStaticMarkup(
      <WidgetCards
        widgets={[datesWidget]}
        modules={new Map([["dates", datesModule]])}
        tr={tr}
        locale="es"
        oweHome={null}
        translations={messages}
      />,
    );

    expect(html).toContain("Fechas");
    expect(html).toContain("Días hasta el próximo evento");
    expect(html).toContain("Dentist");
    expect(html).not.toContain("{title}");
  });

  it("renders the Routines widgets with the module locales and links to /app/routines", () => {
    const widgets: AppWidget[] = [
      {
        key: "routines.next_app",
        type: "summary",
        moduleKey: "routines",
        title: "Next routine",
        icon: "clock",
        order: 25,
        data: { value: "15", label: "Next routine", detail: "{title}", params: { title: "Vitamin D" } },
      },
      {
        key: "routines.today_app",
        type: "summary",
        moduleKey: "routines",
        title: "Pending today",
        icon: "check",
        order: 26,
        data: { value: "3", label: "Pending today", detail: "Next: {title}", params: { title: "Laundry" } },
      },
    ];
    const routinesModule: AppModule = {
      key: "routines",
      name: "Routines",
      version: "1.0.0",
      state: "active",
      actions: [],
      color: "amber",
      iconSvg: null,
    };
    const translations = new Map<string, Record<string, string>>([
      [
        "routines",
        {
          "Next routine": "Próxima rutina",
          "Pending today": "Pendientes de hoy",
          "Next: {title}": "Próxima: {title}",
        },
      ],
    ]);
    const html = renderToStaticMarkup(
      <WidgetCards
        widgets={widgets}
        modules={new Map([["routines", routinesModule]])}
        tr={tr}
        locale="es"
        oweHome={null}
        translations={translations}
      />,
    );
    expect(html).toContain('href="/app/routines"');
    expect(html).toContain("Próxima rutina");
    expect(html).toContain("Pendientes de hoy");
    expect(html).toContain("Próxima: Laundry");
    expect(html).toContain("Vitamin D");
  });

  it("translates the papers renewal widget and its category label with the module locales", () => {
    const papersWidget: AppWidget = {
      key: "papers.summary",
      type: "summary",
      moduleKey: "papers",
      title: "Next renewal",
      icon: "file",
      order: 40,
      data: { value: "4", label: "Next renewal", detail: "Passport" },
    };
    const papersModule: AppModule = {
      key: "papers",
      name: "Papeles",
      version: "1.5.0",
      state: "active",
      actions: [],
      color: "cyan",
      iconSvg: null,
    };
    const messages = new Map<string, Record<string, string>>([
      [
        "papers",
        {
          "Next renewal": "Próxima renovación",
          "No expiry date": "Sin vencimiento",
          Passport: "Pasaporte",
        },
      ],
    ]);

    const html = renderToStaticMarkup(
      <WidgetCards
        widgets={[papersWidget]}
        modules={new Map([["papers", papersModule]])}
        tr={tr}
        locale="es"
        oweHome={null}
        translations={messages}
      />,
    );

    expect(html).toContain("Papeles");
    expect(html).toContain("Próxima renovación");
    expect(html).toContain("Pasaporte");
    expect(html).not.toContain(">Next renewal<");
    expect(html).not.toContain(">Passport<");
  });

  it("shows the renewal quantity with its day unit and hides the misleading zero", () => {
    const papersModule: AppModule = {
      key: "papers",
      name: "Papers",
      version: "1.5.0",
      state: "active",
      actions: [],
      color: "cyan",
      iconSvg: null,
    };
    const messages = new Map<string, Record<string, string>>([
      [
        "papers",
        {
          "Next renewal": "Next renewal",
          "No expiry date": "No expiry date",
          Passport: "Passport",
        },
      ],
    ]);
    const withDays = renderToStaticMarkup(
      <WidgetCards
        widgets={[
          {
            key: "papers.summary",
            type: "summary",
            moduleKey: "papers",
            title: "Next renewal",
            icon: "file",
            order: 40,
            data: { value: "1", label: "Next renewal", detail: "Passport" },
          } as AppWidget,
        ]}
        modules={new Map([["papers", papersModule]])}
        tr={tr}
        locale="en"
        oweHome={null}
        translations={messages}
      />,
    );
    expect(withDays).toContain("1 day");
    expect(withDays).toContain("Passport");

    const empty = renderToStaticMarkup(
      <WidgetCards
        widgets={[
          {
            key: "papers.summary",
            type: "summary",
            moduleKey: "papers",
            title: "Next renewal",
            icon: "file",
            order: 40,
            data: { value: "0", label: "No expiry date", detail: null },
          } as AppWidget,
        ]}
        modules={new Map([["papers", papersModule]])}
        tr={tr}
        locale="en"
        oweHome={null}
        translations={messages}
      />,
    );
    expect(empty).toContain("No expiry date");
    expect(empty).not.toContain('<span class="app-widget-value">0</span>');
  });

  it("paints the module's own icon on the card instead of its initial", () => {
    const html = renderOwe(oweModule());

    expect(html).toContain("data:image/svg+xml");
    expect(html).toContain("app-mod-glyph");
    expect(html).not.toContain(">€<");
  });

  it("falls back to the euro when the module ships no icon", () => {
    const html = renderOwe(oweModule({ iconSvg: null }));

    expect(html).not.toContain("data:image/svg+xml");
    expect(html).toContain(">€<");
  });

  it("keeps the widget's own letter when its module is not in the catalogue", () => {
    expect(renderOwe(undefined)).toContain(">€<");
  });

  it("paints the module's own icon and branding tone on the OweNo home card", () => {
    const html = renderToStaticMarkup(
      <WidgetCards
        widgets={[oweWidget()]}
        modules={new Map([["owe-no", oweModule()]])}
        tr={tr}
        locale="en"
        oweHome={{ totals: [], groups: [], last: null }}
      />,
    );

    expect(html).toContain("data:image/svg+xml");
    expect(html).toContain("app-mod-glyph");
    expect(html).toContain("--tile-tone:var(--module-emerald, currentColor)");
    expect(html).not.toContain(">€<");
  });

  it("falls back to the euro on the OweNo card when the module ships no icon", () => {
    const html = renderToStaticMarkup(
      <WidgetCards
        widgets={[oweWidget()]}
        modules={new Map([["owe-no", oweModule({ iconSvg: null })]])}
        tr={tr}
        locale="en"
        oweHome={{ totals: [], groups: [], last: null }}
      />,
    );

    expect(html).not.toContain("data:image/svg+xml");
    expect(html).toContain(">€<");
  });

  it("paints the instance's module name on the OweNo card", () => {
    const html = renderToStaticMarkup(
      <WidgetCards
        widgets={[oweWidget()]}
        modules={new Map([["owe-no", oweModule({ name: "Los gastos" })]])}
        tr={tr}
        locale="en"
        oweHome={{ totals: [], groups: [], last: null }}
      />,
    );

    expect(html).toContain(">Los gastos</a>");
    expect(html).not.toContain(">OweNo</a>");
  });

  it("formats the Finances home widget money and labels its import count", () => {
    const widget: AppWidget = {
      key: "finances.summary",
      moduleKey: "finances",
      title: "Spending",
      icon: "wallet",
      type: "summary",
      order: 10,
      data: {
        value: "123450",
        label: "EUR",
        detail: "3",
        currency: "EUR",
        amountMinor: 123450,
        count: 3,
      },
    };
    const html = renderToStaticMarkup(
      <WidgetCards
        widgets={[widget]}
        modules={new Map([["finances", { ...oweModule(), key: "finances", name: "Finances" }]])}
        tr={tr}
        locale="en"
        oweHome={null}
        catalogue={localizedCatalogue("en")}
      />,
    );
    expect(html).toContain(formatMoney(123450, "EUR", "en"));
    expect(html).toContain("Spent this month");
    expect(html).toContain("3 imports this month");
    expect(html).not.toContain(">123450<");
  });
});
