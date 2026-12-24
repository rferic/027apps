import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./confirm-dialog";

const action = vi.fn();

describe("ConfirmDialog", () => {
  it("renders a native modal dialog with title, description and actions", () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        open
        title="Delete event?"
        confirmLabel="Delete event"
        cancelLabel="Cancel"
        onCancel={() => {}}
        action={action}
        fields={{ event: "ev-1" }}
      >
        <p>This event will be deleted for everyone.</p>
      </ConfirmDialog>,
    );

    expect(html).toContain("<dialog");
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Delete event?");
    expect(html).toContain("This event will be deleted for everyone.");
    expect(html).toContain('name="event"');
    expect(html).toContain('value="ev-1"');
    expect(html).toContain('type="submit"');
    expect(html).toContain("Cancel");
  });

  it("disables cancel and confirm while the action is pending", () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        open
        title="Delete document?"
        confirmLabel="Delete"
        cancelLabel="Cancel"
        pending
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    );

    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>\s*Cancel\s*<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>\s*Delete\s*<\/button>/);
  });
});
