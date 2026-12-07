import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TAB_BAR_HEIGHT, UPDATE_NOTICE_BOTTOM, UpdateNotice } from "./register-service-worker";

const CSS = readFileSync(
  fileURLToPath(new URL("../../app/app/app.css", import.meta.url)),
  "utf8",
);

function render(): string {
  return renderToStaticMarkup(
    <UpdateNotice
      message="A new version is available."
      action="Update"
      onApply={() => undefined}
    />,
  );
}

describe("PWA update notice", () => {
  it("floats above the tab bar instead of covering it", () => {
    const html = render();

    expect(html).toContain(`style="bottom:${UPDATE_NOTICE_BOTTOM}"`);
    expect(html).not.toContain("bottom-0");
    expect(UPDATE_NOTICE_BOTTOM).toBe("calc(80px + env(safe-area-inset-bottom))");
  });

  it("keeps the notice offset tied to the tab bar height", () => {
    const bar = CSS.match(/\.app-tab\s*\{[^}]*\}/)?.[0] ?? "";

    expect(bar).toContain(`min-height: ${TAB_BAR_HEIGHT}`);
    expect(UPDATE_NOTICE_BOTTOM).toContain(TAB_BAR_HEIGHT);
    expect(UPDATE_NOTICE_BOTTOM).not.toBe("0");
  });

  it("still announces the update and offers the action", () => {
    const html = render();

    expect(html).toContain('role="status"');
    expect(html).toContain("A new version is available.");
    expect(html).toContain("Update");
  });
});
