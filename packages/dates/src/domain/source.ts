/**
 * Source projection ownership rules (spec §5.3, §8.4, §9.1).
 *
 * A `source` event projects a date owned by another module. Its time shape and
 * dates (`allDay`, `startsOn`, `endsOn`, `startsAt`, `endsAt`) can only be
 * written by the origin through the EventLinkPort; local edits from the events
 * module reject any of those fields with `source_managed` (409 in the API).
 * The title, notes and reminders stay editable locally.
 */

import { EventsDomainError } from "./errors";

export const SOURCE_DATE_FIELDS = [
  "allDay",
  "startsOn",
  "endsOn",
  "startsAt",
  "endsAt",
] as const;

export type SourceDateField = (typeof SOURCE_DATE_FIELDS)[number];

function touchesDateField(patch: Record<string, unknown>, field: SourceDateField): boolean {
  if (!Object.prototype.hasOwnProperty.call(patch, field)) return false;
  return patch[field] !== undefined;
}

/**
 * Rejects any local patch that carries a date field on a `source` event.
 * Presence alone is enough: even a repeated value is refused, because the
 * origin is the only writer of the projection's date.
 */
export function assertSourceDateUnchanged(
  event: { kind: string },
  patch: Record<string, unknown>,
): void {
  if (event.kind !== "source") return;
  const touched = SOURCE_DATE_FIELDS.filter((field) => touchesDateField(patch, field));
  if (touched.length === 0) return;
  throw new EventsDomainError(
    "source_managed",
    "the date of a source event is managed by its origin module",
    { fields: touched },
  );
}
