import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pathname = { current: "/app" };

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
}));

import { activeTab, AppTabs } from "./tabs";

const LABELS = {
  navigation: "Main navigation",
  home: "Home",
  modules: "Modules",
  settings: "Settings",
};

function render(): string {
  return renderToStaticMarkup(<AppTabs labels={LABELS} />);
}

function links(html: string): string[] {
  return [...html.matchAll(/<a [^>]*>/g)].map((match) => match[0]);
}

function currentHref(html: string): string | undefined {
  const tag = links(html).find((link) => link.includes('aria-current="page"'));
  return tag?.match(/href="([^"]+)"/)?.[1];
}

beforeEach(() => {
  pathname.current = "/app";
});

describe("activeTab", () => {
  it("maps the three destinations", () => {
    expect(activeTab("/app")).toBe("home");
    expect(activeTab("/app/modules")).toBe("modules");
    expect(activeTab("/app/settings")).toBe("settings");
  });

  it("keeps the parent tab for nested module and settings routes", () => {
    expect(activeTab("/app/modules/owe-no/123")).toBe("modules");
    expect(activeTab("/app/settings/profile")).toBe("settings");
  });

  it("keeps Módulos highlighted on a module screen", () => {
    expect(activeTab("/app/owe-no")).toBe("modules");
    expect(activeTab("/app/owe-no/123")).toBe("modules");
    expect(activeTab("/app/todo")).toBe("modules");
  });

  it("tolerates a trailing slash and marks nothing outside the tabs", () => {
    expect(activeTab("/app/modules/")).toBe("modules");
    expect(activeTab("/app/offline")).toBeNull();
    expect(activeTab(null)).toBeNull();
  });
});

describe("AppTabs", () => {
  it("renders the three real destinations in the mockup order", () => {
    const html = render();
    const hrefs = links(html).map((tag) => tag.match(/href="([^"]+)"/)?.[1] ?? "");

    expect(hrefs).toEqual(["/app", "/app/modules", "/app/settings"]);
    expect(html).toContain('aria-label="Main navigation"');
    for (const label of ["Home", "Modules", "Settings"]) expect(html).toContain(label);
  });

  it("marks only the tab that owns the current pathname", () => {
    pathname.current = "/app/modules";
    const html = render();

    expect(links(html).filter((tag) => tag.includes('aria-current="page"'))).toHaveLength(1);
    expect(currentHref(html)).toBe("/app/modules");
  });

  it("highlights Inicio at the root and keeps the M3 structure", () => {
    const html = render();

    expect(currentHref(html)).toBe("/app");
    expect(html).toContain('class="app-tabs"');
    expect(html).toContain('class="app-tab-indicator"');
    expect(html).toContain('class="app-tab-label"');
  });

  it("marks no tab on a route outside the three", () => {
    pathname.current = "/app/offline";

    expect(links(render()).some((tag) => tag.includes('aria-current="page"'))).toBe(false);
  });
});
