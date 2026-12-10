import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/cookie-notice", () => ({ CookieNotice: () => null }));
vi.mock("@/components/landing/language-menu", () => ({ LanguageMenu: () => null }));

import { translator } from "@/lib/landing/i18n";
import type { Locale } from "@027apps/i18n/types.js";
import { AiClients, AiClientGuide } from "./ai-clients";
import { buildClients, openSelection, switchVariant, type ClientId } from "./ai-guide";
import { AiIntegration } from "./ai-integration";

const MCP_URL = "https://family.example.com/mcp";

function render(locale: "en" | "es" = "en"): string {
  return renderToStaticMarkup(<AiIntegration locale={locale} mcpUrl={MCP_URL} />);
}

function guideLabels(locale: Locale = "en") {
  const t = translator(locale);
  return {
    close: t("Close"),
    copy: t("Copy"),
    copied: t("Copied"),
    variants: t("Where you use it"),
    address: t("Instance address"),
    disconnect: t("Disconnect in Settings → Connections"),
  };
}

function renderGuide(client: ClientId, variant: number, locale: Locale = "en"): string {
  const t = translator(locale);
  return renderToStaticMarkup(
    <AiClientGuide
      dialogRef={{ current: null }}
      selection={{ client, variant }}
      clients={buildClients(t, MCP_URL)}
      mcpUrl={MCP_URL}
      labels={guideLabels(locale)}
      onClose={() => {}}
      onDialogClose={() => {}}
      onSelectVariant={() => {}}
    />,
  );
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

  it("renders the seven clients as cards that open a guide", () => {
    const html = render();

    for (const client of [
      "Claude",
      "ChatGPT",
      "Gemini",
      "OpenCode",
      "Cursor",
      "Orca",
      "Other MCP client",
    ]) {
      expect(html).toContain(client);
    }
    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(7);
    expect(html).toContain("Desktop app and CLI");
    expect(html).toContain("Any MCP client");
  });

  it("keeps keys out of the user flow and points administrators to the panel", () => {
    const html = render();

    // The user copy never sends anyone to create a key: the flow is sign in and approve.
    expect(html).toContain("OAuth · no keys");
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

describe("connection guide", () => {
  it("renders one card per client", () => {
    const html = renderToStaticMarkup(
      <AiClients
        clients={buildClients(translator("en"), MCP_URL)}
        mcpUrl={MCP_URL}
        labels={guideLabels()}
      />,
    );

    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(7);
    expect(html).toContain("OpenCode");
  });

  it("opens with the chosen client and the accessible dialog contract", () => {
    const html = renderGuide("claude", 0);

    expect(html).toContain("<dialog");
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="ai-guide-title"');
    expect(html).toContain('id="ai-guide-title"');
    // A negative tabindex lets the effect move the initial focus to the dialog.
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("Connect Claude");
    expect(html).toContain("Open Settings → Connectors → Add custom connector.");
    expect(html).not.toContain("codex mcp add");
  });

  it("switches the variant without leaving the client", () => {
    const web = renderGuide("claude", 0);
    const code = renderGuide("claude", 1);

    expect(web).not.toContain("claude mcp add");
    expect(web).toContain("Open Settings → Connectors → Add custom connector.");

    // The same client, the other way of using it: the Codex command never appears.
    expect(code).toContain("Connect Claude");
    expect(code).toContain(`claude mcp add --transport http 027apps ${MCP_URL}`);
    expect(code).toContain("/mcp");
    expect(code).not.toContain("Open Settings → Connectors → Add custom connector.");
    expect(switchVariant({ client: "claude", variant: 0 }, 1)).toEqual({
      client: "claude",
      variant: 1,
    });
  });

  it("starts every guide on its first variant", () => {
    expect(openSelection("chatgpt")).toEqual({ client: "chatgpt", variant: 0 });
  });

  it("shows ChatGPT web with OAuth and Codex as the other variant", () => {
    const web = renderGuide("chatgpt", 0);
    const codex = renderGuide("chatgpt", 1);

    expect(web).toContain("Open Settings → Connectors → Advanced and turn on Developer mode.");
    expect(web).toContain("pick OAuth");
    expect(web).not.toContain("codex mcp add");
    expect(codex).toContain(`codex mcp add 027apps --url ${MCP_URL}`);
  });

  it("keeps Gemini on the CLI and explains the app does not accept connectors", () => {
    const html = renderGuide("gemini", 0);

    expect(html).toContain("Gemini CLI");
    expect(html).toContain("The Gemini app still does not accept custom connectors.");
    // One variant: no selector to switch.
    expect(html).not.toContain('aria-pressed="true"');
  });

  it("shows Orca inheriting the server from Claude Code and listing it in its settings", () => {
    const html = renderGuide("orca", 0);

    expect(html).toContain("Connect Orca");
    expect(html).toContain("Open Settings → MCP servers.");
    expect(html).toContain("Claude Code and Codex");
    expect(html).toContain(`claude mcp add --transport http 027apps ${MCP_URL}`);
    expect(html).toContain("orca mcp list");
    // One variant: the settings screen where Orca lists what it inherits.
    expect(html).toContain("Settings → MCP servers");
    expect(html).not.toContain('aria-pressed="true"');
  });

  it("gives OpenCode and Cursor their settings file with the remote URL", () => {
    const opencode = renderGuide("opencode", 0);
    const cursor = renderGuide("cursor", 0);

    expect(opencode).toContain("&quot;type&quot;: &quot;remote&quot;");
    expect(opencode).toContain(MCP_URL);
    expect(cursor).toContain("~/.cursor/mcp.json");
    expect(cursor).toContain("&quot;url&quot;");
  });

  it("leaves the address ready to copy and links the disconnect screen", () => {
    const html = renderGuide("other", 0);

    expect(html).toContain(MCP_URL);
    expect(html).toContain("Copy");
    expect(html).toContain('href="/app/settings/connections"');
    expect(html).toContain("Protected Resource Metadata");
  });

  it("renders the guide in the language of the request", () => {
    const html = renderGuide("claude", 1, "es");

    expect(html).toContain("Conectar Claude");
    expect(html).toContain("claude mcp add --transport http 027apps");
  });
});
