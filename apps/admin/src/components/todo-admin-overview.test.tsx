import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";

vi.mock("@027apps/todo/domain/panel.js", () => ({
  PANEL_TASKS_PER_PAGE: 20,
  panelOverview: async () => ({
    groups: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Casa",
        kind: "group",
        ownerName: "Ana Demo",
        memberCount: 2,
        pending: 1,
        done: 1,
        powerEnabled: true,
        powerPeriod: "monthly",
        seasonNumber: 1,
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Personal",
        kind: "personal",
        ownerName: "Ana Demo",
        memberCount: 1,
        pending: 0,
        done: 0,
        powerEnabled: false,
        powerPeriod: "infinite",
        seasonNumber: 1,
      },
    ],
    pending: 1,
    done: 1,
    withPower: 1,
  }),
  panelTasks: async () => ({
    total: 2,
    page: 1,
    perPage: 20,
    tasks: [
      {
        id: "t1",
        groupId: "11111111-1111-4111-8111-111111111111",
        groupName: "Casa",
        title: "Comprar para la semana",
        state: "pending",
        assigneeName: "",
        recurrence: "none",
        dueOn: null,
        periodStart: null,
        periodEnd: null,
      },
      {
        id: "t2",
        groupId: "11111111-1111-4111-8111-111111111111",
        groupName: "Casa",
        title: "Pagar la comunidad",
        state: "done",
        assigneeName: "Luis Demo",
        recurrence: "none",
        dueOn: null,
        periodStart: null,
        periodEnd: null,
      },
    ],
  }),
}));

const MESSAGES = new URL("../../../../packages/todo/locales/es.json", import.meta.url);

async function spanish() {
  return JSON.parse(await readFile(MESSAGES, "utf8")) as Record<string, string>;
}

function context(
  messages: Record<string, string>,
  searchParams: Record<string, string | string[] | undefined> = {},
): ModulePageContext {
  return {
    moduleKey: "todo",
    caller: { kind: "session", userId: "u1", role: "admin" },
    db: { query: async () => ({ rows: [] }) },
    locale: "es",
    messages,
    searchParams,
  };
}

async function renderOverview(
  searchParams: Record<string, string | string[] | undefined> = {},
): Promise<string> {
  const { default: TodoOverview } = await import("@027apps/todo/admin/overview/page");
  return renderToStaticMarkup(
    await TodoOverview({ context: context(await spanish(), searchParams), actions: { remove: async () => {} } }),
  );
}

describe("notnow admin overview", () => {
  it("renders in the panel locale on the panel surface", async () => {
    const html = await renderOverview();
    // Module pages translate with the module's own locale, never the English key.
    expect(html).toContain("Grupos");
    expect(html).toContain("Pendientes");
    expect(html).toContain("Tareas");
    expect(html).not.toContain("No groups yet.");
    // Every block sits on a card: stat cards and the two list surfaces.
    expect(html.match(/rounded-card border border-border bg-surface p-3/g)).toHaveLength(4);
    expect(html.match(/rounded-card border border-border bg-surface p-4/g)).toHaveLength(2);
    // No bare radius from the old layout.
    expect(html).not.toContain("rounded-lg");
  });

  it("keeps the filter, the task list and the delete form", async () => {
    const all = await renderOverview();
    expect(all).toContain("Comprar para la semana");
    expect(all).toContain("Libre");
    expect(all).toContain('href="/panel/todo?group=11111111-1111-4111-8111-111111111111"');
    // One delete form: only the pending task offers it.
    expect(all.match(/<form/g)).toHaveLength(1);
    expect(all).toContain('name="task" value="t1"');
    expect(all).not.toContain('name="task" value="t2"');

    const filtered = await renderOverview({ group: "11111111-1111-4111-8111-111111111111" });
    expect(filtered).toContain("Todos los grupos");
    expect(filtered).toContain('href="/panel/todo"');
    expect(filtered.match(/<form/g)).toHaveLength(1);
  });
});
