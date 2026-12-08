import Link from "next/link";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import { EmptyState } from "@/components/app/states";
import { FocusRefresh } from "@/components/app/owe-no/focus-refresh";
import { GroupOrder, type GroupRow } from "@/components/app/owe-no/group-order";
import { balanceTone, formatMemberCount, ownBalanceLabel } from "@/lib/app/format";
import { loadModuleIcon } from "@/lib/app/icons";
import { loadOweGroups } from "@/lib/app/owe-no";
import { requireAppSession } from "@/lib/app/session";
import { reorderGroupsAction } from "@/app/app/owe-no/actions";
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
 * OweNo: the groups the signed-in member belongs to. Each row carries the
 * group's title (its emoji, when it has one, is part of the name), its member
 * count and currency, and the caller's own balance in its semantic color. The
 * first group is created from the Android app, so an empty list explains that
 * instead of inventing a form this delivery does not have.
 */
export default async function OweNoPage() {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [locale, groups, icon] = await Promise.all([
    requestLocale(),
    loadOweGroups(user.id),
    loadModuleIcon("owe-no"),
  ]);
  const tr = pwaTranslator(locale);
  const rows: GroupRow[] = groups.map((group) => ({
    id: group.id,
    name: group.name,
    sub: `${formatMemberCount(group.members, tr)} · ${group.currency}`,
    balance: ownBalanceLabel(group.balanceMinor, group.currency, locale, tr),
    tone: balanceTone(group.balanceMinor),
  }));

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
            moduleFallback({ key: "owe-no", name: "OweNo" })
          )}
        </span>
        <div className="app-page-head-text">
          <h1 className="app-page-title">OweNo</h1>
        </div>
      </header>

      {groups.length === 0 ? (
        <EmptyState message={tr("No groups yet. The first one is created from the app.")} />
      ) : (
        <GroupOrder
          key={rows.map((row) => row.id).join(",")}
          rows={rows}
          labels={{
            hint: tr("Hold and drag to reorder"),
            failed: tr("Could not save the order. Try again."),
          }}
          onReorder={reorderGroupsAction}
        />
      )}
    </div>
  );
}
