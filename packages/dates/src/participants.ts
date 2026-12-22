/**
 * Pure rules of the event participant picker shared by the panel and the PWA:
 * accent- and case-insensitive people search, multi-select add/remove/toggle
 * and the guest names without an account that the form sends in
 * `participant_free`.
 */

export interface ParticipantSearchCandidate {
  id: string;
  displayName: string;
  email?: string | null;
}

export interface SelectedParticipantUser {
  id: string;
  displayName: string;
}

/** Accent- and case-insensitive text used by the people search. */
export function normalizeParticipantSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .trim();
}

/**
 * Candidates matching `query` by display name (or email when present), keeping
 * candidate order and excluding the people already selected. A blank query
 * lists every remaining person.
 */
export function filterParticipantCandidates<T extends ParticipantSearchCandidate>(
  candidates: readonly T[],
  query: string,
  selectedUserIds: ReadonlySet<string>,
): T[] {
  const needle = normalizeParticipantSearch(query);
  return candidates.filter((candidate) => {
    if (selectedUserIds.has(candidate.id)) return false;
    if (needle === "") return true;
    if (normalizeParticipantSearch(candidate.displayName).includes(needle)) return true;
    return candidate.email != null && normalizeParticipantSearch(candidate.email).includes(needle);
  });
}

export function addParticipantUser(
  selected: readonly SelectedParticipantUser[],
  candidate: SelectedParticipantUser,
): SelectedParticipantUser[] {
  if (selected.some((person) => person.id === candidate.id)) return [...selected];
  return [...selected, { id: candidate.id, displayName: candidate.displayName }];
}

export function removeParticipantUser(
  selected: readonly SelectedParticipantUser[],
  id: string,
): SelectedParticipantUser[] {
  return selected.filter((person) => person.id !== id);
}

export function toggleParticipantUser(
  selected: readonly SelectedParticipantUser[],
  candidate: SelectedParticipantUser,
): SelectedParticipantUser[] {
  return selected.some((person) => person.id === candidate.id)
    ? removeParticipantUser(selected, candidate.id)
    : addParticipantUser(selected, candidate);
}

/** Splits a comma-separated `participant_free` value into unique guest names. */
export function parseGuestNames(value: string): string[] {
  let names: string[] = [];
  for (const part of value.split(",")) names = addGuestName(names, part);
  return names;
}

/** Adds a trimmed guest name, ignoring blanks and case-insensitive duplicates. */
export function addGuestName(guests: readonly string[], rawName: string): string[] {
  const name = rawName.trim();
  if (name === "") return [...guests];
  const key = normalizeParticipantSearch(name);
  if (guests.some((guest) => normalizeParticipantSearch(guest) === key)) return [...guests];
  return [...guests, name];
}

export function removeGuestName(guests: readonly string[], name: string): string[] {
  const key = normalizeParticipantSearch(name);
  return guests.filter((guest) => normalizeParticipantSearch(guest) !== key);
}

/** The comma-separated value the server actions read from `participant_free`. */
export function formatGuestNames(guests: readonly string[]): string {
  return guests.join(", ");
}
