import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { projectExpiry, type ExpiryProjection } from "@027apps/papers/expiry.js";
import { DocumentDetailFacts } from "./document-detail-facts";
import { DocumentExpiryBadge } from "./document-expiry-badge";
import { DocumentListFilters } from "./document-list-filters";
import { DueSoonBlock } from "./due-soon-block";
import { documentListCatalogueOptions, panelDocumentListLabels } from "@/lib/document-expiry";

const TODAY = "2026-12-20";

function expiryOf(expiresOn: string | null): ExpiryProjection {
  return projectExpiry(expiresOn, TODAY);
}

const FORBIDDEN = /event|aviso|alert|notific|recordator|reminder/i;

function visibleText(html: string): string {
  return html.replace(/<[^>]*>/g, " ");
}

const LABELS = panelDocumentListLabels({});

describe("panel expiry badge", () => {
  it("shows the label and visual band without naming events or alerts", () => {
    const band = renderToStaticMarkup(
      <DocumentExpiryBadge expiry={expiryOf("2026-12-25")} locale="en" />,
    );
    expect(band).toContain("Expires in 5 days");
    expect(band).toContain("≤ 7 days");
    expect(band).toContain('data-expiry-status="due_7"');
    expect(band).toContain('data-days-left="5"');
    expect(visibleText(band)).not.toMatch(FORBIDDEN);

    const today = renderToStaticMarkup(
      <DocumentExpiryBadge expiry={expiryOf("2026-12-20")} locale="es" />,
    );
    expect(today).toContain("Caduca hoy");
    expect(today).toContain("≤ 7 días");

    const expired = renderToStaticMarkup(
      <DocumentExpiryBadge expiry={expiryOf("2026-12-17")} locale="es" />,
    );
    expect(expired).toContain("Caducado hace 3 días");
    expect(expired).not.toContain("≤");

    const ok = renderToStaticMarkup(
      <DocumentExpiryBadge expiry={expiryOf("2027-06-01")} locale="es" />,
    );
    expect(ok).toContain("Al día");

    const none = renderToStaticMarkup(
      <DocumentExpiryBadge expiry={expiryOf(null)} locale="es" />,
    );
    expect(none).toContain("Sin caducidad");
    expect(none).toContain('data-expiry-status="none"');
  });
});

describe("panel due-soon block", () => {
  it("lists upcoming documents with their category and subject and mentions no events", () => {
    const html = renderToStaticMarkup(
      <DueSoonBlock
        locale="es"
        items={[
          {
            id: "one",
            categoryLabel: "DNI",
            categoryColor: "sky" as const,
            categoryIcon: "id-card" as const,
            subject: "Pasaporte de Ana",
            holderLabel: "Ana",
            expiry: expiryOf("2026-12-25"),
          },
        ]}
      />,
    );
    expect(html).toContain('data-due-soon="true"');
    expect(html).toContain("Por vencer");
    expect(html).toContain("DNI");
    expect(html).toContain('data-category-color="sky"');
    expect(html).toContain('data-category-icon="id-card"');
    expect(html).toContain("Pasaporte de Ana");
    expect(html).toContain("Ana");
    expect(html).toContain("Caduca en 5 días");
    expect(html).toContain("≤ 7 días");
    expect(visibleText(html)).not.toMatch(FORBIDDEN);

    const anchor = html.slice(html.indexOf("<a "), html.indexOf("</a>") + 4);
    expect(anchor).toContain('href="/panel/papers/papers?document=one"');
    expect(anchor).toContain("Pasaporte de Ana");
    expect(anchor).toContain("Caduca en 5 días");
  });

  it("renders nothing when there is nothing due soon", () => {
    expect(renderToStaticMarkup(<DueSoonBlock locale="es" items={[]} />)).toBe("");
  });
});

describe("panel list filters", () => {
  it("offers category and group filters and the two orders, grouped by category", () => {
    const options = documentListCatalogueOptions("es");
    const html = renderToStaticMarkup(
      <DocumentListFilters
        action="/panel/papers/papers"
        labels={LABELS}
        groups={options.groups}
        categories={options.categories}
      />,
    );
    expect(html).toContain('method="get"');
    expect(html).toContain('name="q"');
    expect(html).toContain('name="category_key"');
    expect(html).toContain('name="group_key"');
    expect(html).toContain('name="sort"');
    expect(html).toContain("All categories");
    expect(html).toContain("All groups");
    expect(html).toContain("Expiry date");
    expect(html).toContain("Category order");
    expect(html).toContain('data-filter-chip="group"');
    expect(html).toContain('data-filter-chip="category"');
    expect(html).toContain('data-category-icon="shield"');
    expect(html).toContain('data-category-color="rose"');
    expect(html).toContain("Seguro de vehículo");
    expect(visibleText(html)).not.toMatch(FORBIDDEN);
  });
});

describe("panel document detail facts", () => {
  const base = {
    categoryLabel: "DNI",
    categoryColor: "sky" as const,
    categoryIcon: "id-card" as const,
    groupLabel: "Personal",
    groupColor: "sky" as const,
    groupIcon: "user" as const,
    subject: "Pasaporte de Ana",
    holderLabel: "Ana",
    locale: "es",
  };

  it("shows category with group, subject, holder and the due-soon line", () => {
    const html = renderToStaticMarkup(
      <DocumentDetailFacts {...base} expiry={expiryOf("2026-12-25")} />,
    );
    expect(html).toContain("DNI");
    expect(html).toContain("Personal");
    expect(html).toContain('data-category-icon="id-card"');
    expect(html).toContain('data-category-color="sky"');
    expect(html).toContain("Pasaporte de Ana");
    expect(html).toContain("Ana");
    expect(html).toContain('data-due-soon="true"');
    expect(html).toContain("Por vencer");
    expect(html).toContain("Caduca en 5 días");
    expect(visibleText(html)).not.toMatch(FORBIDDEN);
    expect(html).not.toContain("data-alerts-switch");
  });

  it("never paints the alerts slot without an expiry date or without the port", () => {
    const slot = <button type="button">Enable switch</button>;
    const withoutExpiry = renderToStaticMarkup(
      <DocumentDetailFacts
        {...base}
        expiry={expiryOf(null)}
        eventLinkAvailable
        alertsSwitch={slot}
      />,
    );
    expect(withoutExpiry).toContain("Sin caducidad");
    expect(withoutExpiry).not.toContain("data-alerts-switch");
    expect(withoutExpiry).not.toContain("Enable switch");
    expect(visibleText(withoutExpiry)).not.toMatch(FORBIDDEN);

    const withoutPort = renderToStaticMarkup(
      <DocumentDetailFacts
        {...base}
        expiry={expiryOf("2026-12-25")}
        eventLinkAvailable={false}
        alertsSwitch={slot}
      />,
    );
    expect(withoutPort).not.toContain("data-alerts-switch");
    expect(withoutPort).not.toContain("Enable switch");
    expect(visibleText(withoutPort)).not.toMatch(FORBIDDEN);

    const archived = renderToStaticMarkup(
      <DocumentDetailFacts
        {...base}
        expiry={expiryOf("2026-12-25")}
        eventLinkAvailable
        archived
        alertsSwitch={slot}
      />,
    );
    expect(archived).not.toContain("data-alerts-switch");

    const available = renderToStaticMarkup(
      <DocumentDetailFacts
        {...base}
        expiry={expiryOf("2026-12-25")}
        eventLinkAvailable
        alertsSwitch={slot}
      />,
    );
    expect(available).toContain('data-alerts-switch="true"');
    expect(available).toContain("Enable switch");
  });
});
