import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type { DocumentDetailResult, DocumentSummary } from "@027apps/papers/service.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";

const service = vi.hoisted(() => ({
  instanceToday: vi.fn(),
  listDocumentSummaries: vi.fn(),
  getDocumentDetail: vi.fn(),
  listRenewalHistory: vi.fn(),
  isDocumentEventLinkAvailable: vi.fn(),
}));

vi.mock("@027apps/papers/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/papers/service.js")>()),
  ...service,
}));

import DocumentsOverview from "@027apps/papers/admin/overview/page";
import DocumentsPanelPage from "@027apps/papers/admin/papers/page";

const USER = "33333333-3333-4333-8333-333333333333";
const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const TODAY = "2026-12-20";
const FORBIDDEN = /event|aviso|alert|notific|recordator|reminder/i;

const MESSAGES = new URL("../../../../../packages/papers/locales/es.json", import.meta.url);

async function spanish(): Promise<Record<string, string>> {
  return JSON.parse(await readFile(MESSAGES, "utf8")) as Record<string, string>;
}

function context(
  messages: Record<string, string>,
  searchParams: Record<string, string | string[] | undefined> = {},
): ModulePageContext {
  return {
    moduleKey: "papers",
    caller: { kind: "session", userId: USER, role: "admin" },
    db: { query: async () => ({ rows: [] }) },
    locale: "es",
    messages,
    searchParams,
  };
}

function visible(html: string): string {
  return html.replace(/<[^>]*>/g, " ");
}

