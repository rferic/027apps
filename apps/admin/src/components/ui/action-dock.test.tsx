import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ActionDock,
  ActionDockActions,
  ActionDockStart,
  ActionOverflowMenu,
  ActionRow,
  DialogActions,
} from "./action-dock";

describe("ActionDock", () => {
  it("keeps the destructive action at the start and the primary at the far end", () => {
    const html = renderToStaticMarkup(
      <ActionDock>
        <ActionDockStart>
          <button type="button" className="app-btn app-btn--danger-soft">
            Delete
          </button>
        </ActionDockStart>
        <ActionDockActions>
          <button type="button" className="app-btn app-btn--ghost">
            Share
          </button>
          <button type="button" className="app-btn app-btn--primary">
            Edit
          </button>
        </ActionDockActions>
      </ActionDock>,
    );

    expect(html).toContain('data-action-dock="true"');
    expect(html).toContain('class="action-dock"');
    expect(html.indexOf("action-dock__start")).toBeLessThan(html.indexOf("action-dock__actions"));
    expect(html.indexOf("Delete")).toBeLessThan(html.indexOf("Share"));
    expect(html.indexOf("Share")).toBeLessThan(html.indexOf("Edit"));
    expect(html).toContain("app-btn--danger-soft");
    expect(html).toContain("app-btn--primary");
  });

  it("accepts the panel card modifier so the bar is a full-bleed footer", () => {
    const html = renderToStaticMarkup(
      <ActionDock className="action-dock--card">
        <ActionDockActions>
          <button type="submit">Save</button>
        </ActionDockActions>
      </ActionDock>,
    );
    expect(html).toContain("action-dock action-dock--card");
  });
});

describe("ActionRow", () => {
  it("right-aligns section-level actions in their own row", () => {
    const html = renderToStaticMarkup(
      <ActionRow>
        <button type="button">Cancel</button>
        <button type="submit">Save</button>
      </ActionRow>,
    );
    expect(html).toContain('data-action-row="true"');
    expect(html).toContain("action-row");
    expect(html.indexOf("Cancel")).toBeLessThan(html.indexOf("Save"));
  });
});

describe("DialogActions", () => {
  it("right-aligns the footer with Cancel text before the confirm", () => {
    const html = renderToStaticMarkup(
      <DialogActions>
        <button type="button">Cancel</button>
        <button type="submit">Delete</button>
      </DialogActions>,
    );
    expect(html).toContain('data-dialog-actions="true"');
    expect(html).toContain("action-dialog-actions");
    expect(html.indexOf(">Cancel</button>")).toBeLessThan(html.indexOf(">Delete</button>"));
  });
});

describe("ActionOverflowMenu", () => {
  it("keeps the extra actions behind a native Más disclosure", () => {
    const html = renderToStaticMarkup(
      <ActionOverflowMenu label="More">
        <button type="button">Archive</button>
        <button type="button">Share</button>
      </ActionOverflowMenu>,
    );

    expect(html).toContain("<details");
    expect(html).toContain('class="action-overflow"');
    expect(html).toContain('class="action-overflow__trigger">More</summary>');
    expect(html).toContain('role="menu"');
    expect(html).toContain('class="action-overflow__menu"');
    expect(html).toContain("Archive");
    expect(html).toContain("Share");
  });
});
