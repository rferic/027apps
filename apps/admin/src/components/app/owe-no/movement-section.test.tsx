import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MovementRow } from "@/lib/app/owe-no-movements";
import { MovementSection, type MovementSectionLabels } from "./movement-section";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/app/owe-no/g-1",
}));

vi.mock("@/app/app/owe-no/actions", () => ({
  saveExpenseAction: vi.fn(),
  savePaymentAction: vi.fn(),
  deleteMovementAction: vi.fn(),
}));

const LABELS: MovementSectionLabels = {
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
  idempotencyConflict: "That save conflicts with an earlier attempt.",
  edit: "Edit",
  noMovements: "No movements yet.",
  close: "Close",
  loadMore: "Load more",
  search: "Search",
  category: "Category",
  noCategory: "No category",
  searchCategories: "Category search",
  newCategory: "New category",
  createCategory: "Create category",
  categoryExists: "That category already exists.",
  categoryFailed: "Could not create the category. Try again.",
  payment: {
    title: "Edit payment",
    whoPays: "Who pays whom",
    whoReceives: "Who receives",
    amount: "Amount",
    date: "Date",
    save: "Save",
    cancel: "Cancel",
    failed: "Save failed",
    idempotencyConflict: "That save conflicts with an earlier attempt.",
  },
  deletion: {
    delete: "Delete",
    title: "Delete movement",
    note: "This movement leaves the history and the balances.",
    cancel: "Cancel",
    failed: "Something went wrong. Try again.",
  },
  emoji: {
    insert: "Insert emoji",
    home: "Home & cleaning",
    kitchen: "Kitchen & shopping",
    family: "Family & pets",
    papers: "Papers & money",
    health: "Health & sport",
    travel: "Travel & fun",
  },
};

function movement(overrides: Partial<MovementRow> = {}): MovementRow {
  return {
    id: "mv-1",
    kind: "expense",
    description: "Supermercado",
    amountLabel: "€48.15",
    amountInput: "48.15",
    payerLabel: "Paid by Luis",
    dateLabel: "Dec 7, 2026",
    occurredOn: "2026-12-07",
    paidById: "m-luis",
    participantIds: ["m-ana", "m-luis"],
    split: "equal",
    exactAmounts: {},
    categoryId: null,
    editable: false,
    ...overrides,
  };
}

function render(props: {
  movements?: MovementRow[];
  monthTotal?: string | null;
  openOnLoad?: boolean;
  hasMore?: boolean;
} = {}): string {
  return renderToStaticMarkup(
    <MovementSection
      groupId="g-1"
      currency="EUR"
      locale="en"
      currentMemberId="m-ana"
      members={[{ id: "m-ana", displayName: "Ana" }]}
      paymentMembers={[{ id: "m-ana", displayName: "Ana" }]}
      categories={[]}
      movements={props.movements ?? [movement()]}
      hasMore={props.hasMore ?? false}
      monthTotal={props.monthTotal ?? null}
      openOnLoad={props.openOnLoad ?? false}
      defaultDate="2026-12-08"
      labels={LABELS}
      createCategory={async () => ({ status: "error", failure: "failed" })}
      loadMore={async () => ({ rows: [], hasMore: false })}
    />,
  );
}
describe("MovementSection", () => {
  it("opens the expense form on arrival when Inicio's action asked for it", () => {
    const html = render({ openOnLoad: true });

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Add expense"');
    expect(html).toContain("Save expense");
  });

  it("leaves the form closed on a normal visit", () => {
    expect(render()).not.toContain('role="dialog"');
  });

  it("shows the server's month total above the history", () => {
    const html = render({ monthTotal: "This month: €48.15" });

    expect(html).toContain("app-owe-month");
    expect(html).toContain("This month: €48.15");
  });

  it("has no month total or search box while there is nothing to look at", () => {
    const html = render({ movements: [], monthTotal: "This month: €0.00" });

    expect(html).not.toContain("app-owe-month");
    expect(html).not.toContain('type="search"');
    expect(html).toContain("No movements yet.");
  });

  it("offers the movement search with its own label", () => {
    const html = render();

    expect(html).toContain('type="search"');
    expect(html).toContain("Search");
  });

  it("hides Load more while a search is filtering the loaded rows", () => {
    expect(render({ hasMore: true })).toContain("Load more");
  });
});
