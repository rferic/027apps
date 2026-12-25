"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import {
  addGuestName,
  addParticipantUser,
  filterParticipantCandidates,
  formatGuestNames,
  parseGuestNames,
  removeGuestName,
  removeParticipantUser,
  type ParticipantSearchCandidate,
  type SelectedParticipantUser,
} from "../../src/participants";

export interface ParticipantPickerLabels {
  participants: string;
  peopleWithAccess: string;
  noPeopleWithAccess: string;
  searchPeople: string;
  noResults: string;
  allSelected: string;
  selectedCount: string;
  removePerson: string;
  guests: string;
  guestTag: string;
  guestWithoutAccount: string;
  guestName: string;
  addGuest: string;
  guestHint: string;
}

export interface ParticipantPickerParticipant {
  userId: string | null;
  displayName: string;
}

const INPUT =
  "min-h-11 w-full min-w-0 rounded-control border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const CHIP =
  "inline-flex min-h-11 max-w-full min-w-0 items-center gap-1 rounded-full border border-border bg-muted pl-3 pr-0 text-xs font-semibold text-foreground";
const CHIP_REMOVE =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const SECONDARY =
  "inline-flex min-h-11 shrink-0 items-center justify-center rounded-control border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function initialSelectedUsers(
  participants: readonly ParticipantPickerParticipant[],
): SelectedParticipantUser[] {
  let selected: SelectedParticipantUser[] = [];
  for (const participant of participants) {
    if (participant.userId) {
      selected = addParticipantUser(selected, {
        id: participant.userId,
        displayName: participant.displayName,
      });
    }
  }
  return selected;
}

function initialGuests(participants: readonly ParticipantPickerParticipant[]): string[] {
  let guests: string[] = [];
  for (const participant of participants) {
    if (!participant.userId) guests = addGuestName(guests, participant.displayName);
  }
  return guests;
}

function formatCount(template: string, count: number): string {
  return template.replace("{count}", String(count));
}

function formatRemove(template: string, name: string): string {
  return template.replace("{name}", name);
}

/**
 * Searchable multi-select participant combobox shared by the PWA and the
 * panel. The suggestion list stays hidden while the search field is empty;
 * once the user types at least one character it filters the people with access
 * (accents and case ignored) and shows the matches not yet selected. Choosing
 * one adds a chip and clears the query so the next person can be typed.
 * Guests without an account are added by name. The same `participants_form`,
 * `participant_user` and `participant_free` fields the server actions already
 * read are submitted as hidden inputs.
 */
