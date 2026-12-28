import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const loadDashboardMock = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/panel-guard", () => ({
  requirePanel: (min: string) => requirePanelMock(min),
}));

vi.mock("@/lib/panel-i18n", () => ({
  loadPanelMessages: async () => ({}),
}));

vi.mock("@/lib/panel-dashboard", () => ({
  loadPanelDashboard: () => loadDashboardMock(),
}));

const loadModuleWidgetsMock = vi.fn(async () => ({ ok: true, widgets: [] }));

vi.mock("@/lib/panel-modules", () => ({
  loadModuleWidgets: () => loadModuleWidgetsMock(),
}));

vi.mock("@/lib/module-messages", () => ({
  loadModuleMessages: async () => ({
    Groups: "Grupos",
    groups: "grupos",
    "{members} members": "{members} miembros",
    "Upcoming events": "Próximos eventos",
    "Next: {title}": "Próximo: {title}",
    "Next renewal": "Próxima renovación",
    "Renewals in window": "Renovaciones en ventana",
    "No expiry date": "Sin vencimiento",
    "In progress {in_progress} · Expired {expired}":
      "En trámite {in_progress} · Vencidos {expired}",
    Passport: "Pasaporte",
    "Next routine": "Próxima rutina",
    "Pending today": "Pendientes de hoy",
  }),
}));

vi.mock("@/lib/module-manifests", () => ({
  loadModuleManifest: async (key: string) => ({
    key,
    name: "OweNo",
    branding: { color: "teal" },
  }),
}));

vi.mock("@/app/(auth)/actions", () => ({
  signOutAction: "sign-out",
}));

import DashboardPage, { instant } from "./page";

const READY = {
  ok: true as const,
  health: { status: "ok" as const, reasons: [] },
  setupIncomplete: false,
  kpis: {
    members: 5,
    activeMembers: 4,
    pendingInvitations: 2,
    activeModules: 3,
    totalModules: 7,
    categories: 6,
  },
  modules: [
    { key: "expenses", name: "Expenses", state: "active", isPublic: true },
    { key: "notes", name: "Notes", state: "disabled", isPublic: false },
  ],
};

beforeEach(() => {
  requirePanelMock.mockReset();
  requirePanelMock.mockResolvedValue({
    user: { id: "u1", email: "admin@example.com", displayName: "Admin", role: "admin" },
  });
  loadDashboardMock.mockReset();
  loadDashboardMock.mockResolvedValue(READY);
});

