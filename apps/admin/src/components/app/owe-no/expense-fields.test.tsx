import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExpenseFields, type ExpenseFormLabels } from "./expense-fields";

const EMOJI = {
  insert: "Insert emoji",
  home: "Home & cleaning",
  kitchen: "Kitchen & shopping",
  family: "Family & pets",
  papers: "Papers & money",
  health: "Health & sport",
  travel: "Travel & fun",
};

const LABELS: ExpenseFormLabels = {
  addExpense: "Add expense",
  editExpense: "Edit expense",
  description: "Description",
  amount: "Amount",
  date: "Date",
  paidBy: "Paid by",
  members: "Members",
  split: "Equal or exact split",
  splitEqually: "Split equally",
  exactAmounts: "Exact amounts",
  save: "Save expense",
  cancel: "Cancel",
  failed: "Save failed",
  idempotencyConflict: "That save conflicts with an earlier attempt. Close the form and try again.",
  category: "Category",
  noCategory: "No category",
  searchCategories: "Category search",
  newCategory: "New category",
  createCategory: "Create category",
  categoryExists: "That category already exists.",
  categoryFailed: "Could not create the category. Try again.",
  emoji: EMOJI,
};

const CATEGORIES = [
  { id: "cat-home", name: "Home" },
  { id: "cat-food", name: "Food" },
];

const MEMBERS = [
  { id: "m-ana", displayName: "Ana" },
  { id: "m-luis", displayName: "Luis" },
];

function render(overrides: Partial<Parameters<typeof ExpenseFields>[0]> = {}): string {
  return renderToStaticMarkup(
    <ExpenseFields
      action={() => undefined}
      groupId="g-1"
      currency="EUR"
      locale="en"
      members={MEMBERS}
      categories={CATEGORIES}
      createCategory={async () => ({ status: "error", failure: "failed" })}
      initial={{
        description: "",
        amount: "",
        occurredOn: "2026-12-07",
        paidById: "m-ana",
        participantIds: ["m-ana", "m-luis"],
        split: "equal",
        exactAmounts: {},
        categoryId: null,
      }}
      labels={LABELS}
      pending={false}
      onCancel={() => undefined}
      {...overrides}
    />,
  );
}

describe("ExpenseFields", () => {
  it("renders the fields, the currency and the default payer selected", () => {
    const html = render();

    expect(html).toContain('name="group"');
    expect(html).toContain('value="g-1"');
    expect(html).toContain('name="description"');
    expect(html).toContain('name="amount"');
    expect(html).toContain('inputMode="decimal"');
    expect(html).toContain('name="occurred_on"');
    expect(html).toContain('type="date"');
    expect(html).toContain('name="paid_by"');
    expect(html).toContain("EUR");
    expect(html).toMatch(/<option value="m-ana"[^>]*selected/);
    expect(html).toContain("Add expense");
    expect(html).toContain("Equal or exact split");
    expect(html).toContain("Split equally");
    expect(html).toContain("Exact amounts");
    expect(html).toContain("Save expense");
    expect(html).toContain("Cancel");
    expect(html).not.toContain('name="exact_');
  });

  it("checks every default participant and no other", () => {
    const html = render({
      initial: {
        description: "",
        amount: "",
        occurredOn: "2026-12-07",
        paidById: "m-ana",
        participantIds: ["m-luis"],
        split: "equal",
        exactAmounts: {},
        categoryId: null,
      },
    });

    expect(html).toMatch(/name="participants" value="m-ana"/);
    const luis = html.match(/<input[^>]*value="m-luis"[^>]*>/)?.[0] ?? "";
    const ana = html.match(/<input[^>]*value="m-ana"[^>]*>/)?.[0] ?? "";
    expect(luis).toContain("checked");
    expect(ana).not.toContain("checked");
  });

  it("shows the edit title, the existing amount and the movement id", () => {
    const html = render({
      movementId: "mv-1",
      initial: {
        description: "Supermercado",
        amount: "36,15",
        occurredOn: "2026-12-07",
        paidById: "m-luis",
        participantIds: ["m-ana", "m-luis"],
        split: "equal",
        exactAmounts: {},
        categoryId: null,
      },
    });

    expect(html).toContain("Edit expense");
    expect(html).toContain('name="movement"');
    expect(html).toContain('value="mv-1"');
    expect(html).toContain('value="Supermercado"');
    expect(html).toContain('value="36,15"');
  });

  it("opens an imported exact split with its real amounts and the exact mode", () => {
    const html = render({
      movementId: "mv-1",
      initial: {
        description: "Supermercado",
        amount: "48,15",
        occurredOn: "2026-12-07",
        paidById: "m-luis",
        participantIds: ["m-ana", "m-luis"],
        split: "exact",
        exactAmounts: { "m-ana": "30,00", "m-luis": "18,15" },
        categoryId: null,
      },
    });

    const exactRadio =
      html.match(/<input[^>]*name="split"[^>]*value="exact"[^>]*>/)?.[0] ?? "";
    const equalRadio =
      html.match(/<input[^>]*name="split"[^>]*value="equal"[^>]*>/)?.[0] ?? "";
    expect(exactRadio).toContain("checked");
    expect(equalRadio).not.toContain("checked");
    expect(html).toContain('name="exact_m-ana"');
    expect(html).toContain('value="30,00"');
    expect(html).toContain('name="exact_m-luis"');
    expect(html).toContain('value="18,15"');
    // The running sum equals the total, so the save is available.
    expect(html).toContain("€48.15 / €48.15");
    expect(html).not.toMatch(/type="submit"[^>]*disabled/);
  });

  it("announces a failed save and disables the submit while pending", () => {
    const html = render({ failure: "failed", pending: true });

    expect(html).toContain('role="alert"');
    expect(html).toContain("Save failed");
    expect(html).toMatch(/type="submit"[^>]*disabled/);
  });

  it("names an idempotency conflict instead of a generic failure", () => {
    const html = render({ failure: "idempotency" });

    expect(html).toContain("That save conflicts with an earlier attempt.");
    expect(html).not.toContain("Save failed");
  });

  it("sends an idempotency key and keeps the emoji palette out of the label", () => {
    const html = render();

    expect(html).toMatch(/name="idempotency" value="[^"]+"/);
    // The palette is a sibling of the input's label, never its descendant:
    // buttons inside a label are invalid and muddy the input's name.
    expect(html.indexOf('class="app-emoji"')).toBeGreaterThan(html.indexOf("</label>"));
  });

  it("offers the category, its search and the new-category control", () => {
    const html = render();

    expect(html).toContain('name="category"');
    expect(html).toContain("No category");
    expect(html).toContain("Home");
    expect(html).toContain("Food");
    expect(html).toContain('aria-label="Category search"');
    expect(html).toContain("New category");
  });

  it("opens with the movement's category already selected", () => {
    const html = render({
      movementId: "mv-1",
      initial: {
        description: "Supermercado",
        amount: "36,15",
        occurredOn: "2026-12-07",
        paidById: "m-luis",
        participantIds: ["m-ana", "m-luis"],
        split: "equal",
        exactAmounts: {},
        categoryId: "cat-food",
      },
    });

    expect(html).toMatch(/name="category"[^>]*value="cat-food"/);
    expect(html).toMatch(/<option value="cat-food"[^>]*selected/);
  });

  it("offers the emoji palette on the description", () => {
    const html = render();

    expect(html).toContain('aria-label="Insert emoji"');
    expect(html).toContain("🙂");
  });
});
