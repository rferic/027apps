"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { AccountView } from "@027apps/finances/accounts.js";
import type { MemberRole, MemberView } from "@027apps/finances/members.js";
import { FailureAlert } from "@/components/finances/import-review";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, inputClass } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import {
  freshIdempotencyKey,
  requestAssignOwner,
  requestChangeMemberRole,
  requestInviteMember,
  requestLeaveAccount,
  requestListMembers,
  requestRemoveMember,
  type FinancesFailure,
} from "@/lib/finances-client";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface FinancesMembersManagerProps {
  account: AccountView;
  members: MemberView[];
  currentUserId: string;
  isSuperAdmin: boolean;
  messages: TranslationMap;
  locale: Locale;
}

function roleLabel(role: MemberRole, tr: Translate): string {
  if (role === "owner") return tr("Owner");
  if (role === "member") return tr("Member");
  return tr("Viewer");
}

/**
 * Members of one shared account: owner adds by email (generic response),
 * changes roles, removes and leaves; the last effective owner is protected by
 * the module; a super_admin assigns an owner to an orphaned account.
 */
// The component owns the member row actions and the orphaned-account form.
// eslint-disable-next-line complexity
export function FinancesMembersManager({
  account,
  members: initialMembers,
  currentUserId,
  isSuperAdmin,
  messages,
}: FinancesMembersManagerProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [members, setMembers] = useState<MemberView[]>(initialMembers);
  const [orphaned, setOrphaned] = useState(account.orphaned);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<MemberRole>("member");
  const [ownerEmail, setOwnerEmail] = useState("");

  const me = members.find((member) => member.user_id === currentUserId) ?? null;
  const canManage = me?.role === "owner" && !orphaned;
  const canLeave = me !== null && me.role !== "viewer" && !orphaned;

  async function reloadMembers(accountId: string) {
    const result = await requestListMembers(accountId);
    if (result.ok) setMembers(result.value);
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const result = await requestInviteMember(account.id, { email, role: inviteRole });
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setEmail("");
    setNotice(tr("If that person has an account, they are now a member."));
    await reloadMembers(account.id);
  }

  async function changeRole(member: MemberView, role: MemberRole) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const result = await requestChangeMemberRole(account.id, member.id, role);
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setMembers((current) =>
      current.map((entry) => (entry.id === member.id ? result.value : entry)),
    );
  }

  async function remove(member: MemberView) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const result = await requestRemoveMember(account.id, member.id);
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setMembers((current) => current.filter((entry) => entry.id !== member.id));
  }

  async function leave() {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const result = await requestLeaveAccount(account.id);
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setMembers((current) => current.filter((entry) => entry.id !== me?.id));
    setNotice(tr("You left the account."));
  }

  async function assignOwner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const result = await requestAssignOwner(account.id, ownerEmail, freshIdempotencyKey());
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setOwnerEmail("");
    setOrphaned(false);
    setNotice(tr("The account now has an owner."));
    await reloadMembers(account.id);
  }

  return (
    <section aria-labelledby="finances-members-title" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 id="finances-members-title" className="text-sm font-bold">
          {tr("Members of {name}", { name: account.name })}
        </h2>
        <p className="text-xs text-muted-foreground">
          {tr("Members of a shared account and their role.")}{" "}
          <Link
            href="/panel/invitations"
            className="font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {tr("Invite people without an account from Invitations.")}
          </Link>
        </p>
      </header>

      {orphaned ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-xs"
        >
          <p className="font-semibold">{tr("This account has no active owner.")}</p>
          <p className="text-muted-foreground">
            {isSuperAdmin
              ? tr("As a super administrator you can assign a new owner by email.")
              : tr("A super administrator must assign a new owner before it can be managed.")}
          </p>
        </div>
      ) : null}

      {notice ? (
        <p role="status" className="rounded-control border border-border bg-muted px-3 py-2 text-xs">
          {notice}
        </p>
      ) : null}
      {failure ? <FailureAlert failure={failure} messages={messages} /> : null}

      {orphaned && isSuperAdmin ? (
        <form
          onSubmit={assignOwner}
          className="flex flex-wrap items-end gap-2 rounded-card border border-border bg-surface p-4"
        >
          <FormField id="finances-owner-email" label={tr("Assign owner by email")}>
            <input
              id="finances-owner-email"
              type="email"
              className={inputClass}
              value={ownerEmail}
              required
              onChange={(event) => setOwnerEmail(event.target.value)}
            />
          </FormField>
          <Button
            type="submit"
            className="min-h-11"
            data-testid="finances-assign-owner"
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? tr("Saving…") : tr("Assign owner")}
          </Button>
        </form>
      ) : null}

      <div className="overflow-x-auto rounded-card border border-border bg-surface p-3">
        <table className="w-full text-left text-xs">
          <caption className="sr-only">{tr("Members")}</caption>
          <thead className="text-[11px] uppercase text-muted-foreground">
            <tr>
              <th scope="col" className="px-2 py-2">{tr("Member")}</th>
              <th scope="col" className="px-2 py-2">{tr("Email")}</th>
              <th scope="col" className="px-2 py-2">{tr("Role")}</th>
              <th scope="col" className="px-2 py-2">{tr("Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.id} data-testid={`finances-member-${member.id}`} className="border-t border-border">
                <td className="px-2 py-2 font-semibold">
                  {member.display_name || member.email || tr("Unknown member")}
                  {member.user_id ? null : (
                    <Badge variant="neutral" className="ml-2">{tr("No account")}</Badge>
                  )}
                </td>
                <td className="px-2 py-2 text-muted-foreground">{member.email ?? "—"}</td>
                <td className="px-2 py-2">
                  {canManage && member.user_id ? (
                    <Select
                      aria-label={tr("Role")}
                      className="min-w-32"
                      value={member.role}
                      disabled={busy}
                      onChange={(event) => void changeRole(member, event.target.value as MemberRole)}
                    >
                      <option value="owner">{tr("Owner")}</option>
                      <option value="member">{tr("Member")}</option>
                      <option value="viewer">{tr("Viewer")}</option>
                    </Select>
                  ) : (
                    roleLabel(member.role, tr)
                  )}
                </td>
                <td className="px-2 py-2">
                  {canManage && member.user_id !== currentUserId ? (
                    <Button
                      type="button"
                      variant="destructive"
                      className="min-h-11"
                      data-testid={`finances-remove-member-${member.id}`}
                      disabled={busy}
                      onClick={() => void remove(member)}
                    >
                      {tr("Remove")}
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {canManage ? (
        <form
          onSubmit={invite}
          className="flex flex-wrap items-end gap-2 rounded-card border border-border bg-surface p-4"
        >
          <FormField id="finances-member-email" label={tr("Add member by email")}>
            <input
              id="finances-member-email"
              type="email"
              className={inputClass}
              value={email}
              required
              onChange={(event) => setEmail(event.target.value)}
            />
          </FormField>
          <FormField id="finances-member-role" label={tr("Role")}>
            <Select
              id="finances-member-role"
              value={inviteRole}
              onChange={(event) => setInviteRole(event.target.value as MemberRole)}
            >
              <option value="member">{tr("Member")}</option>
              <option value="owner">{tr("Owner")}</option>
              <option value="viewer">{tr("Viewer")}</option>
            </Select>
          </FormField>
          <Button
            type="submit"
            className="min-h-11"
            data-testid="finances-add-member"
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? tr("Saving…") : tr("Add member")}
          </Button>
        </form>
      ) : null}

      {canLeave ? (
        <div>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11"
            data-testid="finances-leave-account"
            disabled={busy}
            onClick={() => void leave()}
          >
            {tr("Leave account")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
