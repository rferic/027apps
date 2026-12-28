"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";

export interface RoutineParticipantLabels {
  participants: string;
  peopleWithAccess: string;
  noPeopleWithAccess: string;
  searchPeople: string;
  noResults: string;
  allSelected: string;
  selectedCount: string;
  removePerson: string;
  creator: string;
}

export interface RoutineParticipantInitial {
  userId: string | null;
  displayName: string | null;
  isCreator: boolean;
}

export interface RoutineParticipantCandidate {
  id: string;
  displayName: string;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

/** Candidates not yet selected whose name matches the query (accents ignored). */
export function filterRoutineCandidates(
  candidates: readonly RoutineParticipantCandidate[],
  query: string,
  selectedIds: ReadonlySet<string>,
): RoutineParticipantCandidate[] {
  const needle = normalize(query);
  if (needle === "") return [];
  return candidates.filter(
    (candidate) =>
      !selectedIds.has(candidate.id) && normalize(candidate.displayName).includes(needle),
  );
}

function formatCount(template: string, count: number): string {
  return template.replace("{count}", String(count));
}

function formatRemove(template: string, name: string): string {
  return template.replace("{name}", name);
}

const INPUT =
  "min-h-11 w-full min-w-0 rounded-control border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const CHIP =
  "inline-flex min-h-11 max-w-full min-w-0 items-center gap-1 rounded-full border border-border bg-muted pl-3 pr-0 text-xs font-semibold text-foreground";
const CHIP_LOCKED =
  "inline-flex min-h-11 max-w-full min-w-0 items-center gap-1 rounded-full border border-border bg-muted pl-3 pr-3 text-xs font-semibold text-foreground";
const CHIP_REMOVE =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Searchable participant selector for Routines (only the creator sees it).
 * The suggestion list opens once the person types; selecting adds a chip and
 * clears the query. Hidden `participant_user` inputs submit the whole list;
 * the server action diffs it against the current participants. The creator's
 * chip is locked: they cannot be removed.
 */
export function RoutineParticipantPicker({
  candidates,
  initialParticipants,
  labels,
}: {
  candidates: readonly RoutineParticipantCandidate[];
  initialParticipants: readonly RoutineParticipantInitial[];
  labels: RoutineParticipantLabels;
}) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const [selected, setSelected] = useState<RoutineParticipantCandidate[]>(() =>
    initialParticipants.flatMap((participant) =>
      participant.userId
        ? [{ id: participant.userId, displayName: participant.displayName ?? "" }]
        : [],
    ),
  );
  const [creatorIds] = useState<Set<string>>(
    () =>
      new Set(
        initialParticipants
          .filter((participant) => participant.isCreator && participant.userId)
          .map((participant) => participant.userId!),
      ),
  );
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedIds = useMemo(() => new Set(selected.map((person) => person.id)), [selected]);
  const filtered = useMemo(
    () => filterRoutineCandidates(candidates, query, selectedIds),
    [candidates, query, selectedIds],
  );
  const remaining = useMemo(
    () => candidates.filter((candidate) => !selectedIds.has(candidate.id)).length,
    [candidates, selectedIds],
  );
  const showList = open && query.trim() !== "" && remaining > 0;
  const safeActive = filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);
  const optionId = (id: string) => `${baseId}-option-${id}`;
  const activeDescendant =
    showList && safeActive >= 0 ? optionId(filtered[safeActive]!.id) : undefined;

  function selectCandidate(candidate: RoutineParticipantCandidate) {
    setSelected((current) =>
      current.some((person) => person.id === candidate.id)
        ? current
        : [...current, { id: candidate.id, displayName: candidate.displayName }],
    );
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && showList && filtered.length > 0) {
      event.preventDefault();
      setActiveIndex((current) => (Math.min(current, filtered.length - 1) + 1) % filtered.length);
      return;
    }
    if (event.key === "ArrowUp" && showList && filtered.length > 0) {
      event.preventDefault();
      setActiveIndex(
        (current) =>
          (Math.min(current, filtered.length - 1) - 1 + filtered.length) % filtered.length,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (showList && safeActive >= 0) selectCandidate(filtered[safeActive]!);
      return;
    }
    if (event.key === "Escape") setOpen(false);
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-card border border-border bg-surface p-3">
      <legend className="px-1 text-xs font-semibold">{labels.participants}</legend>
      <input type="hidden" name="participants_form" value="1" />
      {selected.map((person) => (
        <input key={person.id} type="hidden" name="participant_user" value={person.id} />
      ))}
      <p className="text-[11px] text-muted-foreground">{labels.peopleWithAccess}</p>
      {selected.length > 0 ? (
        <p role="status" aria-live="polite" className="text-[11px] font-semibold text-muted-foreground">
          {formatCount(labels.selectedCount, selected.length)}
        </p>
      ) : null}
      {selected.length > 0 ? (
        <ul className="flex min-w-0 flex-wrap gap-2" aria-label={labels.participants}>
          {selected.map((person) => {
            const locked = creatorIds.has(person.id);
            return (
              <li key={person.id} className={locked ? CHIP_LOCKED : CHIP}>
                <span className="min-w-0 truncate">{person.displayName}</span>
                {locked ? (
                  <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    {labels.creator}
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-label={formatRemove(labels.removePerson, person.displayName)}
                    className={CHIP_REMOVE}
                    onClick={() =>
                      setSelected((current) => current.filter((entry) => entry.id !== person.id))
                    }
                  >
                    ×
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      {candidates.length > 0 ? (
        <div className="relative min-w-0">
          <input
            type="text"
            role="combobox"
            aria-label={labels.searchPeople}
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeDescendant}
            placeholder={labels.searchPeople}
            autoComplete="off"
            className={INPUT}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={handleKeyDown}
          />
          {showList ? (
            <ul
              id={listId}
              role="listbox"
              aria-label={labels.peopleWithAccess}
              className="mt-1 flex max-h-64 min-w-0 flex-col overflow-y-auto rounded-control border border-border bg-surface p-1 shadow-sm"
            >
              {filtered.length === 0 ? (
                <li role="presentation" className="px-2 py-2 text-xs text-muted-foreground">
                  {labels.noResults}
                </li>
              ) : (
                filtered.map((candidate, index) => (
                  <li
                    key={candidate.id}
                    id={optionId(candidate.id)}
                    role="option"
                    aria-selected={index === safeActive}
                    className={`flex min-h-11 min-w-0 cursor-pointer items-center rounded-control px-2 text-left text-sm ${
                      index === safeActive ? "bg-muted text-foreground" : "text-foreground"
                    }`}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectCandidate(candidate)}
                  >
                    <span className="min-w-0 truncate">{candidate.displayName}</span>
                  </li>
                ))
              )}
            </ul>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{labels.noPeopleWithAccess}</p>
      )}
      {candidates.length > 0 && remaining === 0 ? (
        <p role="status" className="text-xs text-muted-foreground">
          {labels.allSelected}
        </p>
      ) : null}
    </fieldset>
  );
}
