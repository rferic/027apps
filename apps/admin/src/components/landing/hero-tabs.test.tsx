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

  it("keeps the first of seven tabs selected and the other six hidden", () => {
    const tabs = [
      { id: "overview", label: "Overview", light: "/showcase/home-light.png", dark: "/showcase/home-dark.png", alt: "Overview" },
      { id: "owe-no", label: "OweNo", light: "/showcase/owe-no-activity-light.png", dark: "/showcase/owe-no-activity-dark.png", alt: "OweNo" },
      { id: "notnow", label: "NotNow", light: "/showcase/todo-tasks-light.png", dark: "/showcase/todo-tasks-dark.png", alt: "NotNow" },
      { id: "finances", label: "Finances", light: "/showcase/finances-overview-light.png", dark: "/showcase/finances-overview-dark.png", alt: "Finances" },
      { id: "dates", label: "Dates", light: "/showcase/dates-upcoming-light.png", dark: "/showcase/dates-upcoming-dark.png", alt: "Dates" },
      { id: "papers", label: "Papers", light: "/showcase/papers-list-light.png", dark: "/showcase/papers-list-dark.png", alt: "Papers" },
      { id: "members", label: "Members", light: "/showcase/admin-people-light.png", dark: "/showcase/admin-people-dark.png", alt: "Members" },
    ];
    const html = renderToStaticMarkup(<HeroTabs label="App screens" tabs={tabs} />);

    expect(html.match(/role="tab"/g)).toHaveLength(7);
    expect(html.match(/role="tabpanel"/g)).toHaveLength(7);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html.match(/aria-selected="false"/g)).toHaveLength(6);
    expect(html.match(/hidden=""/g)).toHaveLength(6);
    for (const tab of tabs) {
      expect(html).toContain(`src="${tab.light}"`);
      expect(html).toContain(`src="${tab.dark}"`);
    }
  });
});
