import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ClientLogo, clientIconClass } from "./client-logo";
import type { ClientId } from "./ai-guide";

const CLIENTS: ClientId[] = [
  "claude",
  "chatgpt",
  "gemini",
  "opencode",
  "cursor",
  "orca",
  "other",
];

function render(id: ClientId): string {
  return renderToStaticMarkup(<ClientLogo id={id} />);
}

describe("client logos", () => {
  it("draws a mark for every client", () => {
    for (const id of CLIENTS) {
      expect(render(id)).toContain("<svg");
    }
  });

  it("paints the official brand colour instead of the card's text colour", () => {
    // Claude's mark is the only one that is orange; a monochrome path would
    // disappear into the dark card and stop looking like the product.
    expect(render("claude")).toContain("var(--brand-claude)");
    // ChatGPT and Cursor are black marks: they are drawn in their black on a
    // light tile, never in the card's accent.
    expect(render("chatgpt")).toContain("var(--brand-openai)");
    expect(render("cursor")).toContain("var(--brand-openai)");
    // Gemini keeps Google's four-point star with its own gradient.
    const gemini = render("gemini");
    expect(gemini).toContain("linearGradient");
    expect(gemini).toContain("var(--brand-gemini-blue)");
  });

  it("keeps the fallback client a neutral mark, not a brand", () => {
    for (const id of ["orca", "other"] as const) {
      const html = render(id);

      expect(html).toContain("currentColor");
      expect(html).not.toContain("--brand-claude");
      expect(html).not.toContain("--brand-gemini-blue");
    }
  });

  it("gives OpenCode the dark tile its white mark is drawn for", () => {
    expect(clientIconClass("opencode")).toContain("client-icon--opencode");
    expect(clientIconClass("claude")).toBe("client-icon");
    expect(clientIconClass("orca")).toBe("client-icon");
    expect(clientIconClass("other")).toBe("client-icon");
  });
});
