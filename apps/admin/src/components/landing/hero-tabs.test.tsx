import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HeroTabs } from "./hero-tabs";

describe("hero tabs", () => {
  it("renders one visible real capture, the rest hidden, and a logo on the module tab", () => {
    const html = renderToStaticMarkup(
      <HeroTabs
        label="App screens"
        tabs={[
          {
            id: "overview",
            label: "Overview",
            light: "/showcase/home-light.png",
            dark: "/showcase/home-dark.png",
            alt: "027Apps · Home",
          },
          {
            id: "owe-no",
            label: "OweNo",
            logo: { markup: "<circle cx=\"12\" cy=\"12\" r=\"6\" />", color: "var(--module-emerald)" },
            light: "/showcase/owe-no-activity-light.png",
            dark: "/showcase/owe-no-activity-dark.png",
            alt: "OweNo · the group",
          },
        ]}
      />,
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="App screens"');
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-controls="hero-panel-overview"');
    expect(html).toContain('aria-controls="hero-panel-owe-no"');
    expect(html).toContain('id="hero-panel-overview"');
    expect(html).toContain('id="hero-panel-owe-no"');
    // The first panel is the progressive baseline; the second waits for JS.
    expect(html.match(/role="tabpanel"/g)).toHaveLength(2);
    expect(html).toContain('hidden=""');
    expect(html).toContain('src="/showcase/home-light.png"');
    expect(html).toContain('src="/showcase/owe-no-activity-dark.png"');
    // The module tab carries the package mark, not only text.
    expect(html).toContain("hero-tab-logo");
    expect(html).toContain("<circle");
  });
});
