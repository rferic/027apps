import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { financesHomeLabels } from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import {
  FinancesMembersManager,
  FinancesBankReminderToggle,
  NewAccountSheet,
  NewBankAccountSheet,
} from "./home-forms";

const labels = financesHomeLabels(pwaTranslator("en"));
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
    <FinancesMembersManager
      accountId="11111111-1111-4111-8111-111111111111"
      accountName="Familia"
      viewerUserId="u-1"
      viewerRole={viewerRole}
      orphaned={orphaned}
      members={MEMBERS}
      actions={{ invite: noop, changeRole: noop, remove: noop, leave: noop, reset: noop }}
      labels={labels}
    />,
  );
}

describe("Finances home forms", () => {
  it("offers the owner the invite form, role changes, removal and leaving", () => {
    const html = renderMembers("owner");
    expect(html).toContain("Ana · You");
    expect(html).toContain("Luis");
    expect(html).toContain("Add member");
    expect(html).toContain("Save role");
    expect(html).toContain("Remove");
    expect(html).toContain("Leave group");
    expect(html).toContain("Clear imported data");
    // Self has a role badge, not a role form or a remove button.
    expect(html).toContain("app-fin-role-badge");
  });

  it("opens the clear-data sheet with the exact-name confirmation disabled until it matches", () => {
    const html = renderToStaticMarkup(
      <FinancesMembersManager
        accountId="11111111-1111-4111-8111-111111111111"
        accountName="Familia"
        viewerUserId="u-1"
        viewerRole="owner"
        orphaned={false}
        members={MEMBERS}
        actions={{ invite: noop, changeRole: noop, remove: noop, leave: noop, reset: noop }}
        labels={labels}
        initialResetOpen
      />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Type Familia to confirm");
    expect(html).toContain("permanently deletes all movements and import history of Familia");
    expect(html).toContain("The group, members, bank accounts, envelopes, rules and settings are kept.");
    expect(html).toMatch(/type="submit"[^>]*disabled=""/);
  });

  it("shows a non-owner the read-only note and only the leave action", () => {
    const html = renderMembers("member");
    expect(html).toContain("Only an owner can manage members.");
    expect(html).not.toContain("Add member");
    expect(html).not.toContain("Save role");
    expect(html).toContain("Leave group");
    expect(html).not.toContain("Clear imported data");
  });

  it("hides every action from a viewer and disables all writes for an orphaned account", () => {
    const viewer = renderMembers("viewer");
    expect(viewer).not.toContain("Leave group");
    expect(viewer).not.toContain("Add member");
    expect(viewer).not.toContain("Clear imported data");

    const orphaned = renderMembers("owner", true);
    expect(orphaned).toContain("This group has no active owner.");
    expect(orphaned).not.toContain("Add member");
    expect(orphaned).not.toContain("Leave group");
    expect(orphaned).not.toContain("Clear imported data");
  });

  it("renders the per-bank reminder switch enabled for writers and disabled for viewers", () => {
    const editable = renderToStaticMarkup(
      <FinancesBankReminderToggle
        accountId="11111111-1111-4111-8111-111111111111"
        bankAccountId="22222222-2222-4222-8222-222222222222"
        bankName="Cuenta nómina"
        enabled={false}
        action={noop}
        labels={labels}
      />,
    );
    expect(editable).toContain("Missing statement reminder");
    expect(editable).toContain('aria-label="Missing statement reminder · Cuenta nómina"');
    expect(editable).not.toMatch(/type="checkbox"[^>]*disabled/);

    const readOnly = renderToStaticMarkup(
      <FinancesBankReminderToggle
        accountId="11111111-1111-4111-8111-111111111111"
        bankAccountId="22222222-2222-4222-8222-222222222222"
        bankName="Cuenta nómina"
        enabled
        disabled
        action={noop}
        labels={labels}
      />,
    );
    expect(readOnly).toMatch(/type="checkbox"[^>]*disabled/);
  });

  it("renders the new-account and new-bank-account triggers", () => {
    const account = renderToStaticMarkup(
      <NewAccountSheet action={noop} currencies={["EUR", "USD"]} labels={labels} />,
    );
    expect(account).toContain("New group");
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

  it("lets the import screen relabel the triggers and render controlled sheets without a trigger", () => {
    const account = renderToStaticMarkup(
      <NewAccountSheet
        action={noop}
        currencies={["EUR", "USD"]}
        labels={labels}
        triggerLabel="Create group"
        triggerClassName="app-btn app-btn--primary"
      />,
    );
    expect(account).toContain("Create group");
    expect(account).toContain("app-btn--primary");
    const hidden = renderToStaticMarkup(
      <NewBankAccountSheet
        accountId="11111111-1111-4111-8111-111111111111"
        baseCurrency="EUR"
        action={noop}
        labels={labels}
        hideTrigger
      />,
    );
    expect(hidden).not.toContain("Add bank account");
    const opened = renderToStaticMarkup(
      <NewBankAccountSheet
        accountId="11111111-1111-4111-8111-111111111111"
        baseCurrency="EUR"
        action={noop}
        labels={labels}
        open
        hideTrigger
      />,
    );
    expect(opened).toContain('role="dialog"');
    expect(opened).toContain("Add bank account");
    expect(opened.match(/autoCapitalize="words"/g)?.length).toBe(2);
  });
});
