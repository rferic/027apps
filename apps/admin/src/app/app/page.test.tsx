import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

import AppHomePage from "./page";

async function render(): Promise<string> {
  return renderToStaticMarkup(await AppHomePage());
}

describe("/app page", () => {
  it("shows the shell frame with its empty state", async () => {
    const html = await render();

    expect(html).toContain('lang="en"');
    expect(html).toContain("Your space");
    expect(html).toContain("Nothing here yet");
    expect(html).toContain("Your modules will appear here once they are active.");
  });

  it("explains how to install it on an iPhone", async () => {
    const html = await render();

    expect(html).toContain("Install it on your iPhone");
    expect(html).toContain("In Safari, open the Share menu and choose Add to Home Screen.");
  });
});
