import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/module-mutations", () => ({
  upgradeModule: vi.fn(),
}));

import { ModuleUpdateButton } from "./module-update-button";

describe("ModuleUpdateButton", () => {
  it("offers the packaged version and stays enabled when idle", () => {
    const html = renderToStaticMarkup(
      <ModuleUpdateButton moduleKey="finances" version="1.8.0" messages={{}} />,
    );

    expect(html).toContain("Update v1.8.0");
    expect(html).not.toMatch(/<button[^>]*\sdisabled=""/);
    expect(html).not.toContain('role="alert"');
  });

  it("lifts the action above a clickable table row", () => {
    const html = renderToStaticMarkup(
      <ModuleUpdateButton moduleKey="finances" version="1.8.0" messages={{}} />,
    );

    expect(html).toContain("pointer-events-auto");
    expect(html).toContain("z-10");
  });
});
