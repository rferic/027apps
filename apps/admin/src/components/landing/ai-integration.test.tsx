import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/cookie-notice", () => ({ CookieNotice: () => null }));
vi.mock("@/components/landing/language-menu", () => ({ LanguageMenu: () => null }));

import { AiIntegration } from "./ai-integration";

const MCP_URL = "https://family.example.com/mcp";

function render(locale: "en" | "es" = "en"): string {
  return renderToStaticMarkup(<AiIntegration locale={locale} mcpUrl={MCP_URL} />);
}

describe("AI integration page", () => {
  it("shows the MCP address of this instance, never a hardcoded one", () => {
    const html = render();

    expect(html).toContain(MCP_URL);
    expect(html).not.toContain("027apps.ericrf.com");
  });

  it("answers the example questions a family would ask", () => {
    const html = render();

    expect(html).toContain("What tasks do I have pending?");
    expect(html).toContain("Note down a €20 dinner and split it with Alex.");
    expect(html).toContain("How much does Alex owe me?");
    // A fictitious name: the public page never shows a real person's name.
    expect(html).not.toContain("Javi");
  });

  it("walks through the four clients, all of them by OAuth", () => {
    const html = render();

    for (const client of ["Claude", "ChatGPT", "Gemini CLI", "OpenCode"]) {
      expect(html).toContain(client);
    }
    expect(html).toContain("Approve");
  });

  it("keeps keys out of the user flow and points administrators to the panel", () => {
    const html = render();

    // The user copy never sends anyone to create a key: the flow is sign in and approve.
    expect(html).toContain("There is no key to copy");
    expect(html).toContain('href="/panel/keys"');
    expect(html).toContain("For administrators");
  });

  it("explains what is granted, how to disconnect and links the FAQ", () => {
    const html = render();

    expect(html).toContain("Settings → Connections");
    expect(html).toContain('id="faq"');
    expect(html).toContain("read and write");
  });

  it("renders in the language of the request", () => {
    expect(render("es")).toContain("¿Qué tareas tengo pendientes?");
  });
});
