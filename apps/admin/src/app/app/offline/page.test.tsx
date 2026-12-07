import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

import AppOfflinePage from "./page";

async function render(): Promise<string> {
  return renderToStaticMarkup(await AppOfflinePage());
}

describe("/app/offline page", () => {
  it("explains the missing network without inventing data", async () => {
    const html = await render();

    expect(html).toContain("No connection");
    expect(html).toContain(
      "The shell is saved. Balances, tasks and movements come back when you reconnect.",
    );
    expect(html).not.toContain("<li");
    expect(html).not.toContain("€");
  });

  it("offers a retry that works without JavaScript", async () => {
    const html = await render();

    expect(html).toContain('href="/app"');
    expect(html).toContain("Try again");
  });
});
