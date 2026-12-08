import Link from "next/link";

export interface ExpenseGroupPickerLabels {
  /** Sheet title, the action that opened it. */
  title: string;
  /** "Groups": what the rows below are. */
  subtitle: string;
  cancel: string;
  /** Shown when the caller has no active group to put an expense in. */
  empty: string;
}

/**
 * The app's «Add expense» from Inicio: an expense belongs to a list, so the
 * sheet first asks which one. It is a server render of links, not state: the
 * pick navigates to the group with its expense sheet open, and dismissing is
 * the way back to the list.
 */
export function ExpenseGroupPicker({
  groups,
  labels,
}: {
  groups: readonly { id: string; name: string }[];
  labels: ExpenseGroupPickerLabels;
}) {
  return (
    <div className="app-sheet-overlay">
      <Link className="app-sheet-scrim" href="/app/owe-no" aria-label={labels.cancel} />
      <div role="dialog" aria-modal="true" aria-label={labels.title} className="app-sheet-panel">
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{labels.title}</h2>
        <p className="app-sheet-sub">{labels.subtitle}</p>
        {groups.length === 0 ? (
          <p className="app-member-note">{labels.empty}</p>
        ) : (
          <ul role="list" className="app-sheet-list">
            {groups.map((group) => (
              <li key={group.id}>
                <Link className="app-action-row" href={`/app/owe-no/${group.id}?new=expense`}>
                  <span className="app-action-label">{group.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link className="app-btn app-btn--ghost" href="/app/owe-no">
          {labels.cancel}
        </Link>
      </div>
    </div>
  );
}
