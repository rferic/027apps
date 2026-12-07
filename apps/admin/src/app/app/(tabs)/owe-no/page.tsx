import Link from "next/link";
import { EmptyState } from "@/components/app/states";
import { FocusRefresh } from "@/components/app/owe-no/focus-refresh";
import { balanceTone, formatMemberCount, ownBalanceLabel } from "@/lib/app/format";
import { loadOweGroups } from "@/lib/app/owe-no";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and OweNo's groups per request. */
export const instant = false;

function groupInitial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "•";
}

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
  const [locale, groups] = await Promise.all([requestLocale(), loadOweGroups(user.id)]);
  const tr = pwaTranslator(locale);

  return (
    <div className="app-page app-owe">
      <FocusRefresh />
      <header className="app-page-head app-owe-head">
        <Link className="app-icon-button" href="/app/modules" aria-label={tr("Back")}>
          <BackIcon />
        </Link>
        <span className="app-action-tile" aria-hidden="true">
          €
        </span>
        <div className="app-page-head-text">
          <h1 className="app-page-title">OweNo</h1>
        </div>
      </header>

      {groups.length === 0 ? (
        <EmptyState message={tr("No groups yet. The first one is created from the app.")} />
      ) : (
        <ul role="list" className="app-group-list">
          {groups.map((group) => {
            const tone = balanceTone(group.balanceMinor);
            return (
              <li key={group.id}>
                <Link href={`/app/owe-no/${group.id}`} className="app-group-row">
                  <span className="app-group-tile" aria-hidden="true">
                    {groupInitial(group.name)}
                  </span>
                  <span className="app-group-info">
                    <span className="app-group-name">{group.name}</span>
                    <span className="app-group-sub">
                      {formatMemberCount(group.members, tr)} · {group.currency}
                    </span>
                    <span className={`app-balance app-balance--${tone}`}>
                      {ownBalanceLabel(group.balanceMinor, group.currency, locale, tr)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
