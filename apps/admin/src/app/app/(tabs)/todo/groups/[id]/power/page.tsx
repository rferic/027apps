import Link from "next/link";
import { ActionRow } from "@/components/ui/action-dock";
import { notFound } from "next/navigation";
import { BackIcon } from "@/components/app/todo/icons";
import { FocusRefresh } from "@/components/app/todo/focus-refresh";
import { PowerBoard, type PowerEntry } from "@/components/app/todo/power/power-board";
import { EmptyState } from "@/components/app/states";
import { seasonPeriodLabel } from "@/lib/app/todo-display";
import { loadTodoPower } from "@/lib/app/todo";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and one list's season per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PowerPageProps {
  params: Promise<{ id: string }>;
}

/**
 * The power results of one list: the season in progress as the mockup paints
 * it — the podium the server ranked, the totals and the rest of the ranking —
 * plus the door to the archive. Closing the season changes history, so it lives
 * on the seasons screen, next to the seasons it archives.
 */
export default async function TodoPowerPage({ params }: PowerPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, locale] = await Promise.all([params, requestLocale()]);
  if (!UUID.test(id)) notFound();

  const power = await loadTodoPower(user, id);
  if (!power) notFound();

  const tr = pwaTranslator(locale);
  const { group, board } = power;

  const entries: PowerEntry[] = (board?.rows ?? []).map((row) => ({
    id: row.userId ?? `anonymous-${row.position}`,
    name: row.displayName,
    points: row.points,
    tasksDone: row.tasksDone,
    position: row.position,
    mine: row.userId === user.id,
  }));
  const points = entries.reduce((total, entry) => total + entry.points, 0);
  const completed = entries.reduce((total, entry) => total + entry.tasksDone, 0);
  const totals = `${points} ⚡ · ${completed} ${completed === 1 ? tr("task done") : tr("tasks done")}`;

  return (
    <div className="app-page app-todo">
      <FocusRefresh />
      <header className="app-page-head app-todo-head">
        <Link
          className="app-icon-button"
          href={`/app/todo/groups/${group.id}`}
          aria-label={tr("Back")}
        >
          <BackIcon />
        </Link>
        <span className="app-action-tile" aria-hidden="true">
          ⚡
        </span>
        <div className="app-page-head-text">
          <h1 className="app-page-title">{tr("Power")}</h1>
          <p className="app-page-sub">{group.name}</p>
        </div>
      </header>

      {board === null ? (
        <EmptyState message={tr("This list does not play the power game.")} />
      ) : (
        <>
          <section className="app-power-head">
            <span className="app-power-bolt" aria-hidden="true">
              ⚡
            </span>
            <h2 className="app-power-title">
              {tr("Season {number}", { number: board.seasonNumber })}
            </h2>
            <p className="app-power-sub">{seasonPeriodLabel(board.period, tr)}</p>
          </section>

          {entries.length === 0 ? (
            <EmptyState message={tr("No tasks yet.")} />
          ) : (
            <PowerBoard
              rows={entries}
              totals={totals}
              labels={{ taskDone: tr("task done"), tasksDone: tr("tasks done") }}
            />
          )}

          <ActionRow>
            <Link
              className="app-btn app-btn--ghost"
              href={`/app/todo/groups/${group.id}/seasons`}
            >
              {tr("Past seasons")}
            </Link>
          </ActionRow>
        </>
      )}
    </div>
  );
}
