import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

import AppNotFound from "./not-found";

describe("/app not-found", () => {
  it("explains the missing screen and links back to the module grid", async () => {
    const html = renderToStaticMarkup(await AppNotFound());

    expect(html).toContain("Nothing here yet");
    expect(html).toContain("This module is not available.");
    expect(html).toContain('href="/app/modules"');
    expect(html).toContain("Back to modules");
  });
});
