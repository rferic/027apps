import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppModule, AppWidget, Translator } from "@/lib/app/types";
import { WidgetCards } from "./widget-cards";

/**
 * The server sends an English key in `detail` (`packages/todo/sql/003-widgets.sql`),
 * never a sentence. A key the app knows must be translated; anything else must
 * pass through untouched instead of being swallowed.
 */
const SPANISH: Record<string, string> = {
  "Nothing pending": "Nada pendiente",
  "With a date": "Con fecha",
  WIDGET: "WIDGET",
  task: "tarea",
  tasks: "tareas",
};

const tr: Translator = (text) => SPANISH[text] ?? text;

function todoWidget(detail: string, value = "6"): AppWidget {
  return {
    key: "todo-mine",
    moduleKey: "todo",
    title: "NotNow",
    data: { value, label: "Your tasks", detail },
  } as AppWidget;
}

function render(detail: string, value = "6"): string {
  return renderToStaticMarkup(
    <WidgetCards
      widgets={[todoWidget(detail, value)]}
      modules={new Map<string, AppModule>()}
      tr={tr}
    />,
  );
}

describe("WidgetCards", () => {
  it("translates the pending-detail key the server sends", () => {
    // `value` is not 0, so the detail comes from the server's English key.
    expect(render("Nothing pending")).toContain("Nada pendiente");
    expect(render("With a date")).toContain("Con fecha");
  });

  it("translates the zero-pending shortcut too", () => {
    expect(render("With a date", "0")).toContain("Nada pendiente");
  });

  it("leaves a detail the app does not know untouched", () => {
    expect(render("Three are yours")).toContain("Three are yours");
  });
});
