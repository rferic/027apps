import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadOweGroup: vi.fn(),
  loadOweImportMapping: vi.fn(),
  previewOweImportAction: vi.fn(),
  commitOweImportAction: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/owe-no", () => ({
  loadOweGroup: mocks.loadOweGroup,
  loadOweImportMapping: mocks.loadOweImportMapping,
}));
vi.mock("@/app/app/owe-no/actions", () => ({
  previewOweImportAction: mocks.previewOweImportAction,
  commitOweImportAction: mocks.commitOweImportAction,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import OweNoImportPage from "./page";

const GROUP_ID = "11111111-1111-4111-8111-111111111111";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

const GROUP = {
  id: GROUP_ID,
  name: "🏠 Casa",
  currency: "EUR",
  archived: false,
  created_by: "u-1",
  members: 4,
  role: "active" as const,
  balanceMinor: 0,
};

async function render(id = GROUP_ID): Promise<string> {
  return renderToStaticMarkup(await OweNoImportPage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadOweGroup.mockResolvedValue(GROUP);
  mocks.loadOweImportMapping.mockResolvedValue([
    { id: "m-1", display_name: "Ana Ruiz", kind: "member", email: "ana@example.com" },
  ]);
});

describe("/app/owe-no/[id]/import", () => {
  it("offers the browser's file picker and names the format", async () => {
    const html = await render();

    expect(html).toContain("Import from Splitwise");
    expect(html).toContain('type="file"');
    expect(html).toContain('accept=".csv,text/csv"');
    expect(html).toContain("Choose file");
    expect(html).toContain("CSV format, up to 2 MB.");
    expect(html).toContain("Nothing is written until you confirm.");
    // Before a preview there is nothing to confirm: cancel writes nothing.
    expect(html).not.toContain("Confirm import");
    expect(mocks.loadOweImportMapping).toHaveBeenCalledWith(USER.id, GROUP_ID);
  });

  it("explains the refusal to a member who did not create the group", async () => {
    mocks.loadOweGroup.mockResolvedValue({ ...GROUP, created_by: "u-2" });

    const html = await render();

    expect(html).toContain("creator can import.");
    expect(html).not.toContain('type="file"');
    // The mapping directory is the creator's: never read it for anyone else.
    expect(mocks.loadOweImportMapping).not.toHaveBeenCalled();
  });

  it("answers a readable 404 for a malformed or unreadable group", async () => {
    await expect(render("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadOweGroup).not.toHaveBeenCalled();

    mocks.loadOweGroup.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("does not render the import when there is no session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(render()).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.loadOweGroup).not.toHaveBeenCalled();
  });
});
