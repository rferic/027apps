import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppShell } from "./shell";

function render(theme: "system" | "light" | "dark", locale: "en" | "es" = "en"): string {
  return renderToStaticMarkup(
    <AppShell theme={theme} locale={locale}>
      <p>page content</p>
    </AppShell>,
  );
}

describe("AppShell", () => {
  it("renders the frame with the resolved language and its children", () => {
    const html = render("system", "es");

    expect(html).toContain('lang="es"');
    expect(html).toContain('class="app-frame"');
    expect(html).toContain("page content");
  });

  it("applies the resolved theme before the first paint", () => {
    expect(render("dark")).toContain('classList.toggle("dark",true)');
    expect(render("light")).toContain('classList.toggle("light",true)');
    expect(render("system")).toContain('classList.remove("dark","light")');
  });
});
