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
function initial(overrides: Partial<PaperFormInitial> = {}): PaperFormInitial {
  return {
    categoryKey: "",
    title: "",
    subject: "",
    issuer: "",
    issuedOn: "",
    expiresOn: "",
    alertsEnabled: false,
    alertDays: [60, 30, 7],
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
      eventLinkAvailable={overrides.eventLinkAvailable ?? false}
      labels={LABELS}
      cancelHref="/app/papers"
    />,
  );
}

describe("PWA PaperForm", () => {
  it("requires category and never offers a file input", () => {
    const html = renderForm();

    expect(html).toContain('data-document-form="create"');
    expect(html).toContain('data-category-select="true"');
    expect(html).toContain('data-category-select-summary="true"');
    expect(html).toContain('data-category-select-search="true"');
    expect(html).toContain('name="title"');
    expect(html).toContain("Document name");
    expect(html).toContain("Who or what does it belong to?");
    expect(html).toContain("Who issued it?");
    expect(html).toContain("Number or reference");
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

    const disabled = renderForm({
      eventLinkAvailable: true,
      initial: { expiresOn: "2030-01-01", alertsEnabled: false },
    });
    expect(disabled).not.toContain('data-alert-days="true"');

    const shown = renderForm({
      eventLinkAvailable: true,
      initial: { expiresOn: "2030-01-01", alertsEnabled: true, alertDays: [90, 14] },
    });
    expect(shown).toContain('data-alerts-switch="true"');
    expect(shown).toContain('name="alerts_field"');
    expect(shown).toContain('name="alerts_enabled"');
    expect(shown).toContain("Alerts");
    expect(shown).toContain(
      "Turn on alerts so Dates reminds you before expiry. Each day in the list is a reminder.",
    );
    expect(shown).toContain(
      "Choose the days before expiry for reminders. Dates sends one reminder for each day in the list.",
    );
    expect(shown).toMatch(/name="alerts_enabled"[^>]*checked/);
    expect(shown).toContain('data-alert-days="true"');
    expect(shown).toContain('name="alert_days"');
    expect(shown).toContain('value="90,14"');
    expect(shown).toContain('data-alert-day-preset="60"');
    expect(shown).toContain('data-alert-day-input="true"');
    expect(shown).toContain("Days before: 90");
  });

  it("edits metadata: never fills the number, keeps it empty or removes it", () => {
    const html = renderForm({
      mode: "edit",
      initial: {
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
