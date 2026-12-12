import Link from "next/link";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import { EmptyState } from "@/components/app/states";
import { ExpenseGroupPicker } from "@/components/app/owe-no/expense-group-picker";
import { FocusRefresh } from "@/components/app/owe-no/focus-refresh";
import { GroupOrder, type GroupRow } from "@/components/app/owe-no/group-order";
import { Invitations } from "@/components/app/owe-no/invitations";
import { NewGroup } from "@/components/app/owe-no/new-group";
import { balanceTone, formatMemberCount, ownBalanceLabel } from "@/lib/app/format";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadOweGroups } from "@/lib/app/owe-no";
import { requireAppSession } from "@/lib/app/session";
import {
  acceptInvitationAction,
  createGroupAction,
  declineInvitationAction,
  reorderGroupsAction,
} from "@/app/app/owe-no/actions";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and OweNo's groups per request. */
export const instant = false;

function BackIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 5 8 12l7 7" />
    </svg>
  );
}

/**
 * OweNo: the groups the signed-in member belongs to and the invitations still
 * to answer. Each group row carries its title (its emoji is part of the name),
 * its member count and currency, and the caller's own balance in its semantic
 * color; a pending invitation offers Accept and Decline instead. The first
 * group is created here, with the same fields and defaults as the app.
 */
export default async function OweNoPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string | string[] }>;
}) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [query, locale, groups, icon, modules] = await Promise.all([
    searchParams,
    requestLocale(),
    loadOweGroups(user.id),
    loadModuleIcon("owe-no"),
    loadAppModules(),
  ]);
  const tr = pwaTranslator(locale);
  // The instance may rename the module: paint the name `/me/modules` resolved.
  const oweModule = appModuleFor(modules, "owe-no");
  const title = oweModule?.name ?? "OweNo";
  // "Add expense" from Inicio arrives here first: an expense needs a group.
  const requested = Array.isArray(query.new) ? query.new[0] : query.new;

  const active = groups.filter((group) => group.role === "active");
  const invited = groups.filter((group) => group.role === "invited");

  const rows: GroupRow[] = active.map((group) => ({
    id: group.id,
    name: group.name,
    sub: `${formatMemberCount(group.members, tr)} · ${group.currency}`,
    balance: ownBalanceLabel(group.balanceMinor, group.currency, locale, tr),
    tone: balanceTone(group.balanceMinor),
  }));

  const emoji = {
    insert: tr("Insert emoji"),
    home: tr("Home & cleaning"),
    kitchen: tr("Kitchen & shopping"),
    family: tr("Family & pets"),
    papers: tr("Papers & money"),
    health: tr("Health & sport"),
    travel: tr("Travel & fun"),
  };
  const failed = tr("Something went wrong. Try again.");

  return (
    <div className="app-page app-owe">
      <FocusRefresh />
      <header className="app-page-head app-owe-head">
        <Link className="app-icon-button" href="/app/modules" aria-label={tr("Back")}>
          <BackIcon />
        </Link>
        <span className="app-action-tile" aria-hidden="true" style={moduleToneStyle(icon.color)}>
          {icon.svg ? (
            <ModuleGlyph svg={icon.svg} size={18} />
          ) : (
            moduleFallback(oweModule ?? { key: "owe-no", name: "OweNo" })
          )}
        </span>
        <div className="app-page-head-text">
          <h1 className="app-page-title">{title}</h1>
        </div>
      </header>

      <Invitations
        invitations={invited.map((group) => ({
          id: group.id,
          name: group.name,
          sub: `${formatMemberCount(group.members, tr)} · ${group.currency}`,
        }))}
        labels={{
          title: tr("Invitations"),
          accept: tr("Accept"),
          decline: tr("Decline"),
          failed,
        }}
        accept={acceptInvitationAction}
        decline={declineInvitationAction}
      />

      {active.length === 0 ? (
        invited.length === 0 ? <EmptyState message={tr("No groups yet.")} /> : null
      ) : (
        <GroupOrder
          key={rows.map((row) => row.id).join(",")}
          rows={rows}
          labels={{
            hint: tr("Hold and drag to reorder"),
            failed: tr("Could not save the order. Try again."),
          }}
          lockedIds={invited.map((group) => group.id)}
          onReorder={reorderGroupsAction}
        />
      )}

      <NewGroup
        action={createGroupAction}
        labels={{
          title: tr("New group"),
          name: tr("Group name"),
          currency: tr("Currency"),
          create: tr("Create"),
          cancel: tr("Cancel"),
          failed,
          emoji,
        }}
      />

      {requested === "expense" ? (
        <ExpenseGroupPicker
          groups={active.map((group) => ({ id: group.id, name: group.name }))}
          labels={{
            title: tr("Add expense"),
            subtitle: tr("Groups"),
            cancel: tr("Cancel"),
            empty: tr("No groups yet."),
          }}
        />
      ) : null}
    </div>
  );
}
