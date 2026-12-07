import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExpenseFields, type ExpenseFormLabels } from "./expense-fields";

const LABELS: ExpenseFormLabels = {
  addExpense: "Add expense",
  editExpense: "Edit expense",
  description: "Description",
  amount: "Amount",
  date: "Date",
  paidBy: "Paid by",
  members: "Members",
  save: "Save expense",
  cancel: "Cancel",
  failed: "Save failed",
};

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
      members={MEMBERS}
      initial={{
        description: "",
        amount: "",
        occurredOn: "2026-12-07",
        paidById: "m-ana",
        participantIds: ["m-ana", "m-luis"],
      }}
      labels={LABELS}
      pending={false}
      error={false}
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
    expect(html).toContain("Save expense");
    expect(html).toContain("Cancel");
  });

  it("checks every default participant and no other", () => {
    const html = render({
      initial: {
        description: "",
        amount: "",
        occurredOn: "2026-12-07",
        paidById: "m-ana",
        participantIds: ["m-luis"],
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
      },
    });

    expect(html).toContain("Edit expense");
    expect(html).toContain('name="movement"');
    expect(html).toContain('value="mv-1"');
    expect(html).toContain('value="Supermercado"');
    expect(html).toContain('value="36,15"');
  });

  it("announces a failed save and disables the submit while pending", () => {
    const html = render({ error: true, pending: true });

    expect(html).toContain('role="alert"');
    expect(html).toContain("Save failed");
    expect(html).toMatch(/type="submit"[^>]*disabled/);
  });
});
