import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({
  saveAppearanceAction: vi.fn(async () => ({ ok: true })),
}));

import { AppearanceForm, LOCALE_NAMES } from "./appearance-form";

describe("AppearanceForm", () => {
  it("lists the nine languages in their own language and the three themes", () => {
    const html = renderToStaticMarkup(
      <AppearanceForm
        theme="light"
        locale="ca"
        labels={{
          language: "Idioma",
          theme: "Tema",
          system: "Sistema",
          light: "Claro",
          dark: "Oscuro",
          failed: "No s'ha pogut desar. Torna-ho a provar.",
        }}
      />,
    );

    expect(LOCALE_NAMES).toHaveLength(9);
    for (const [, name] of LOCALE_NAMES) expect(html).toContain(name);
    expect(html).toContain('<option value="ca" selected="">');
    expect(html).toContain('<option value="light" selected="">');
    expect(html).toContain("Sistema");
    expect(html).toContain("Oscuro");
  });

  it("binds the selects to the labels that describe them", () => {
    const html = renderToStaticMarkup(
      <AppearanceForm
        theme="system"
        locale="en"
        labels={{
          language: "Language",
          theme: "Theme",
          system: "System",
          light: "Light",
          dark: "Dark",
          failed: "Could not save. Try again.",
        }}
      />,
    );

    expect(html).toContain('for="app-language"');
    expect(html).toContain("Language");
    expect(html).toContain('for="app-theme"');
    expect(html).toContain("Theme");
  });
});
