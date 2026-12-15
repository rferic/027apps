import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { finanzasHomeLabels } from "@/lib/app/finanzas-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { FinanzasMembersManager, NewAccountSheet, NewBankAccountSheet } from "./home-forms";

const labels = finanzasHomeLabels(pwaTranslator("en"));
const noop = vi.fn(async () => ({ status: "idle" as const }));

const MEMBERS = [
  {
    id: "m-1",
    account_id: "11111111-1111-4111-8111-111111111111",
    user_id: "u-1",
    role: "owner" as const,
    state: "active" as const,
    display_name: "Ana",
    email: "ana@example.com",
    joined_at: null,
    left_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "m-2",
    account_id: "11111111-1111-4111-8111-111111111111",
    user_id: "u-2",
    role: "member" as const,
    state: "active" as const,
    display_name: "Luis",
    email: "luis@example.com",
    joined_at: null,
    left_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
];

function renderMembers(viewerRole: "owner" | "member" | "viewer", orphaned = false): string {
  return renderToStaticMarkup(
    <FinanzasMembersManager
      accountId="11111111-1111-4111-8111-111111111111"
      viewerUserId="u-1"
      viewerRole={viewerRole}
      orphaned={orphaned}
      members={MEMBERS}
      actions={{ invite: noop, changeRole: noop, remove: noop, leave: noop }}
      labels={labels}
    />,
  );
}

describe("Finanzas home forms", () => {
  it("offers the owner the invite form, role changes, removal and leaving", () => {
    const html = renderMembers("owner");
    expect(html).toContain("Ana · You");
    expect(html).toContain("Luis");
    expect(html).toContain("Add member");
    expect(html).toContain("Save role");
    expect(html).toContain("Remove");
    expect(html).toContain("Leave account");
    // Self has a role badge, not a role form or a remove button.
    expect(html).toContain("app-fin-role-badge");
  });

  it("shows a non-owner the read-only note and only the leave action", () => {
    const html = renderMembers("member");
    expect(html).toContain("Only an owner can manage members.");
    expect(html).not.toContain("Add member");
    expect(html).not.toContain("Save role");
    expect(html).toContain("Leave account");
  });

  it("hides every action from a viewer and disables all writes for an orphaned account", () => {
    const viewer = renderMembers("viewer");
    expect(viewer).not.toContain("Leave account");
    expect(viewer).not.toContain("Add member");

    const orphaned = renderMembers("owner", true);
    expect(orphaned).toContain("This account has no active owner.");
    expect(orphaned).not.toContain("Add member");
    expect(orphaned).not.toContain("Leave account");
  });

  it("renders the new-account and new-bank-account triggers", () => {
    const account = renderToStaticMarkup(
      <NewAccountSheet action={noop} currencies={["EUR", "USD"]} labels={labels} />,
    );
    expect(account).toContain("New account");
    const bank = renderToStaticMarkup(
      <NewBankAccountSheet
        accountId="11111111-1111-4111-8111-111111111111"
        baseCurrency="EUR"
        action={noop}
        labels={labels}
      />,
    );
    expect(bank).toContain("Add bank account");
  });
});
