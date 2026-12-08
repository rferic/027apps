import { notFound } from "next/navigation";
import { FocusRefresh } from "@/components/app/owe-no/focus-refresh";
import { OweGroupHeader, OweGroupTabs } from "@/components/app/owe-no/group-header";
import {
  MembersPanel,
  type MemberIdentity,
  type MemberRow,
  type MembersLabels,
} from "@/components/app/owe-no/members-panel";
import { addMemberAction, revokeMemberAction } from "@/app/app/owe-no/actions";
import {
  balanceTone,
  formatMemberCount,
  memberBalanceLabel,
} from "@/lib/app/format";
import { loadOweGroupMembers, loadOweIdentities } from "@/lib/app/owe-no";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { MemberView } from "@027apps/owe-no/domain/service.js";
import type { Translator } from "@/lib/app/types";

/** Reads the session, the locale, the group and its members per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface MembersPageProps {
  params: Promise<{ id: string }>;
}

function memberStatus(member: MemberView, tr: Translator): string {
  if (member.blocked) return tr("Blocked");
  if (member.state === "invited") return tr("Invite pending");
  if (member.state === "left") return tr("Left");
  if (member.user_id === null) return tr("No account");
  return tr("Active");
}

function memberRows({
  members,
  balances,
  creatorId,
  viewerUserId,
  currency,
  locale,
  tr,
}: {
  members: readonly MemberView[];
  balances: ReadonlyMap<string, number>;
  creatorId: string | null;
  viewerUserId: string;
  currency: string;
  locale: Locale;
  tr: Translator;
}): MemberRow[] {
  const viewerMemberId = members.find((member) => member.user_id === viewerUserId)?.id ?? null;
  return members.map((member) => {
    const amount = balances.get(member.id) ?? 0;
    const isViewer = member.id === viewerMemberId;
    const status = memberStatus(member, tr);
    return {
      id: member.id,
      name: `${member.display_name}${isViewer ? ` · ${tr("You")}` : ""}`,
      // The email goes under the name, as in the app; a member without one
      // shows its state instead, so the row always has a second line.
      subtitle: member.email ? `${member.email} · ${status}` : status,
      balance: memberBalanceLabel({
        name: member.display_name,
        amountMinor: amount,
        isViewer,
        currency,
        locale,
        tr,
      }),
      tone: balanceTone(amount),
      canRevoke:
        creatorId === viewerUserId &&
        !isViewer &&
        !member.blocked &&
        member.state !== "removed",
    };
  });
}

/**
 * Members of one group: every row names the person, the account email under
 * it and their balance. The creator can invite an account, add a name without
 * one, and revoke access; revoking never removes the expenses that person
 * paid or owes.
 */
export default async function OweNoMembersPage({ params }: MembersPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, locale] = await Promise.all([params, requestLocale()]);
  if (!UUID.test(id)) notFound();

  const loaded = await loadOweGroupMembers(user.id, id);
  if (!loaded) notFound();

  const tr = pwaTranslator(locale);
  const isCreator = loaded.group.created_by === user.id;
  const identities: MemberIdentity[] = isCreator
    ? (await loadOweIdentities(user.id, id)).map((identity) => ({
        id: identity.id,
        display_name: identity.display_name,
        email: identity.email,
      }))
    : [];

  const labels: MembersLabels = {
    addPerson: tr("Add person"),
    addTitle: tr("Add person"),
    inviteAccount: tr("Invite an account"),
    searchAccounts: tr("Search accounts"),
    noResults: tr("No results."),
    addName: tr("Add a name without an account"),
    name: tr("Name"),
    save: tr("Add"),
    cancel: tr("Cancel"),
    revoke: tr("Revoke access"),
    revokeTitle: tr("Remove from group"),
    keepExpenses: tr("They keep their expenses; only their access ends."),
    settleFirst: tr("Settle their balance first."),
    failed: tr("Something went wrong. Try again."),
    blocked: tr("That account is blocked in this group."),
    last: tr("A group needs at least one active member."),
  };

  return (
    <div className="app-page app-owe">
      <FocusRefresh />
      <OweGroupHeader
        groupId={loaded.group.id}
        name={loaded.group.name}
        sub={`${formatMemberCount(loaded.group.members, tr)} · ${loaded.group.currency}`}
        backHref={`/app/owe-no/${loaded.group.id}`}
        backLabel={tr("Back")}
        settingsLabel={tr("Group settings")}
      />

      <OweGroupTabs
        groupId={loaded.group.id}
        current="members"
        labels={{
          sections: tr("Group sections"),
          activity: tr("Activity"),
          balances: tr("Balances"),
          members: tr("Members"),
          summary: tr("Summary"),
        }}
      />

      <MembersPanel
        groupId={loaded.group.id}
        isCreator={isCreator}
        rows={memberRows({
          members: loaded.members,
          balances: loaded.balances,
          creatorId: loaded.group.created_by,
          viewerUserId: user.id,
          currency: loaded.group.currency,
          locale,
          tr,
        })}
        identities={identities}
        labels={labels}
        addMember={addMemberAction}
        revokeMember={revokeMemberAction}
      />
    </div>
  );
}
