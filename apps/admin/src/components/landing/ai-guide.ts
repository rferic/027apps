/**
 * The catalogue of AI clients and the state of the guide dialog. It carries no
 * JSX: the public page builds it on the server with its own language and hands
 * the serialisable result to the client component that opens the guide.
 */

/** One step of a guide: a sentence, optionally followed by a command or JSON. */
export interface GuideStep {
  text: string;
  code?: string;
}

/** A way to use the same client (web and desktop, CLI, editor…). */
export interface GuideVariant {
  id: string;
  label: string;
  steps: GuideStep[];
}

/** One client of the catalogue, with every variant its app supports. */
export interface GuideClient {
  id: ClientId;
  name: string;
  /** "Connect Claude", translated where the dictionary lives (the server). */
  title: string;
  summary: string;
  /** A fact the guide adds under the steps (Gemini's app, other clients). */
  note?: string;
  variants: GuideVariant[];
}

export type ClientId =
  | "claude"
  | "chatgpt"
  | "gemini"
  | "opencode"
  | "cursor"
  | "orca"
  | "other";

/** What the dialog shows: which client, and which of its variants. */
export interface GuideSelection {
  client: ClientId;
  variant: number;
}

/** Opening a client always starts on its first variant. */
export function openSelection(client: ClientId): GuideSelection {
  return { client, variant: 0 };
}

/** Changing the variant keeps the client: the dialog never closes to switch. */
export function switchVariant(selection: GuideSelection, variant: number): GuideSelection {
  return { ...selection, variant };
}

/** The seven clients, built in the page's language and with this instance's address. */
export function buildClients(
  t: (text: string, params?: Record<string, string | number>) => string,
  mcpUrl: string,
): GuideClient[] {
  const terminalNote = t("The first time you use it, the browser opens to sign in and approve.");
  return [
    {
      id: "claude",
      name: "Claude",
      summary: t("Desktop app and CLI"),
      title: t("Connect {client}", { client: "Claude" }),
      variants: [
        {
          id: "web",
          label: t("Web and desktop"),
          steps: [
            { text: t("Open Settings → Connectors → Add custom connector.") },
            { text: t("Paste this address in the URL field.") },
            { text: t("Choose Connect, sign in to 027apps and approve what it asks for.") },
          ],
        },
        {
          id: "code",
          label: t("Claude Code"),
          steps: [
            {
              text: t("Add the server from your terminal:"),
              code: `claude mcp add --transport http 027apps ${mcpUrl}`,
            },
            { text: t("Then run /mcp in Claude Code to sign in and approve.") },
          ],
        },
      ],
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      summary: t("Web and Codex"),
      title: t("Connect {client}", { client: "ChatGPT" }),
      variants: [
        {
          id: "web",
          label: t("ChatGPT web"),
          steps: [
            { text: t("Open Settings → Connectors → Advanced and turn on Developer mode.") },
            { text: t("Choose Create, paste this address and pick OAuth.") },
            { text: t("Choose Connect, sign in to 027apps and approve what it asks for.") },
          ],
        },
        {
          id: "codex",
          label: "Codex",
          steps: [
            {
              text: t("Add the server from your terminal:"),
              code: `codex mcp add 027apps --url ${mcpUrl}`,
            },
            { text: terminalNote },
          ],
        },
      ],
    },
    {
      id: "gemini",
      name: "Gemini",
      summary: t("Command line"),
      title: t("Connect {client}", { client: "Gemini" }),
      note: t(
        "The Gemini app still does not accept custom connectors. For now, connect from Gemini CLI.",
      ),
      variants: [
        {
          id: "cli",
          label: t("Gemini CLI"),
          steps: [
            { text: t("Add a remote MCP server in Gemini CLI with this address.") },
            { text: t("Answer the sign-in in the browser and approve what it asks for.") },
          ],
        },
      ],
    },
    {
      id: "opencode",
      name: "OpenCode",
      summary: t("Terminal"),
      title: t("Connect {client}", { client: "OpenCode" }),
      variants: [
        {
          id: "config",
          label: "opencode.json",
          steps: [
            {
              text: t("Add this server to opencode.json:"),
              code: [
                  "{",
                  '  "mcp": {',
                  '    "027apps": {',
                  '      "type": "remote",',
                  `      "url": "${mcpUrl}"`,
                  "    }",
                  "  }",
                  "}",
                ].join("\n"),
            },
            { text: terminalNote },
          ],
        },
      ],
    },
    {
      id: "cursor",
      name: "Cursor",
      summary: t("Editor"),
      title: t("Connect {client}", { client: "Cursor" }),
      variants: [
        {
          id: "config",
          label: "mcp.json",
          steps: [
            {
              text: t("Add this server to ~/.cursor/mcp.json:"),
              code: [
                  "{",
                  '  "mcpServers": {',
                  '    "027apps": {',
                  `      "url": "${mcpUrl}"`,
                  "    }",
                  "  }",
                  "}",
                ].join("\n"),
            },
            { text: t("Cursor asks you to sign in the first time you use it.") },
          ],
        },
      ],
    },
    {
      id: "orca",
      name: "Orca",
      summary: t("Desktop IDE"),
      title: t("Connect {client}", { client: "Orca" }),
      variants: [
        {
          id: "settings",
          label: t("Settings → MCP servers"),
          steps: [
            {
              text: t(
                "Open Settings → MCP servers. Orca lists the servers it inherits from Claude Code and Codex.",
              ),
            },
            {
              text: t("Add the server with Claude Code's command:"),
              code: `claude mcp add --transport http 027apps ${mcpUrl}`,
            },
            {
              text: t(
                "Orca lists it (orca mcp list). The first time you use it, the browser opens to sign in and approve.",
              ),
            },
          ],
        },
      ],
    },
    {
      id: "other",
      name: t("Other MCP client"),
      summary: t("Any MCP client"),
      title: t("Connect {client}", { client: t("Other MCP client") }),
      note: t(
        "If it implements OAuth 2.1 with Protected Resource Metadata, it finds the rest on its own.",
      ),
      variants: [
        {
          id: "url",
          label: "URL",
          steps: [
            { text: t("Add this address as a remote MCP server in your client.") },
            { text: t("Sign in to 027apps in the browser and approve what it asks for.") },
          ],
        },
      ],
    },
  ];
}

