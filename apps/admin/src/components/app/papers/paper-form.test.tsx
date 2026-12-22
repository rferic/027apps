import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { documentListCatalogueOptions } from "@/lib/document-expiry";
import { paperLabels } from "@/lib/app/papers-labels";
import { PaperForm, type PaperFormInitial } from "./paper-form";

vi.mock("@/app/app/papers/actions", () => ({
  createDocumentAction: vi.fn(),
  updateDocumentAction: vi.fn(),
}));

const LABELS = paperLabels((text) => text);
const CATALOGUE = documentListCatalogueOptions("en");
const HOLDERS = [
  {
    id: "44444444-4444-4444-8444-444444444444",
    display_name: "Ana",
    archived_at: null,
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    display_name: "Retired",
    archived_at: "2026-01-01T00:00:00.000Z",
  },
];

function initial(overrides: Partial<PaperFormInitial> = {}): PaperFormInitial {
  return {
    holderId: "",
    holderName: null,
    categoryKey: "",
    subject: "",
    issuer: "",
    issuedOn: "",
    expiresOn: "",
    visibility: "household",
    alertsEnabled: false,
    hasNumber: false,
    archived: false,
    ...overrides,
  };
}

function renderForm(overrides: {
  mode?: "create" | "edit";
  initial?: Partial<PaperFormInitial>;
  eventLinkAvailable?: boolean;
} = {}): string {
  return renderToStaticMarkup(
    <PaperForm
      mode={overrides.mode ?? "create"}
      documentId={overrides.mode === "edit" ? "11111111-1111-4111-8111-111111111111" : undefined}
      initial={initial(overrides.initial)}
      groups={CATALOGUE.groups}
      categories={CATALOGUE.categories}
      holders={HOLDERS}
      eventLinkAvailable={overrides.eventLinkAvailable ?? false}
      labels={LABELS}
      cancelHref="/app/papers"
    />,
  );
}

describe("PWA PaperForm", () => {
  it("requires category and holder and never offers a file input", () => {
    const html = renderForm();

    expect(html).toContain('data-document-form="create"');
    expect(html).toMatch(/<select[^>]*name="holder_id"[^>]*required/);
    expect(html).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*name="category_key")[^>]*required/);
    expect(html).toContain('data-category-icon="id-card"');
    expect(html).toContain('data-category-icon="shield"');
    expect(html).toContain('data-category-icon="user"');
    expect(html).toContain('data-category-icon="file-badge"');
    expect(html).toContain("Personal");
    expect(html).toContain("Vehicle");
    expect(html).toContain("Family and children");
    expect(html).toContain("Work");
    expect(html).toContain("Payslip");
    expect(html).toContain("Pets");
    expect(html).toContain("Pet insurance");
    expect(html).not.toContain("Retired");
    expect(html).not.toContain('type="file"');
    expect(html).toContain("Files are stored only on the Android app");
  });

  it("reveals the alerts switch only when an expiry date exists and the port is available", () => {
    expect(renderForm({ eventLinkAvailable: true })).not.toContain("data-alerts-switch");
    expect(renderForm({ eventLinkAvailable: false, initial: { expiresOn: "2030-01-01" } })).not.toContain(
      "data-alerts-switch",
    );
    expect(
      renderForm({
        eventLinkAvailable: true,
        initial: { expiresOn: "2030-01-01", archived: true },
      }),
    ).not.toContain("data-alerts-switch");

    const shown = renderForm({
      eventLinkAvailable: true,
      initial: { expiresOn: "2030-01-01", alertsEnabled: true },
    });
    expect(shown).toContain('data-alerts-switch="true"');
    expect(shown).toContain('name="alerts_field"');
    expect(shown).toContain('name="alerts_enabled"');
    expect(shown).toContain("Alerts");
    expect(shown).toContain("Create an event for this expiry");
    expect(shown).toMatch(/name="alerts_enabled"[^>]*checked/);
  });

  it("edits metadata: never fills the number, keeps it empty or removes it", () => {
    const html = renderForm({
      mode: "edit",
      initial: {
        holderId: "44444444-4444-4444-8444-444444444444",
        holderName: "Ana",
        categoryKey: "personal.dni",
        hasNumber: true,
        expiresOn: "2030-01-01",
      },
      eventLinkAvailable: true,
    });

    expect(html).toContain('data-document-form="edit"');
    expect(html).toContain('name="document"');
    expect(html).toContain("Leave empty to keep the current number.");
    expect(html).toContain('name="remove_number"');
    expect(html).toContain("Remove number");
    expect(html).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*name="category_key")(?=[^>]*value="personal\.dni")[^>]*checked/);
    expect(html).toContain('data-category-icon="id-card"');
    expect(html).not.toMatch(/name="number"[^>]*value="[^"]+"/);
    expect(html).not.toContain('type="file"');
  });
});
