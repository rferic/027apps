import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModuleLogo } from "./module-logo";

describe("module logo", () => {
  it("renders the module's own mark from its package, tinted with its slot", () => {
    const oweNo = renderToStaticMarkup(<ModuleLogo moduleKey="owe-no" size={16} />);
    const notNow = renderToStaticMarkup(<ModuleLogo moduleKey="todo" size={16} />);
    const papers = renderToStaticMarkup(<ModuleLogo moduleKey="papers" size={16} />);
    for (const html of [oweNo, notNow, papers]) {
      expect(html).toMatch(/<svg[^>]*width="16"[^>]*height="16"/);
      expect(html).toContain('viewBox="0 0 24 24"');
      expect(html).toContain('aria-hidden="true"');
    }
    expect(oweNo).toContain("var(--module-emerald)");
    expect(notNow).toContain("var(--module-indigo)");
    expect(papers).toContain("var(--module-cyan)");
    // The package logo, never a generic line icon: all carry filled paths.
    expect(oweNo).toContain("<circle");
    expect(notNow).toContain('fill-rule="evenodd"');
    // Papers ships only its branding icon.svg: it is used as the mark.
    expect(papers).toContain('fill-rule="evenodd"');
    expect(papers).toContain("<path");
  });
});
