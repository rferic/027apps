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
  getDefaultDocumentVisibility: vi.fn(),
}));

const holders = vi.hoisted(() => ({
  listHolders: vi.fn(),
}));

vi.mock("@027apps/papers/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/papers/service.js")>()),
  ...service,
}));

vi.mock("@027apps/papers/holders.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/papers/holders.js")>()),
  ...holders,
}));

import DocumentsOverview from "@027apps/papers/admin/overview/page";
import DocumentsPanelPage from "@027apps/papers/admin/papers/page";
import DocumentsHoldersPage from "@027apps/papers/admin/holders/page";

const USER = "33333333-3333-4333-8333-333333333333";
const HOLDER = "44444444-4444-4444-8444-444444444444";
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
    holder_id: HOLDER,
    holder_name: "Ana",
    category_key: "personal.dni",
    subject: null,
    issuer: null,
    number_last4: null,
    issued_on: null,
    expires_on: null,
    state: "pending",
    visibility: "household",
    archived_at: null,
    renewed_at: null,
    alerts_enabled: false,
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

const DUE_SOON = summary({
  id: DOCUMENT,
  subject: "Pasaporte de Ana",
  expires_on: "2026-12-25",
  number_last4: "1234",
});
const IN_PROGRESS = summary({
  id: "22222222-2222-4222-8222-222222222222",
  category_key: "vehicle.insurance",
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

const HOLDERS = [
  {
    id: HOLDER,
    display_name: "Ana",
    user_id: USER,
    archived_at: null,
    created_by: USER,
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
    document_count: 2,
  },
];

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
      created_at: "2026-12-01T00:00:00.000Z",
    },
  ]);
  service.isDocumentEventLinkAvailable.mockResolvedValue(false);
  service.getDefaultDocumentVisibility.mockResolvedValue("household");
  holders.listHolders.mockResolvedValue(HOLDERS);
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
        subject: "Nómina de diciembre",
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
    expect(html).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*name="category_key")[^>]*required/);
    expect(html).toContain('data-category-icon="id-card"');
    expect(html).toContain('data-category-icon="shield"');
    expect(html).toContain('data-category-icon="user"');
    expect(html).toContain('data-category-icon="file-badge"');
    expect(html).toContain("Familia e hijos");
    expect(html).toContain("Trabajo");
    expect(html).toContain("Nómina");
    expect(html).toContain("Mascotas");
    expect(html).toContain("Elegir un titular");
    expect(html).toContain("Los archivos solo se guardan en la app Android");
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain("data-alerts-switch");
    expect(html).not.toContain('<input type="file"');
    expect(visible(html)).not.toMatch(FORBIDDEN);
  });

  it("asks the event question on create only when the port is available", async () => {
    service.isDocumentEventLinkAvailable.mockResolvedValue(true);
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { new: "1" }),
        actions: {},
      }),
    );
    expect(html).toContain('data-alerts-switch="true"');
    expect(html).toContain('name="alerts_enabled"');
    expect(html).toContain("Alertas");
    expect(html).toContain("Crear un evento para esta caducidad");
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

describe("documents panel alerts switch on detail", () => {
  it("paints the switch with an expiry and the available port", async () => {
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
    expect(html).toContain('data-alerts-switch="true"');
    expect(html).toContain("Alertas");
    expect(html).toContain("Crear un evento para esta caducidad");
    expect(html).toContain('name="alerts_enabled"');
  });

  it("never paints the switch without an expiry or without the port", async () => {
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
    expect(visible(noExpiry)).not.toMatch(FORBIDDEN);

    service.getDocumentDetail.mockResolvedValueOnce(detailOf(DUE_SOON, null));
    const noPort = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: DOCUMENT }),
        actions: {},
      }),
    );
    expect(noPort).not.toContain("data-alerts-switch");
    expect(visible(noPort)).not.toMatch(FORBIDDEN);
  });

  it("shows the dismissed state and its regenerate action with the port available", async () => {
    service.getDocumentDetail.mockResolvedValue(
      detailOf(DUE_SOON, {
        status: "dismissed",
        synced_expires_on: null,
        last_error: null,
        dismissed_at: "2026-12-19T00:00:00.000Z",
        removal_requested_at: null,
      }),
    );
    const html = renderToStaticMarkup(
      await DocumentsPanelPage({
        context: context(await spanish(), { document: DOCUMENT }),
        actions: {},
      }),
    );
    expect(html).toContain("Evento descartado");
    expect(html).toContain('name="alerts_enabled"');
  });
});

describe("documents panel holders", () => {
  it("lists holders with create, link, archive and delete forms", async () => {
    const html = renderToStaticMarkup(
      await DocumentsHoldersPage({ context: context(await spanish()), actions: {} }),
    );
    expect(html).toContain("Titulares");
    expect(html).toContain("Ana");
    expect(html).toContain("Documentos: 2");
    expect(html).toContain('name="display_name"');
    expect(html).toContain('name="user_id"');
    expect(html).toContain("Añadir titular");
    expect(html).toContain("Archivar");
    expect(html).toContain("Borrar");
    expect(html).toContain("Los archivos solo se guardan en la app Android");
    expect(html).not.toContain('<input type="file"');
    expect(visible(html)).not.toMatch(FORBIDDEN);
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
