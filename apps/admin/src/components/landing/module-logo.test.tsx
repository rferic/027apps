import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModuleLogo } from "./module-logo";

describe("module logo", () => {
  it("renders the module's own mark from its package, tinted with its slot", () => {
    const oweNo = renderToStaticMarkup(<ModuleLogo moduleKey="owe-no" size={16} />);
    const notNow = renderToStaticMarkup(<ModuleLogo moduleKey="todo" size={16} />);
    const finances = renderToStaticMarkup(<ModuleLogo moduleKey="finances" size={16} />);
    const dates = renderToStaticMarkup(<ModuleLogo moduleKey="dates" size={16} />);
    const papers = renderToStaticMarkup(<ModuleLogo moduleKey="papers" size={16} />);
    const routines = renderToStaticMarkup(<ModuleLogo moduleKey="routines" size={16} />);
    for (const html of [oweNo, notNow, finances, dates, papers, routines]) {
      expect(html).toMatch(/<svg[^>]*width="16"[^>]*height="16"/);
      expect(html).toContain('viewBox="0 0 24 24"');
      expect(html).toContain('aria-hidden="true"');
    }
    expect(oweNo).toContain("var(--module-emerald)");
    expect(notNow).toContain("var(--module-indigo)");
    expect(finances).toContain("var(--module-graphite)");
    expect(dates).toContain("var(--module-fuchsia)");
    expect(papers).toContain("var(--module-cyan)");
    expect(routines).toContain("var(--module-amber)");
    // The package logo, never a generic line icon: all carry filled paths.
    expect(oweNo).toContain("<circle");
    expect(notNow).toContain('fill-rule="evenodd"');
    // Finances ships its monochrome icon.svg and no separate logo.svg.
    expect(finances).toContain("<rect");
    expect(finances).toContain("<circle");
    // Dates ships only its branding icon.svg: it is used as the mark.
    expect(dates).toContain('fill-rule="evenodd"');
    expect(dates).toContain("<rect");
    // Papers ships only its branding icon.svg: it is used as the mark.
    expect(papers).toContain('fill-rule="evenodd"');
    expect(papers).toContain("<path");
    // Routines ships only its branding icon.svg (the A1 cycle mark).
    expect(routines).toContain('fill-rule="evenodd"');
    expect(routines).toContain("<path");
  });
});
