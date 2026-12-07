import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IosAppEntry } from "./ios-entry";

describe("iOS app entry", () => {
  it("links to the web app with its copy", () => {
    const html = renderToStaticMarkup(
      <IosAppEntry title="027Apps on your iPhone" body="Opens the web app." action="Open the app" />,
    );

    expect(html).toContain('href="/app"');
    expect(html).toContain("027Apps on your iPhone");
    expect(html).toContain("Opens the web app.");
    expect(html).toContain("Open the app");
    expect(html).toContain('class="ios-entry"');
  });
});
