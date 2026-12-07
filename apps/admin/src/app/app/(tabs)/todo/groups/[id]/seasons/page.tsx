import Link from "next/link";
import { notFound } from "next/navigation";
import { BackIcon } from "@/components/app/todo/icons";
import { FocusRefresh } from "@/components/app/todo/focus-refresh";
import { CloseSeason } from "@/components/app/todo/power/close-season";
import { PowerBoard, type PowerEntry } from "@/components/app/todo/power/power-board";
import { EmptyState } from "@/components/app/states";
import { formatCalendarDate } from "@/lib/app/format";
import { seasonPeriodLabel } from "@/lib/app/todo-display";
import { loadTodoSeason, loadTodoSeasons } from "@/lib/app/todo";
import { requireAppSession } from "@/lib/app/session";
import type { Translator } from "@/lib/app/types";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { SeasonArchive } from "@027apps/todo/domain/power.js";

/** Reads the session, the locale and one list's seasons per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SeasonsPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ season?: string | string[] }>;
}

type SeasonSummary = Omit<SeasonArchive, "rows">;

function selectedSeason(value: string | string[] | undefined): number | null | "invalid" {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw === "") return null;
  if (!/^\d{1,4}$/.test(raw)) return "invalid";
  return Number(raw);
}

function isOpen(seasons: readonly SeasonSummary[]): boolean {
  return seasons.some((season) => season.closedOn === null);
}

/** Closing by hand is the owner's call, and only for an open-ended season. */
function canClose(userId: string, ownerId: string | null, period: string, open: boolean): boolean {
  return ownerId === userId && open && period === "infinite";
}

function closedOnLabel(season: SeasonSummary, locale: Locale, tr: Translator): string {
  return season.closedOn === null
    ? tr("In progress")
    : tr("Closed {date}", { date: formatCalendarDate(season.closedOn, locale) });
}

function SeasonList({
  groupId,
  seasons,
  selected,
  locale,
  tr,
}: {
  groupId: string;
  seasons: readonly SeasonSummary[];
  selected: number | null;
  locale: Locale;
  tr: Translator;
}) {
  if (seasons.length === 0) return <EmptyState message={tr("No seasons yet.")} />;
  return (
    <section className="app-todo-section">
      <h3 className="app-todo-section-title">{tr("Past seasons")}</h3>
      <ul role="list" className="app-season-list">
        {seasons.map((season) => (
          <li key={season.number}>
            <Link
              className="app-season-row"
              href={`/app/todo/groups/${groupId}/seasons?season=${season.number}`}
              aria-current={selected === season.number ? "page" : undefined}
            >
              <span className="app-season-name">
                {tr("Season {number}", { number: season.number })}
              </span>
              <span className="app-season-meta">{closedOnLabel(season, locale, tr)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A closed season returned by `?season=N`; nothing when none is open. */
function ArchiveSection({
  archive,
  userId,
  locale,
  tr,
}: {
  archive: { season: SeasonArchive } | null;
  userId: string;
  locale: Locale;
  tr: Translator;
}) {
  if (archive === null) return null;
  return <ArchivedSeason season={archive.season} userId={userId} locale={locale} tr={tr} />;
}

/** A period closes its own season; only an open-ended one waits for the owner. */
function PeriodicNote({
  open,
  period,
  tr,
}: {
  open: boolean;
  period: string;
  tr: Translator;
}) {
  if (!open || period === "infinite") return null;
  return (
    <p className="app-todo-section-title">
      {tr("The season closes by itself when its period ends.")}
    </p>
  );
}

/**
 * The seasons of one list, and the only place history changes: the owner closes
 * the open season (in an open-ended list) and a closed one is opened to read the
 * ranking it was archived with. A closed season never accepts a change — the
 * domain refuses it and the screen explains it — because what it holds is what
 * the family compared.
 */
export default async function TodoSeasonsPage({ params, searchParams }: SeasonsPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, query, locale] = await Promise.all([params, searchParams, requestLocale()]);
  if (!UUID.test(id)) notFound();

  const detail = await loadTodoSeasons(user, id);
  if (!detail) notFound();

  const wanted = selectedSeason(query.season);
  if (wanted === "invalid") notFound();
  const archive = wanted === null ? null : await loadTodoSeason(user, id, wanted);
  if (wanted !== null && archive === null) notFound();

  const tr = pwaTranslator(locale);
  const { group, seasons } = detail;
  const open = isOpen(seasons);
  const closeable = canClose(user.id, group.ownerId, group.powerPeriod, open);

  return (
    <div className="app-page app-todo">
      <FocusRefresh />
      <header className="app-page-head app-todo-head">
        <Link
          className="app-icon-button"
          href={`/app/todo/groups/${group.id}/power`}
          aria-label={tr("Back")}
        >
          <BackIcon />
        </Link>
        <span className="app-action-tile" aria-hidden="true">
          ⚡
        </span>
        <div className="app-page-head-text">
          <h1 className="app-page-title">{tr("Past seasons")}</h1>
          <p className="app-page-sub">{group.name}</p>
        </div>
      </header>

      <ArchiveSection archive={archive} userId={user.id} locale={locale} tr={tr} />

      <SeasonList
        groupId={group.id}
        seasons={seasons}
        selected={wanted}
        locale={locale}
        tr={tr}
      />

      {closeable ? (
        <CloseSeason
          groupId={group.id}
          labels={{
            close: tr("Close season"),
            hint: tr("Archives the ranking and starts from zero."),
            failed: tr("We couldn't close the season."),
            closed: tr("The season was already closed."),
            owner: tr("Only the owner closes the season."),
            noPower: tr("This list does not play the power game."),
          }}
        />
      ) : null}

      <PeriodicNote open={open} period={group.powerPeriod} tr={tr} />
    </div>
  );
}

function ArchivedSeason({
  season,
  userId,
  locale,
  tr,
}: {
  season: SeasonArchive;
  userId: string;
  locale: Locale;
  tr: Translator;
}) {
  const entries: PowerEntry[] = season.rows.map((row) => ({
    id: row.userId ?? `anonymous-${row.position}`,
    name: row.displayName,
    points: row.points,
    tasksDone: row.tasksDone,
    position: row.position,
    mine: row.userId === userId,
  }));
  const points = entries.reduce((total, entry) => total + entry.points, 0);
  const completed = entries.reduce((total, entry) => total + entry.tasksDone, 0);
  const totals = `${points} ⚡ · ${completed} ${completed === 1 ? tr("task done") : tr("tasks done")}`;
  const head = tr("Season {number}", { number: season.number });
  const period =
    season.closedOn === null
      ? seasonPeriodLabel(season.period, tr)
      : `${seasonPeriodLabel(season.period, tr)} · ${tr("Closed {date}", {
          date: formatCalendarDate(season.closedOn, locale),
        })}`;
  const winner = entries[0];

  return (
    <section className="app-power-head" aria-label={head}>
      <span className="app-power-bolt" aria-hidden="true">
        ⚡
      </span>
      <h2 className="app-power-title">{head}</h2>
      <p className="app-power-sub">{period}</p>
      {winner ? <p className="app-power-winner">{tr("Won by {name}", { name: winner.name })}</p> : null}
      {entries.length === 0 ? (
        <EmptyState message={tr("No tasks yet.")} />
      ) : (
        <PowerBoard
          rows={entries}
          totals={totals}
          labels={{ taskDone: tr("task done"), tasksDone: tr("tasks done") }}
        />
      )}
    </section>
  );
}