describe("DashboardPage", () => {
  it("opts the segment out of the static shell (the layout opt-out is not inherited)", () => {
    expect(instant).toBe(false);
  });

  it("leads with the ready state, the four KPIs and the module cards", async () => {
    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Everything is ready.");
    expect(html).toContain("Active members");
    expect(html).toContain("Pending invitations");
    expect(html).toContain("Active modules");
    expect(html).toContain("Categories");
    expect(html).toContain(">4<");
    expect(html).toContain(">2<");
    expect(html).toContain(">3<");
    expect(html).toContain(">6<");
    expect(html).toContain("Expenses");
    expect(html).toContain("Notes");
    expect(html).toContain('href="/panel/modules"');
    expect(html).not.toContain("Setup is incomplete.");
    expect(html).not.toContain("The service is degraded.");
  });

  it("shows the incomplete setup headline and the link to the wizard", async () => {
    loadDashboardMock.mockResolvedValue({ ...READY, setupIncomplete: true });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Setup is incomplete.");
    expect(html).toContain('href="/setup"');
    expect(html).toContain("Finish setup");
    expect(html).not.toContain("Everything is ready.");
  });

  it("keeps the setup headline and the degraded banner at the same time", async () => {
    loadDashboardMock.mockResolvedValue({
      ...READY,
      setupIncomplete: true,
      health: { status: "degraded", reasons: ["database_unreachable"] },
    });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain('<h1 class="text-base font-bold">Setup is incomplete.</h1>');
    expect(html).not.toContain("The service is degraded.");
    expect(html).toContain("What needs attention");
    expect(html).toContain("The database is unreachable.");
  });

  it("shows the degraded banner with readable reasons", async () => {
    loadDashboardMock.mockResolvedValue({
      ...READY,
      health: { status: "degraded", reasons: ["database_unreachable"] },
    });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("The service is degraded.");
    expect(html).toContain("The database is unreachable.");
    expect(html).not.toContain("database_unreachable");
  });

  it("maps a partially configured Google Calendar client to a readable reason", async () => {
    loadDashboardMock.mockResolvedValue({
      ...READY,
      health: { status: "degraded", reasons: ["google_oauth_client_partial"] },
    });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("The service is degraded.");
    expect(html).toContain(
      "Google Calendar is only partially configured: the OAuth client ID or secret is missing.",
    );
    expect(html).not.toContain("google_oauth_client_partial");
  });

  it("shows the error state with the request id and a retry link", async () => {
    loadDashboardMock.mockResolvedValue({ ok: false, code: "internal", requestId: "req-123" });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain('<h1 class="text-sm font-semibold text-destructive">');
    expect(html).toContain("We couldn&#x27;t load the dashboard.");
    expect(html).toContain("Something went wrong on the server.");
    expect(html).toContain("req-123");
    expect(html).toContain('href="/panel"');
    expect(html).toContain("Try again");
    expect(html).not.toContain("Active members");
  });

  it("keeps an unknown error code as translated detail", async () => {
    loadDashboardMock.mockResolvedValue({ ok: false, code: "teapot", requestId: "req-418" });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Unexpected error: teapot");
    expect(html).not.toContain(">teapot<");
  });

  it("renders the generic 403 when the role is denied", async () => {
    requirePanelMock.mockResolvedValue({
      denied: true,
      user: { id: "u1", email: "user@example.com", displayName: "User", role: "user" },
    });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("You do not have access to this page.");
    expect(html).toContain("Log out");
    expect(loadDashboardMock).not.toHaveBeenCalled();
  });

  it("shows the module empty state instead of empty cards", async () => {
    loadDashboardMock.mockResolvedValue({ ...READY, modules: [] });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("No modules are installed yet.");
    expect(html).toContain("Install a module to make its features available to the instance.");
    expect(html).toContain('href="/panel/modules"');
    expect(html).toContain("Install a module");
    expect(html).not.toContain("Expenses");
    expect(html).toContain("Active members");
  });

  it("labels the installed module state explicitly", async () => {
    loadDashboardMock.mockResolvedValue({
      ...READY,
      modules: [{ key: "expenses", name: "Expenses", state: "installed", isPublic: true }],
    });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain(">Installed<");
    expect(html).not.toContain(">Unknown<");
  });

  it("never labels an unknown module state as installed", async () => {
    loadDashboardMock.mockResolvedValue({
      ...READY,
      modules: [{ key: "expenses", name: "Expenses", state: "installing", isPublic: true }],
    });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Unknown");
    expect(html).not.toContain(">Installed<");
  });

  it("replaces the four zeros with a next-step block when there is nothing yet", async () => {
    loadDashboardMock.mockResolvedValue({
      ...READY,
      kpis: {
        members: 0,
        activeMembers: 0,
        pendingInvitations: 0,
        activeModules: 0,
        totalModules: 0,
        categories: 0,
      },
      modules: [],
    });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("No members or modules yet.");
    expect(html).toContain("Invite members or install a module to get started.");
    expect(html).toContain('href="/panel/invitations"');
    expect(html).not.toContain("Active members");
  });

  it("keeps the KPIs when a category or an invitation already exists", async () => {
    loadDashboardMock.mockResolvedValue({
      ...READY,
      kpis: {
        members: 0,
        activeMembers: 0,
        pendingInvitations: 1,
        activeModules: 0,
        totalModules: 0,
        categories: 0,
      },
      modules: [],
    });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).not.toContain("No members or modules yet.");
    expect(html).toContain("Active members");
    expect(html).toContain(">1<");
  });

  it("translates, brands and links every module widget", async () => {
    loadModuleWidgetsMock.mockResolvedValueOnce({
      ok: true,
      widgets: [
        {
          key: "owe-no.groups",
          type: "metric",
          surface: "panel",
          title: "Groups",
          icon: "wallet",
          order: 80,
          module_key: "owe-no",
          data: { value: 3, label: "groups", detail: "{members} members", params: { members: 7 } },
        },
      ],
    } as never);

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Grupos");
    expect(html).toContain("3");
    expect(html).toContain("7 miembros");
    expect(html).toContain('href="/panel/owe-no"');
    expect(html).toContain("url(/panel/modules/owe-no/icon)");
  });

  it("translates the dates widget with its module locales and params", async () => {
    loadModuleWidgetsMock.mockResolvedValueOnce({
      ok: true,
      widgets: [
        {
          key: "dates.upcoming",
          type: "summary",
          surface: "panel",
          title: "Upcoming events",
          icon: "calendar",
          order: 20,
          module_key: "dates",
          data: {
            value: 2,
            label: "Upcoming events",
            detail: "Next: {title}",
            params: { title: "Dentist" },
          },
        },
      ],
    } as never);

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Próximos eventos");
    expect(html).toContain("Próximo: Dentist");
    expect(html).not.toContain("Next: {title}");
    expect(html).toContain('href="/panel/dates"');
  });

  it("renders the Routines widgets with their module locales and links to /panel/routines", async () => {
    loadModuleWidgetsMock.mockResolvedValueOnce({
      ok: true,
      widgets: [
        {
          key: "routines.next",
          type: "summary",
          surface: "panel",
          title: "Next routine",
          icon: "clock",
          order: 25,
          module_key: "routines",
          data: { value: 15, label: "Next routine", detail: "{title}", params: { title: "Vitamin D" } },
        },
        {
          key: "routines.pending",
          type: "metric",
          surface: "panel",
          title: "Pending today",
          icon: "check",
          order: 26,
          module_key: "routines",
          data: { value: 3, label: "Pending today", detail: "Next: {title}", params: { title: "Laundry" } },
        },
      ],
    } as never);

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain('href="/panel/routines"');
    expect(html).toContain("Próxima rutina");
    expect(html).toContain("Pendientes de hoy");
    expect(html).toContain("Laundry");
    expect(html).toContain("Vitamin D");
  });

  it("translates the papers widgets and their category labels with the module locales", async () => {
    loadModuleWidgetsMock.mockResolvedValueOnce({
      ok: true,
      widgets: [
        {
          key: "papers.summary",
          type: "summary",
          surface: "app",
          title: "Next renewal",
          icon: "file",
          order: 40,
          module_key: "papers",
          data: { value: 4, label: "Next renewal", detail: "Passport" },
        },
        {
          key: "papers.metric",
          type: "metric",
          surface: "panel",
          title: "Renewals in window",
          icon: "file",
          order: 95,
          module_key: "papers",
          data: {
            value: 2,
            label: "Renewals in window",
            detail: "In progress {in_progress} · Expired {expired}",
            params: { in_progress: 1, expired: 1 },
          },
        },
      ],
    } as never);

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Próxima renovación");
    expect(html).toContain("Pasaporte");
    expect(html).toContain("Renovaciones en ventana");
    expect(html).toContain("En trámite 1 · Vencidos 1");
    expect(html).not.toContain("Next renewal");
    expect(html).not.toContain("Passport");
    expect(html).not.toContain("Renewals in window");
  });
});
