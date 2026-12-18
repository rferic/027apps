import { DocumentsDomainError } from "./errors";

/**
 * Documents renewal state machine (spec 2026-12-14 §5).
 *
 * `caducado`, `por vencer` and `al día` are read-time projections of
 * `expires_on`; the stored state has only three values. There is no automatic
 * transition: every change needs an explicit action, and archiving is a flag
 * (`archived_at`) that never changes the state.
 */
export type DocumentState = "pending" | "in_progress" | "renewed";
export const DOCUMENT_STATES: readonly DocumentState[] = ["pending", "in_progress", "renewed"];

export type RenewalAction = "start" | "finish" | "cancel";
export type ArchiveAction = "archive" | "unarchive";
export type DocumentAction = RenewalAction | ArchiveAction;

export type RenewalEffect = "open_cycle" | "close_cycle" | "close_cycle_with_renewal";

export interface RenewalTransition {
  readonly from: DocumentState;
  readonly action: RenewalAction;
  readonly to: DocumentState;
  readonly effect: RenewalEffect;
  /** `start` opens a cycle in `document_renewals`. */
  readonly opensCycle: boolean;
  /** `cancel` and `finish` close the open cycle. */
  readonly closesCycle: boolean;
}

/** Every valid renewal transition; any pair outside this table is refused. */
export const RENEWAL_TRANSITIONS: readonly RenewalTransition[] = [
  {
    from: "pending",
    action: "start",
    to: "in_progress",
    effect: "open_cycle",
    opensCycle: true,
    closesCycle: false,
  },
  {
    from: "renewed",
    action: "start",
    to: "in_progress",
    effect: "open_cycle",
    opensCycle: true,
    closesCycle: false,
  },
  {
    from: "in_progress",
    action: "cancel",
    to: "pending",
    effect: "close_cycle",
    opensCycle: false,
    closesCycle: true,
  },
  {
    from: "in_progress",
    action: "finish",
    to: "renewed",
    effect: "close_cycle_with_renewal",
    opensCycle: false,
    closesCycle: true,
  },
];

export function findRenewalTransition(
  from: DocumentState,
  action: RenewalAction,
): RenewalTransition | undefined {
  return RENEWAL_TRANSITIONS.find((entry) => entry.from === from && entry.action === action);
}

export function canRenewalTransition(from: DocumentState, action: RenewalAction): boolean {
  return findRenewalTransition(from, action) !== undefined;
}

/** Resolves one renewal action or throws `invalid_renewal_transition`. */
export function nextRenewalState(from: DocumentState, action: RenewalAction): RenewalTransition {
  const transition = findRenewalTransition(from, action);
  if (!transition) {
    throw new DocumentsDomainError(
      "invalid_renewal_transition",
      `renewal action ${action} is not valid from ${from}`,
      { from, action },
    );
  }
  return transition;
}

/**
 * The state after an explicit document action. Archiving and unarchiving are
 * not state transitions: they keep the current state unchanged.
 */
export function nextDocumentState(from: DocumentState, action: DocumentAction): DocumentState {
  if (action === "archive" || action === "unarchive") return from;
  return nextRenewalState(from, action).to;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day in `YYYY-MM-DD`; "2026-02-31" is not. */
export function isCalendarDate(day: string): boolean {
  if (!DAY.test(day)) return false;
  const [year, month, date] = day.split("-").map(Number);
  const at = new Date(Date.UTC(year!, month! - 1, date!));
  return (
    at.getUTCFullYear() === year && at.getUTCMonth() === month! - 1 && at.getUTCDate() === date
  );
}

/**
 * A renewal must advance the expiry: equal or earlier is a typo and would
 * leave an event projection with the wrong date (spec §5.4).
 */
export function assertExpiryAdvances(current: string | null, next: string): void {
  if (!isCalendarDate(next)) {
    throw new DocumentsDomainError(
      "validation_failed",
      "expires_on must be a real day (YYYY-MM-DD)",
    );
  }
  if (current === null) {
    throw new DocumentsDomainError(
      "invalid_renewal_transition",
      "a document without an expiry date cannot be renewed",
    );
  }
  if (next <= current) {
    throw new DocumentsDomainError(
      "expiry_not_advanced",
      "the new expiry date must be later than the current one",
      { expires_before: current, expires_after: next },
    );
  }
}

/** The calendar date of `at` in `timezone`, as `YYYY-MM-DD`. */
export function localDate(at: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