function summary(overrides: Partial<DocumentSummary> & { id: string }): DocumentSummary {
  return {
    category_key: "personal.dni",
    title: null,
    subject: null,
    issuer: null,
    number_last4: null,
    issued_on: null,
    expires_on: null,
    state: "pending",
    archived_at: null,
    renewed_at: null,
    alerts_enabled: false,
    alert_days: [60, 30, 7],
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

const DUE_SOON = summary({
  id: DOCUMENT,
  title: "Pasaporte de Ana",
  subject: "Ana",
  expires_on: "2026-12-25",
  number_last4: "1234",
});
const IN_PROGRESS = summary({
  id: "22222222-2222-4222-8222-222222222222",
  category_key: "vehicle.insurance",
  title: "Seguro del coche",
  subject: "Coche de Ana",
  expires_on: "2027-03-01",
  state: "in_progress",
});
const EXPIRED = summary({
  id: "55555555-5555-4555-8555-555555555555",
  category_key: "home.lease",
  expires_on: "2026-12-10",
});
const NO_EXPIRY = summary({
  id: "66666666-6666-4666-8666-666666666666",
  category_key: "other.other",
});

function detailOf(
  document: DocumentSummary,
  link: DocumentDetailResult["event_link"] = null,
): DocumentDetailResult {
  return { document, event_link: link };
}

beforeEach(() => {
  vi.clearAllMocks();
  service.instanceToday.mockResolvedValue(TODAY);
  service.listDocumentSummaries.mockResolvedValue([DUE_SOON, IN_PROGRESS, EXPIRED, NO_EXPIRY]);
  service.getDocumentDetail.mockResolvedValue(detailOf(DUE_SOON));
  service.listRenewalHistory.mockResolvedValue([
    {
      id: "cycle-1",
      document_id: DOCUMENT,
      expires_before: "2026-12-25",
      expires_after: "2036-12-25",
      started_on: "2026-12-01",
      finished_on: "2026-12-02",
      actor_id: USER,
      number_last4: "1234",
      created_at: "2026-12-01T00:00:00.000Z",
    },
  ]);
  service.isDocumentEventLinkAvailable.mockResolvedValue(false);
});

describe("documents panel overview", () => {
  it("paints the due-soon block and counts in Spanish without naming events or alerts", async () => {
    const html = renderToStaticMarkup(
      await DocumentsOverview({ context: context(await spanish()) }),
    );
    expect(html).toContain("Resumen de papeles");
    expect(html).toContain('data-due-soon="true"');
    expect(html).toContain("Por vencer");
    expect(html).toContain("DNI");
    expect(html).toContain("Pasaporte de Ana");
    expect(html).toContain("Ana");
    expect(html).toContain("Caduca en 5 días");
    expect(html).toContain('data-days-left="5"');
    expect(html).toContain("Los archivos solo se guardan en la app Android");
    expect(html).not.toContain("<input type=\"file\"");
    expect(visible(html)).not.toMatch(FORBIDDEN);

    const start = html.indexOf('data-due-soon="true"');
    const dueSoon = html.slice(start, html.indexOf("</section>", start));
    const anchor = dueSoon.slice(dueSoon.indexOf("<a "), dueSoon.indexOf("</a>") + 4);
    expect(anchor).toContain(`href="/panel/papers/papers?document=${DOCUMENT}"`);
    expect(anchor).toContain("Pasaporte de Ana");
    expect(anchor).toContain("Caduca en 5 días");
  });

  it("lists in-progress and expired documents without a due-soon block when empty", async () => {
    service.listDocumentSummaries.mockResolvedValue([IN_PROGRESS, EXPIRED]);
    const html = renderToStaticMarkup(
      await DocumentsOverview({ context: context(await spanish()) }),
    );
    expect(html).not.toContain('data-due-soon="true"');
    expect(html).toContain("Coche de Ana");
    expect(html).toContain("Seguro de vehículo");
    expect(html).toContain("Caducado hace 10 días");
    expect(visible(html)).not.toMatch(FORBIDDEN);
  });
});

describe("documents panel list", () => {
  it("renders filters by category and group, category order, days_left and masked numbers", async () => {
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { sort: "category" }),
        actions: {},
      }),
    );
    expect(html).toContain('action="/panel/papers/papers"');
    expect(html).toContain('name="category_key"');
    expect(html).toContain('name="group_key"');
    expect(html).toContain('name="sort"');
    expect(html).toContain('href="/panel/papers/papers?group_key=personal&amp;sort=category"');
    expect(html).toContain('href="/panel/papers/papers?category_key=personal.dni&amp;sort=category"');
    expect(html).toContain('data-filter-value="personal"');
    expect(html).toContain('data-filter-value="work"');
    expect(html).toContain('data-filter-value="pets"');
    expect(html).toContain('data-filter-chip="category"');
    expect(html).toContain("Trabajo");
    expect(html).toContain("Nómina");
    expect(html).toContain('data-category-icon="id-card"');
    expect(html).toContain('data-category-color="sky"');
    expect(html).toContain("Orden de categoría");
    expect(html).toContain('href="/panel/papers/papers?new=1"');
    expect(html).toContain('data-document-row="' + DOCUMENT + '"');
    expect(html).toContain("•••• 1234");
    expect(html).not.toContain("12345678Z");
    expect(html).toContain("Caduca en 5 días");
    expect(html).toContain('data-days-left="5"');
    expect(html).toContain("Sin caducidad");
    expect(html).toContain("Los archivos solo se guardan en la app Android");
    expect(html).not.toContain('<input type="file"');
    expect(visible(html)).not.toMatch(FORBIDDEN);

    // Category order: personal categories before vehicle ones, whatever the expiry.
    expect(html.indexOf('data-document-row="' + DOCUMENT + '"')).toBeLessThan(
      html.indexOf('data-document-row="22222222-2222-4222-8222-222222222222"'),
    );
  });

  it("filters by category and group and accepts a category query in Spanish", async () => {
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), {
          category_key: "vehicle.insurance",
          group_key: "vehicle",
          q: "seguro",
        }),
        actions: {},
      }),
    );
    expect(html).toContain("Seguro de vehículo");
    expect(html).not.toContain('data-document-row="' + DOCUMENT + '"');
    expect(html).toContain("Todos los grupos");
  });

  it("opens a document detail from ?document=<id> with category, subject and renewals", async () => {
    service.isDocumentEventLinkAvailable.mockResolvedValue(false);
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: DOCUMENT }),
        actions: {},
      }),
    );
    expect(html).toContain('data-document-detail="true"');
    expect(html).toContain("DNI");
    expect(html).toContain("Personal");
    expect(html).toContain('data-category-icon="id-card"');
    expect(html).toContain('data-category-color="sky"');
    expect(html).toContain("Pasaporte de Ana");
    expect(html).toContain("Ana");
    expect(html).toContain('data-cycle-number="1234"');
    expect(html).toContain("•••• 1234");
    expect(html).toContain("Historial de renovaciones");
    expect(html).toContain("Mostrar número");
    expect(html).toContain("•••• 1234");
    expect(html).not.toContain("12345678Z");
    expect(html).toContain("Los archivos solo se guardan en la app Android");
    expect(html).not.toContain("data-alerts-switch");
    expect(visible(html)).not.toMatch(FORBIDDEN);
  });

  it("paints a new expanded-catalogue category and group on the detail page", async () => {
    service.isDocumentEventLinkAvailable.mockResolvedValue(false);
    service.getDocumentDetail.mockResolvedValue(
      detailOf({
        ...DUE_SOON,
        category_key: "work.payslip",
        title: "Nómina de diciembre",
        subject: "Ana",
      }),
    );
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: DOCUMENT }),
        actions: {},
      }),
    );
    expect(html).toContain("Nómina");
    expect(html).toContain("Trabajo");
    expect(html).toContain('data-category-icon="file-badge"');
    expect(html).toContain('data-category-color="emerald"');
    expect(html).toContain("Nómina de diciembre");
  });

  it("returns a not-found state without throwing for a missing or invalid document", async () => {
    service.getDocumentDetail.mockRejectedValueOnce(
      new DocumentsDomainError("not_found", "Document not found"),
    );
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: DOCUMENT }),
        actions: {},
      }),
    );
    expect(html).toContain("Ese elemento ya no existe.");
    expect(html).toContain("Volver a documentos");

    const invalid = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: "not-a-uuid" }),
        actions: {},
      }),
    );
    expect(invalid).toContain('data-document-filters="true"');
    expect(service.getDocumentDetail).toHaveBeenCalledTimes(1);
  });
});