export function ParticipantPicker({
  candidates,
  initialParticipants,
  labels,
}: {
  candidates: readonly ParticipantSearchCandidate[];
  initialParticipants: readonly ParticipantPickerParticipant[];
  labels: ParticipantPickerLabels;
}) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const guestInputId = `${baseId}-guest`;
  const [selectedUsers, setSelectedUsers] = useState<SelectedParticipantUser[]>(() =>
    initialSelectedUsers(initialParticipants),
  );
  const [guests, setGuests] = useState<string[]>(() => initialGuests(initialParticipants));
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [guestInput, setGuestInput] = useState("");

  const selectedIds = useMemo(
    () => new Set(selectedUsers.map((person) => person.id)),
    [selectedUsers],
  );
  const filtered = useMemo(
    () => filterParticipantCandidates(candidates, query, selectedIds),
    [candidates, query, selectedIds],
  );
  const unselectedCount = useMemo(
    () => filterParticipantCandidates(candidates, "", selectedIds).length,
    [candidates, selectedIds],
  );
  const hasCandidates = candidates.length > 0;
  const hasQuery = query.trim().length > 0;
  const showList = open && hasCandidates && unselectedCount > 0 && hasQuery;
  const safeActive = filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);
  const optionId = (id: string) => `${baseId}-option-${id}`;
  const activeDescendant =
    showList && safeActive >= 0 ? optionId(filtered[safeActive]!.id) : undefined;
  const selectedCount = selectedUsers.length + guests.length;

  function selectCandidate(candidate: ParticipantSearchCandidate) {
    setSelectedUsers((current) =>
      addParticipantUser(current, { id: candidate.id, displayName: candidate.displayName }),
    );
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      if (!showList || filtered.length === 0) return;
      event.preventDefault();
      setActiveIndex((current) => (Math.min(current, filtered.length - 1) + 1) % filtered.length);
      return;
    }
    if (event.key === "ArrowUp") {
      if (!showList || filtered.length === 0) return;
      event.preventDefault();
      setActiveIndex(
        (current) =>
          (Math.min(current, filtered.length - 1) - 1 + filtered.length) % filtered.length,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (showList && safeActive >= 0) {
        selectCandidate(filtered[safeActive]!);
        return;
      }
      const name = query.trim();
      if (name !== "") {
        setGuests((current) => addGuestName(current, name));
        setQuery("");
        setActiveIndex(0);
      }
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
    }
  }

  function addGuest() {
    const name = guestInput.trim();
    if (name === "") return;
    setGuests((current) => addGuestName(current, name));
    setGuestInput("");
  }

  function handleGuestKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      addGuest();
    }
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-card border border-border bg-surface p-3">
      <legend className="px-1 text-xs font-semibold">{labels.participants}</legend>
      <input type="hidden" name="participants_form" value="1" />
      {selectedUsers.map((person) => (
        <input key={person.id} type="hidden" name="participant_user" value={person.id} />
      ))}
      <input type="hidden" name="participant_free" value={formatGuestNames(guests)} />

      <p className="text-[11px] text-muted-foreground">{labels.peopleWithAccess}</p>

      {selectedCount > 0 ? (
        <p role="status" aria-live="polite" className="text-[11px] font-semibold text-muted-foreground">
          {formatCount(labels.selectedCount, selectedCount)}
        </p>
      ) : null}

      {selectedUsers.length > 0 || guests.length > 0 ? (
        <ul className="flex min-w-0 flex-wrap gap-2" aria-label={labels.participants}>
          {selectedUsers.map((person) => (
            <li key={`user-${person.id}`} className={CHIP}>
              <span className="min-w-0 truncate">{person.displayName}</span>
              <button
                type="button"
                aria-label={formatRemove(labels.removePerson, person.displayName)}
                className={CHIP_REMOVE}
                onClick={() =>
                  setSelectedUsers((current) => removeParticipantUser(current, person.id))
                }
              >
                ×
              </button>
            </li>
          ))}
          {guests.map((guest) => (
            <li key={`guest-${guest}`} className={CHIP}>
              <span className="min-w-0 truncate">{guest}</span>
              <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                {labels.guestTag}
              </span>
              <button
                type="button"
                aria-label={formatRemove(labels.removePerson, guest)}
                className={CHIP_REMOVE}
                onClick={() => setGuests((current) => removeGuestName(current, guest))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {hasCandidates ? (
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
            onKeyDown={handleSearchKeyDown}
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
                    className={`flex min-h-11 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-control px-2 text-left text-sm ${
                      index === safeActive ? "bg-muted text-foreground" : "text-foreground"
                    }`}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectCandidate(candidate)}
                  >
                    <span className="min-w-0 truncate">{candidate.displayName}</span>
                    {candidate.email ? (
                      <span className="min-w-0 truncate text-[11px] text-muted-foreground">
                        {candidate.email}
                      </span>
                    ) : null}
                  </li>
                ))
              )}
            </ul>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{labels.noPeopleWithAccess}</p>
      )}

      {hasCandidates && unselectedCount === 0 ? (
        <p role="status" className="text-xs text-muted-foreground">
          {labels.allSelected}
        </p>
      ) : null}

      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-[11px] font-semibold text-muted-foreground">{labels.guests}</p>
        <label htmlFor={guestInputId} className="text-[11px] font-semibold text-muted-foreground">
          {labels.guestWithoutAccount}
        </label>
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <input
            id={guestInputId}
            type="text"
            aria-label={labels.guestWithoutAccount}
            placeholder={labels.guestName}
            autoComplete="off"
            className={`${INPUT} min-w-0 flex-1 basis-48`}
            value={guestInput}
            onChange={(event) => setGuestInput(event.target.value)}
            onKeyDown={handleGuestKeyDown}
          />
          <button type="button" className={SECONDARY} onClick={addGuest}>
            {labels.addGuest}
          </button>
        </div>
        <p className="text-[11px] text-muted-foreground">{labels.guestHint}</p>
      </div>
    </fieldset>
  );
}
