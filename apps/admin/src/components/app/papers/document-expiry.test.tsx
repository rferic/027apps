import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { projectExpiry, type ExpiryProjection } from "@027apps/papers/expiry.js";
import { DocumentDetailFacts } from "./document-detail-facts";
import { DocumentExpiryBadge } from "./document-expiry-badge";
import { DocumentListFilters } from "./document-list-filters";
import { DueSoonBlock } from "./due-soon-block";
import { appDocumentListLabels, documentListCatalogueOptions } from "@/lib/document-expiry";

const TODAY = "2026-12-20";

function expiryOf(expiresOn: string | null): ExpiryProjection {
  return projectExpiry(expiresOn, TODAY);
}

const FORBIDDEN = /event|aviso|alert|notific|recordator|reminder/i;

const LABELS = appDocumentListLabels((text) => text);

describe("PWA expiry badge", () => {
  it("shows the label and band in the app styling without naming events or alerts", () => {
    const html = renderToStaticMarkup(
      <DocumentExpiryBadge expiry={expiryOf("2027-01-15")} locale="es" />,
    );
    expect(html).toContain("app-doc-expiry");
    expect(html).toContain("Vence en 26 días");
    expect(html).toContain("≤ 30 días");
    expect(html).toContain('data-expiry-status="due_30"');
    expect(html).not.toMatch(FORBIDDEN);
  });
});

describe("PWA due-soon block", () => {
  it("uses the app styles and lists only the document data", () => {
    const html = renderToStaticMarkup(
      <DueSoonBlock
        locale="en"
        items={[
          {
            id: "one",
            categoryLabel: "Passport",
            categoryColor: "indigo" as const,
            categoryIcon: "passport" as const,
            subject: "Ana's passport",
            expiry: expiryOf("2026-12-20"),
          },
        ]}
      />,
    );
    expect(html).toContain("app-doc-due-soon");
    expect(html).toContain("Expiring soon");
    expect(html).toContain("Passport");
    expect(html).toContain('data-category-color="indigo"');
    expect(html).toContain('data-category-icon="passport"');
    expect(html).toContain("Ana&#x27;s passport");
    expect(html).toContain("Expires today");
    expect(html).not.toMatch(FORBIDDEN);

    const anchor = html.slice(html.indexOf("<a "), html.indexOf("</a>") + 4);
    expect(anchor).toContain('class="app-doc-due-soon-link"');
    expect(anchor).toContain('href="/app/papers/one"');
    expect(anchor).toContain("Ana&#x27;s passport");
    expect(anchor).toContain("Expires today");
  });
});

describe("PWA list filters", () => {
  it("renders the search, category, group and order controls with app styles", () => {
    const options = documentListCatalogueOptions("en");
    const html = renderToStaticMarkup(
      <DocumentListFilters
        action="/app/papers"
        labels={LABELS}
        groups={options.groups}
        categories={options.categories}
      />,
    );
    expect(html).toContain('class="app-doc-filters"');
    expect(html).toContain("Search documents");
    expect(html).toContain("All categories");
    expect(html).toContain("All groups");
    expect(html).toContain("Sort by");
    expect(html).toContain("Expiry date");
    expect(html).toContain("Category order");
    expect(html).toContain("Vehicle insurance");
    expect(html).toContain("Work");
    expect(html).toContain("Payslip");
    expect(html).toContain("Pets");
    expect(html).toContain('data-filter-chip="group"');
    expect(html).toContain('data-filter-chip="category"');
    expect(html).toContain('data-category-icon="shield"');
    expect(html).not.toMatch(FORBIDDEN);
  });
});

describe("PWA document detail facts", () => {
  const base = {
    categoryLabel: "Pasaporte",
    categoryColor: "indigo" as const,
    categoryIcon: "passport" as const,
    groupLabel: "Personal",
    groupColor: "sky" as const,
    groupIcon: "user" as const,
    subject: "Pasaporte de Ana",
    locale: "es",
  };

  it("paints a new expanded-catalogue category and group with their colour and icon", () => {
    const html = renderToStaticMarkup(
      <DocumentDetailFacts
        {...base}
        categoryLabel="Payslip"
        categoryColor="emerald"
        categoryIcon="file-badge"
        groupLabel="Work"
        groupColor="slate"
        groupIcon="clipboard-check"
        subject="December payslip"
        expiry={expiryOf("2027-01-15")}
      />,
    );
    expect(html).toContain("Payslip");
    expect(html).toContain("Work");
    expect(html).toContain("December payslip");
    expect(html).toContain('data-category-icon="file-badge"');
    expect(html).toContain('data-category-color="emerald"');
    expect(html).toContain('data-group-chip="true"');
    expect(html).toContain('data-category-icon="clipboard-check"');
    expect(html).toContain('data-category-color="slate"');
    expect(html).not.toMatch(FORBIDDEN);
  });

  it("paints the alerts slot only with an expiry date and the available port", () => {
    const slot = <button type="button">Cambiar</button>;
    const hidden = renderToStaticMarkup(
      <DocumentDetailFacts
        {...base}
        expiry={expiryOf(null)}
        eventLinkAvailable
        alertsSummary={slot}
      />,
    );
    expect(hidden).toContain("Sin vencimiento");
    expect(hidden).not.toContain("data-alerts-summary");
    expect(hidden).not.toContain("Cambiar");
    expect(hidden).not.toMatch(FORBIDDEN);

    const noPort = renderToStaticMarkup(
      <DocumentDetailFacts
        {...base}
        expiry={expiryOf("2026-12-25")}
        alertsSummary={slot}
      />,
    );
    expect(noPort).not.toContain("data-alerts-summary");
    expect(noPort).not.toMatch(FORBIDDEN);

    const shown = renderToStaticMarkup(
      <DocumentDetailFacts
        {...base}
        expiry={expiryOf("2026-12-25")}
        eventLinkAvailable
        alertsSummary={slot}
      />,
    );
    expect(shown).toContain('data-alerts-summary="true"');
    expect(shown).toContain("Cambiar");
    expect(shown).toContain('data-due-soon="true"');
    expect(shown).toContain('data-category-color="indigo"');
    expect(shown).toContain('data-category-icon="passport"');
    expect(shown).toContain('data-category-color="sky"');
    expect(shown).toContain('data-category-icon="user"');
  });
});