describe("documents panel create and edit forms", () => {
  it("requires a category and asks nothing about events when the port is unavailable", async () => {
    service.isDocumentEventLinkAvailable.mockResolvedValue(false);
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { new: "1" }),
        actions: {},
      }),
    );
    expect(html).toContain('data-document-form="create"');
    expect(html).toContain("Nuevo documento");
    expect(html).toContain('name="title"');
    expect(html).toContain("Nombre del documento");
    expect(html).toContain("¿De quién o de qué es?");
    expect(html).toContain("¿Quién lo emite?");
    expect(html).toContain("Número o referencia");
    expect(html).toContain("Tarjeta");
    expect(html).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*name="category_key")[^>]*required/);
    expect(html).toContain('data-category-icon="id-card"');
    expect(html).toContain('data-category-icon="shield"');
    expect(html).toContain('data-category-icon="user"');
    expect(html).toContain('data-category-icon="file-badge"');
    expect(html).toContain("Familia e hijos");
    expect(html).toContain("Trabajo");
    expect(html).toContain("Nómina");
    expect(html).toContain("Mascotas");
    expect(html).toContain("Los archivos solo se guardan en la app Android");
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain("data-alerts-switch");
    expect(html).not.toContain('<input type="file"');
    expect(visible(html)).not.toMatch(FORBIDDEN);
  });

  it("keeps alerts hidden on create until a date is entered even when the port is available", async () => {
    service.isDocumentEventLinkAvailable.mockResolvedValue(true);
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { new: "1" }),
        actions: {},
      }),
    );
    expect(html).toContain('name="expires_on"');
    expect(html).not.toContain('data-alerts-switch="true"');
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain('data-alert-days="true"');
    expect(visible(html)).not.toMatch(FORBIDDEN);
  });

  it("shows the alerts switch on edit only with an expiry and an available port", async () => {
    service.isDocumentEventLinkAvailable.mockResolvedValue(true);
    const withExpiry = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { edit: DOCUMENT }),
        actions: {},
      }),
    );
    expect(withExpiry).toContain('data-document-form="edit"');
    expect(withExpiry).toContain("Editar documento");
    expect(withExpiry).toContain('name="alerts_enabled"');
    expect(withExpiry).toContain("Alertas");
    expect(withExpiry).toContain(
      "Activa las alertas para que Fechas te avise antes de la caducidad. Cada día de la lista es un recordatorio.",
    );
    expect(withExpiry).not.toContain('data-alert-days="true"');
    expect(withExpiry).toContain('name="expires_on"');
    expect(withExpiry).toContain('value="2026-12-25"');
    expect(withExpiry).not.toContain('<input type="file"');

    service.getDocumentDetail.mockResolvedValueOnce(detailOf(NO_EXPIRY));
    const withoutExpiry = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { edit: NO_EXPIRY.id }),
        actions: {},
      }),
    );
    expect(withoutExpiry).not.toContain('name="alerts_enabled"');
    expect(visible(withoutExpiry)).not.toMatch(FORBIDDEN);

    service.isDocumentEventLinkAvailable.mockResolvedValue(false);
    service.getDocumentDetail.mockResolvedValueOnce(detailOf(DUE_SOON));
    const unavailable = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { edit: DOCUMENT }),
        actions: {},
      }),
    );
    expect(unavailable).not.toContain('name="alerts_enabled"');
    expect(visible(unavailable)).not.toMatch(FORBIDDEN);
  });
});

