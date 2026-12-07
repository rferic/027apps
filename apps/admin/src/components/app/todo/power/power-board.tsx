export interface PowerEntry {
  id: string;
  name: string;
  points: number;
  tasksDone: number;
  /** The server's rank: ties share a position (1, 1, 3) and the order is never recomputed here. */
  position: number;
  mine: boolean;
}

export interface PowerBoardLabels {
  taskDone: string;
  tasksDone: string;
}

function initial(name: string): string {
  const letter = [...name.trim()][0];
  return letter === undefined ? "?" : letter.toUpperCase();
}

function medal(place: number): string {
  if (place === 1) return "🥇";
  if (place === 2) return "🥈";
  return "🥉";
}

/** Second, first and third, so the winner stands in the middle and taller. */
function podium(rows: readonly PowerEntry[]): PowerEntry[] {
  const top = rows.slice(0, 3);
  if (top.length <= 1) return [...top];
  if (top.length === 2) return [top[1]!, top[0]!];
  return [top[1]!, top[0]!, top[2]!];
}

function tasksDoneLabel(entry: PowerEntry, labels: PowerBoardLabels): string {
  return `${entry.tasksDone} ${entry.tasksDone === 1 ? labels.taskDone : labels.tasksDone}`;
}

/**
 * The results screen of the mockup: the top three as a podium with the bars of
 * 128/100/80, the totals under it and the rest of the ranking as compact rows.
 * It paints the order the server sent — ranks, ties included, are never sorted
 * again in the browser.
 */
export function PowerBoard({
  rows,
  totals,
  labels,
}: {
  rows: readonly PowerEntry[];
  totals: string;
  labels: PowerBoardLabels;
}) {
  if (rows.length === 0) return null;
  const rest = rows.slice(3);

  return (
    <>
      <div className="app-power-podium">
        {podium(rows).map((entry) => {
          const place = Math.min(Math.max(entry.position, 1), 3);
          return (
            <div
              key={entry.id}
              className={`app-power-col${place === 1 ? " app-power-col--first" : ""}${
                entry.mine ? " app-power-col--me" : ""
              }`}
            >
              <span className="app-power-medal" aria-hidden="true">
                {medal(place)}
              </span>
              <span className="app-power-avatar" aria-hidden="true">
                {initial(entry.name)}
              </span>
              <span className="app-power-name">{entry.name}</span>
              <span className="app-power-points">{entry.points} ⚡</span>
              <span className={`app-power-bar app-power-bar--${place}`} aria-hidden="true" />
            </div>
          );
        })}
      </div>
      <p className="app-power-totals">{totals}</p>
      {rest.length > 0 ? (
        <ul role="list" className="app-power-ranking">
          {rest.map((entry) => (
            <li
              key={entry.id}
              className={`app-power-rank${entry.mine ? " app-power-rank--me" : ""}`}
            >
              <span className="app-power-rank-position">{entry.position}</span>
              <span className="app-power-rank-info">
                <span className="app-power-rank-name">{entry.name}</span>
                <span className="app-power-rank-sub">{tasksDoneLabel(entry, labels)}</span>
              </span>
              <span className="app-power-rank-points">{entry.points} ⚡</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
