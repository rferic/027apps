import { describe, expect, it } from "vitest";
import { applyAppearance, localeCookie, type AppearanceRoot } from "./appearance";

function root(): AppearanceRoot & { classes: Set<string> } {
  const classes = new Set<string>();
  return {
    classes,
    lang: "en",
    style: { colorScheme: "" },
    classList: {
      toggle(name: string, force?: boolean) {
        if (force === undefined ? !classes.has(name) : force) classes.add(name);
        else classes.delete(name);
      },
    },
  };
}

describe("applyAppearance", () => {
  it("switches the theme classes and the document language at once", () => {
    const document = root();

    applyAppearance(document, { theme: "dark", locale: "eu" });

    expect(document.lang).toBe("eu");
    expect(document.classes.has("dark")).toBe(true);
    expect(document.classes.has("light")).toBe(false);
    expect(document.style.colorScheme).toBe("dark");
  });

  it("returns to the OS theme when the choice is system", () => {
    const document = root();
    applyAppearance(document, { theme: "light", locale: "es" });
    applyAppearance(document, { theme: "system", locale: "es" });

    expect(document.classes.has("light")).toBe(false);
    expect(document.classes.has("dark")).toBe(false);
    expect(document.style.colorScheme).toBe("");
  });
});

describe("localeCookie", () => {
  it("serializes a year-long preference cookie for the whole site", () => {
    expect(localeCookie("gl")).toBe("027_locale=gl; Path=/; SameSite=Lax; Max-Age=31536000");
  });
});