describe("documents panel read-only alerts summary on detail", () => {
  it("shows alerts on with reminder chips and no editor when the port is available", async () => {
    service.isDocumentEventLinkAvailable.mockResolvedValue(true);
    service.getDocumentDetail.mockResolvedValue(
      detailOf(
        { ...DUE_SOON, alerts_enabled: true, alert_days: [60, 30, 7] },
        {
          status: "linked",
          synced_expires_on: "2026-12-25",
          last_error: null,
          dismissed_at: null,
          removal_requested_at: null,
        },
      ),
    );
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: DOCUMENT }),
        actions: {},
      }),
    );
    expect(html).toContain('data-alerts-summary="true"');
    expect(html).toContain('data-alerts-state="on"');
    expect(html).toContain("Alertas activadas");
    expect(html).toContain(
      "Activa las alertas para que Fechas te avise antes de la caducidad. Cada día de la lista es un recordatorio.",
    );
    expect(html).toContain("Recordatorios");
    expect(html).toContain('data-alert-reminder="60"');
    expect(html).toContain("60 días antes de caducar");
    expect(html).toContain('data-alert-reminder="30"');
    expect(html).toContain('data-alert-reminder="7"');
    expect(html).toContain('data-link-status="linked"');
    expect(html).toContain("Vinculado a un evento");
    expect(html).not.toContain('data-alerts-switch="true"');
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain('name="alert_days"');
    expect(html).not.toContain('data-alert-days="true"');
    expect(html).not.toContain('type="checkbox"');
  });

  it("shows alerts off without reminder chips or editor controls", async () => {
    service.isDocumentEventLinkAvailable.mockResolvedValue(true);
    service.getDocumentDetail.mockResolvedValue(
      detailOf(DUE_SOON, {
        status: "offered",
        synced_expires_on: null,
        last_error: null,
        dismissed_at: null,
        removal_requested_at: null,
      }),
    );
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: DOCUMENT }),
        actions: {},
      }),
    );
    expect(html).toContain('data-alerts-summary="true"');
    expect(html).toContain('data-alerts-state="off"');
    expect(html).toContain("Alertas desactivadas");
    expect(html).not.toContain('data-alert-reminders="true"');
    expect(html).not.toContain('data-alert-reminder="60"');
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain('data-alert-days="true"');
  });

  it("never paints the alerts summary without an expiry or without the port", async () => {
    service.getDocumentDetail.mockResolvedValueOnce(
      detailOf(NO_EXPIRY, {
        status: "offered",
        synced_expires_on: null,
        last_error: null,
        dismissed_at: null,
        removal_requested_at: null,
      }),
    );
    const noExpiry = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: NO_EXPIRY.id }),
        actions: {},
      }),
    );
    expect(noExpiry).not.toContain("data-alerts-switch");
    expect(noExpiry).not.toContain("data-alerts-summary");
    expect(visible(noExpiry)).not.toMatch(FORBIDDEN);

    service.getDocumentDetail.mockResolvedValueOnce(detailOf(DUE_SOON, null));
    const noPort = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: DOCUMENT }),
        actions: {},
      }),
    );
    expect(noPort).not.toContain("data-alerts-switch");
    expect(noPort).not.toContain("data-alerts-summary");
    expect(visible(noPort)).not.toMatch(FORBIDDEN);
  });

  it("shows the dismissed state with an informational hint and no regenerate control", async () => {
    service.isDocumentEventLinkAvailable.mockResolvedValue(true);
    service.getDocumentDetail.mockResolvedValue(
      detailOf(
        { ...DUE_SOON, alerts_enabled: true },
        {
          status: "dismissed",
          synced_expires_on: null,
          last_error: null,
          dismissed_at: "2026-12-19T00:00:00.000Z",
          removal_requested_at: null,
        },
      ),
    );
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: DOCUMENT }),
        actions: {},
      }),
    );
    expect(html).toContain("Evento descartado");
    expect(html).toContain("Edita el documento para volver a generarlo.");
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain('data-alert-days="true"');
    expect(html).not.toContain("Volver a generar");
  });
});

