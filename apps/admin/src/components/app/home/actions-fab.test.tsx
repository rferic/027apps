import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActionSheet, AppActionsFab } from "./actions-fab";

const LABELS = { add: "Add", close: "Close" };

const ACTIONS = [
  { key: "add_expense", href: "/app/owe-no", label: "Add expense" },
  { key: "new_task", href: "/app/todo", label: "New task" },
];

describe("AppActionsFab", () => {
  it("renders no FAB and no sheet without actions", () => {
    expect(renderToStaticMarkup(<AppActionsFab actions={[]} labels={LABELS} />)).toBe("");
  });

  it("renders the 56 px FAB closed, with the sheet behind a tap", () => {
    const html = renderToStaticMarkup(<AppActionsFab actions={ACTIONS} labels={LABELS} />);

    expect(html).toContain('class="app-fab"');
    expect(html).toContain('aria-label="Add"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("app-sheet-panel");
  });
});

describe("ActionSheet", () => {
  it("renders one row per action, pointing at its module", () => {
    const html = renderToStaticMarkup(
      <ActionSheet actions={ACTIONS} labels={LABELS} onClose={() => undefined} />,
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('href="/app/owe-no"');
    expect(html).toContain("Add expense");
    expect(html).toContain('href="/app/todo"');
    expect(html).toContain("New task");
    expect(html).toContain('aria-label="Close"');
  });

  it("renders nothing when there is no action", () => {
    expect(
      renderToStaticMarkup(
        <ActionSheet actions={[]} labels={LABELS} onClose={() => undefined} />,
      ),
    ).toBe("");
  });
});
