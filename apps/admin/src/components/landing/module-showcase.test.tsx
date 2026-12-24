import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CaptureFigure, ModuleShowcase } from "./module-showcase";

describe("module showcase", () => {
  it("renders both themes of every capture, never a filter over one image", () => {
    const html = renderToStaticMarkup(
      <ModuleShowcase
        hero={{
          light: "/showcase/hero-light.png",
          dark: "/showcase/hero-dark.png",
          alt: "OweNo · the group",
          caption: "The group, day by day",
        }}
        shots={[
          {
            light: "/showcase/groups-light.png",
            dark: "/showcase/groups-dark.png",
            alt: "OweNo · groups",
            label: "Groups",
          },
          {
            light: "/showcase/balances-light.png",
            dark: "/showcase/balances-dark.png",
            alt: "OweNo · balances",
            label: "Balances",
          },
        ]}
      />,
    );

    for (const src of [
      "/showcase/hero-light.png",
      "/showcase/hero-dark.png",
      "/showcase/groups-light.png",
      "/showcase/groups-dark.png",
      "/showcase/balances-light.png",
      "/showcase/balances-dark.png",
    ]) {
      expect(html).toContain(`src="${src}"`);
    }
    // Two shots after the hero, each with its light and dark image.
    expect(html.match(/showcase-shot showcase-shot-light/g)).toHaveLength(3);
    expect(html.match(/showcase-shot showcase-shot-dark/g)).toHaveLength(3);
    expect(html).toContain("The group, day by day");
    expect(html).toContain("Groups");
    // The pair is chosen in CSS; the image itself is never tinted or darkened.
    expect(html).not.toContain("filter");
  });

  it("renders a single capture with both themes, its label and the panel sizing class", () => {
    const html = renderToStaticMarkup(
      <CaptureFigure
        className="is-panel"
        shot={{
          light: "/showcase/papers-list-light.png",
          dark: "/showcase/papers-list-dark.png",
          alt: "Papers · Expiring soon",
          label: "Papers",
        }}
      />,
    );

    expect(html).toContain('class="showcase-single is-panel"');
    expect(html).toContain('src="/showcase/papers-list-light.png"');
    expect(html).toContain('src="/showcase/papers-list-dark.png"');
    expect(html).toContain('alt="Papers · Expiring soon"');
    expect(html).toContain("<figcaption>Papers</figcaption>");
    expect(html.match(/showcase-shot showcase-shot-light/g)).toHaveLength(1);
    expect(html.match(/showcase-shot showcase-shot-dark/g)).toHaveLength(1);
  });
});