describe("documents panel folder view", () => {
  it("paints the All / By category selector and the 10 group folders with counts and icons", async () => {
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { view: "folders" }),
        actions: {},
      }),
    );
    expect(html).toContain('data-paper-view-selector="true"');
    expect(html).toContain('data-paper-view="all"');
    expect(html).toContain('data-paper-view="folders"');
    expect(html).toContain('aria-label="Vista"');
    expect(html).toContain("Por categoría");
    expect(html).toContain('data-folder-level="root"');
    expect(html.match(/data-folder-kind="groups"/g)?.length).toBe(10);
    expect(html).toContain('data-folder-key="personal"');
    expect(html).toContain('data-folder-key="vehicle"');
    expect(html).toContain('data-folder-key="work"');
    expect(html).toContain('href="/panel/papers/papers?view=folders&amp;group_key=personal"');
    expect(html).toContain('data-folder-count="1"');
    expect(html).toContain("Documentos: 1");
    expect(html).toContain("Documentos: 0");
    expect(html).toContain("Vehículo");
    expect(html).toContain("Trabajo");
    expect(html).toContain('data-category-icon="user"');
    expect(html).toContain('data-category-color="sky"');
    expect(html).toContain('name="view" value="folders"');
    expect(html).not.toContain('data-filter-chip="group"');
    expect(visible(html)).not.toMatch(FORBIDDEN);
  });

  it("opens a group's category folders with a breadcrumb and no document rows", async () => {
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { view: "folders", group_key: "vehicle" }),
        actions: {},
      }),
    );
    expect(html).toContain('data-folder-level="group"');
    expect(html).toContain('data-folder-kind="categories"');
    expect(html).toContain('data-folder-key="vehicle.insurance"');
    expect(html).toContain(
      'href="/panel/papers/papers?view=folders&amp;group_key=vehicle&amp;category_key=vehicle.insurance"',
    );
    expect(html).toContain('href="/panel/papers/papers?view=folders"');
    expect(html).toContain('data-folder-breadcrumbs="true"');
    expect(html).toContain("Seguro de vehículo");
    expect(html).toContain("Documentos: 1");
    expect(html).not.toContain('data-document-row="');
  });

  it("lists the category's rows, shows the empty state and preserves folder keys in the filter form", async () => {
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), {
          view: "folders",
          group_key: "vehicle",
          category_key: "vehicle.insurance",
        }),
        actions: {},
      }),
    );
    expect(html).toContain('data-folder-level="category"');
    expect(html).toContain('data-document-row="22222222-2222-4222-8222-222222222222"');
    expect(html).not.toContain('data-document-row="' + DOCUMENT + '"');
    expect(html).toContain('name="view" value="folders"');
    expect(html).toContain('name="group_key" value="vehicle"');
    expect(html).toContain('name="category_key" value="vehicle.insurance"');
    expect(html).toContain(
      'href="/panel/papers/papers?view=folders&amp;group_key=vehicle"',
    );
    expect(html).not.toContain('data-filter-chip="category"');

    const empty = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), {
          view: "folders",
          group_key: "personal",
          category_key: "personal.dni",
          q: "sin coincidencias",
        }),
        actions: {},
      }),
    );
    expect(empty).toContain("No hay documentos en esta categoría.");
    expect(empty).not.toContain('data-document-row="');
  });

  it("applies search to folder counts and keeps filters in folder and view links", async () => {
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { view: "folders", q: "coche" }),
        actions: {},
      }),
    );
    expect(html).toContain(
      'href="/panel/papers/papers?q=coche&amp;view=folders&amp;group_key=vehicle"',
    );
    expect(html).toContain('href="/panel/papers/papers?q=coche&amp;view=all"');
    expect(html).toContain('value="coche"');
    expect(html).toContain('data-folder-key="vehicle" data-folder-count="1"');
    expect(html).toContain('data-folder-key="personal" data-folder-count="0"');
  });

  it("switches views without the folder path and keeps the other filters", async () => {
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), {
          view: "folders",
          group_key: "vehicle",
          category_key: "vehicle.insurance",
          q: "coche",
          sort: "category",
        }),
        actions: {},
      }),
    );
    expect(html).toContain('href="/panel/papers/papers?q=coche&amp;sort=category&amp;view=all"');
    expect(html).toContain('href="/panel/papers/papers?q=coche&amp;sort=category&amp;view=folders"');
  });

  it("reports an unknown or mismatched folder path instead of painting folders", async () => {
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { view: "folders", group_key: "nope" }),
        actions: {},
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Esa categoría no existe.");
    expect(html).not.toContain('data-paper-folders="true"');
    expect(visible(html)).not.toMatch(FORBIDDEN);
  });
});
