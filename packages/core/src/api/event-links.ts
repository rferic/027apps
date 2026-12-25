/**
 * Cross-module event links: the port a module that owns a date uses to
 * project it into the dates module without knowing its schema or declaring it
 * as a dependency.
 *
 * The shape is fixed by the sprint 27/28 contract (spec §8.2): the port exposes
 * `available`, `create`, `update`, `get` and `remove`, and Core resolves it
 * from the caller's access to the dates module. The concrete adapter lives in
 * the dates package and is plugged in with `registerEventLinkFactory`; Core
 * owns the availability probe and the null implementation.
 */

import type { Caller } from "./types";
import type { QueryClient } from "./rate-limit-storage";

export type EventReminderUnit = "hours" | "days";

export interface EventReminderSpec {
  value: number;
  unit: EventReminderUnit;
}

export interface EventLinkSource {
  moduleKey: string;
  recordId: string;
  field: string;
}

export interface EventLinkInput {
  moduleKey: string;
  recordId: string;
  title: string;
  startsAt: string;
  reminders: EventReminderSpec[];
}

export interface EventLinkView {
  eventId: string;
  startsAt: string;
  title: string;
  reminders: EventReminderSpec[];
}

export type EventLinkErrorCode =
  | "unavailable"
  | "no_access"
  | "invalid_input"
  | "source_mismatch";

export class EventLinkError extends Error {
  readonly code: EventLinkErrorCode;

  constructor(code: EventLinkErrorCode) {
    super(code);
    this.name = "EventLinkError";
    this.code = code;
  }
}

export interface EventLinkPort {
  available(): Promise<boolean>;
  create(source: EventLinkSource, input: EventLinkInput): Promise<void>;
  update(source: EventLinkSource, input: EventLinkInput): Promise<void>;
  get(source: EventLinkSource): Promise<EventLinkView | null>;
  remove(source: EventLinkSource): Promise<void>;
}

/** The dates module's implementation: Core supplies `available()` around it. */
export type EventLinkAdapter = Omit<EventLinkPort, "available">;

export type EventLinkAdapterFactory = (deps: {
  caller: Caller;
  db: QueryClient;
}) => EventLinkAdapter;

/** The module key fixed for the dates module (sprint 27 D1). */
export const EVENT_LINK_MODULE_KEY = "dates";

const factories = new Map<string, EventLinkAdapterFactory>();

/**
 * Registers the real implementation for a module. The host wires it once at
 * startup (`apps/admin/src/lib/module-ports.ts`); resolving a module without a
 * registered factory returns the null implementation.
 */
export function registerEventLinkFactory(
  moduleKey: string,
  factory: EventLinkAdapterFactory,
): void {
  factories.set(moduleKey, factory);
}

/** Removes a registered implementation (host teardown and tests). */
export function unregisterEventLinkFactory(moduleKey: string): void {
  factories.delete(moduleKey);
}

const MODULE_ACCESS_SQL = `
  select 1
    from public.module_registry m
   where m.key = $1
     and m.state = 'active'
     and ($2::boolean
          or m.is_public
          or exists (
            select 1 from public.user_modules u
             where u.user_id = $3 and u.module_key = m.key and u.revoked_at is null
          ))
`;

function isAdminCaller(caller: Caller): boolean {
  if (caller.kind === "session") return caller.role === "admin" || caller.role === "super_admin";
  if (caller.kind === "service") return true;
  return false;
}

function callerUserId(caller: Caller): string | null {
  if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
    return caller.userId;
  }
  return null;
}

/**
 * Fresh access probe: the module must be installed and active, and the caller
 * must be an admin, a public module or hold an active grant. A probe failure
 * fails closed as unavailable, never throws.
 */
async function moduleIsAvailable(caller: Caller, db: QueryClient): Promise<boolean> {
  if (caller.kind === "anon") return false;
  const admin = isAdminCaller(caller);
  const userId = callerUserId(caller);
  if (!admin && !userId) return false;
  try {
    const { rows } = await db.query(MODULE_ACCESS_SQL, [EVENT_LINK_MODULE_KEY, admin, userId]);
    return rows.length > 0;
  } catch {
    // Deliberate degradation: an unreachable registry answers "unavailable".
    return false;
  }
}

function nullEventLinkPort(): EventLinkPort {
  return {
    async available() {
      return false;
    },
    async create() {
      throw new EventLinkError("unavailable");
    },
    async update() {
      throw new EventLinkError("unavailable");
    },
    async get() {
      throw new EventLinkError("unavailable");
    },
    async remove() {
      throw new EventLinkError("unavailable");
    },
  };
}

/**
 * Resolves the dates port for a caller and the use case's connection. Never
 * returns `null`: when the module is not installed, not active, the caller has
 * no access or no implementation is registered, it returns the null
 * implementation, whose every operation rejects with `unavailable`.
 */
export async function resolveEventLinkPort(options: {
  caller: Caller;
  db: QueryClient;
}): Promise<EventLinkPort> {
  const { caller, db } = options;
  const factoryFor = (): EventLinkAdapterFactory | undefined =>
    factories.get(EVENT_LINK_MODULE_KEY);

  if (!factoryFor() || !(await moduleIsAvailable(caller, db))) return nullEventLinkPort();

  let adapter: EventLinkAdapter | null = null;

  const availableAdapter = async (): Promise<EventLinkAdapter> => {
    const factory = factoryFor();
    if (!factory || !(await moduleIsAvailable(caller, db))) {
      throw new EventLinkError("unavailable");
    }
    if (!adapter) adapter = factory({ caller, db });
    return adapter;
  };

  return {
    async available() {
      if (!factoryFor()) return false;
      return moduleIsAvailable(caller, db);
    },
    async create(source, input) {
      return (await availableAdapter()).create(source, input);
    },
    async update(source, input) {
      return (await availableAdapter()).update(source, input);
    },
    async get(source) {
      return (await availableAdapter()).get(source);
    },
    async remove(source) {
      return (await availableAdapter()).remove(source);
    },
  };
}

/** A stored in-memory projection, including the dismissal flag. */
interface InMemoryEntry {
  eventId: string;
  title: string;
  startsAt: string;
  reminders: EventReminderSpec[];
  dismissed: boolean;
}

export interface InMemoryEventLinkOptions {
  /** Starts unavailable when true, to exercise the null behavior. Defaults to true. */
  available?: boolean;
}

export interface InMemoryEventLinkPort extends EventLinkPort {
  /** Test helper: marks the projection dismissed (hidden and frozen, like a user delete). */
  dismiss(source: EventLinkSource): void;
  /** Test helper: flips availability after resolution. */
  setAvailable(available: boolean): void;
}

const MAX_REMINDERS = 10;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?Z$/;

function invalidInput(): EventLinkError {
  return new EventLinkError("invalid_input");
}

function isBoundedString(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= maxLength;
}

function assertValidSource(source: EventLinkSource): void {
  if (
    source === null ||
    typeof source !== "object" ||
    !isBoundedString(source.moduleKey, 64) ||
    !isBoundedString(source.recordId, 128) ||
    !isBoundedString(source.field, 64)
  ) {
    throw invalidInput();
  }
}

function assertSourceMatchesInput(source: EventLinkSource, input: EventLinkInput): void {
  if (input === null || typeof input !== "object") throw invalidInput();
  if (input.moduleKey !== source.moduleKey || input.recordId !== source.recordId) {
    throw new EventLinkError("source_mismatch");
  }
}

function assertValidTitle(title: unknown): void {
  if (typeof title !== "string") throw invalidInput();
  const length = title.trim().length;
  if (length < 1 || length > 120) throw invalidInput();
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidStartsAt(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const dateOnly = DATE_ONLY.exec(value);
  if (dateOnly) {
    return isValidCalendarDate(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]));
  }
  const instant = INSTANT.exec(value);
  if (!instant) return false;
  const [, year, month, day, hour, minute, second] = instant;
  if (!isValidCalendarDate(Number(year), Number(month), Number(day))) return false;
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return false;
  return !Number.isNaN(Date.parse(value));
}

function validateReminders(reminders: unknown): EventReminderSpec[] {
  if (!Array.isArray(reminders) || reminders.length > MAX_REMINDERS) throw invalidInput();
  const seen = new Set<string>();
  const validated: EventReminderSpec[] = [];
  for (const item of reminders) {
    if (item === null || typeof item !== "object") throw invalidInput();
    const { value, unit } = item as { value?: unknown; unit?: unknown };
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 365) {
      throw invalidInput();
    }
    if (unit !== "hours" && unit !== "days") throw invalidInput();
    const key = `${unit}:${value}`;
    if (seen.has(key)) throw invalidInput();
    seen.add(key);
    validated.push({ value, unit });
  }
  return validated;
}

function copyReminders(reminders: EventReminderSpec[]): EventReminderSpec[] {
  return reminders.map((reminder) => ({ value: reminder.value, unit: reminder.unit }));
}

/**
 * In-memory double of the port for tests and consumers that must not touch the
 * dates schema. It keeps the contract: idempotent `create`/`remove`, `update`
 * rewriting `startsAt` and the validated `reminders` spec (ignoring the title),
 * `source_mismatch`, `invalid_input`, the dismissed-projection rules and the
 * `unavailable` rejection of every operation. Clock-dependent expiry of a
 * reminder is enforced by the dates adapter, not here.
 */
export function createInMemoryEventLinkPort(
  options: InMemoryEventLinkOptions = {},
): InMemoryEventLinkPort {
  let available = options.available ?? true;
  const entries = new Map<string, InMemoryEntry>();

  function keyOf(source: EventLinkSource): string {
    return JSON.stringify([source.moduleKey, source.recordId, source.field]);
  }

  function ensureAvailable(): void {
    if (!available) throw new EventLinkError("unavailable");
  }

  return {
    async available() {
      return available;
    },

    async create(source, input) {
      ensureAvailable();
      assertValidSource(source);
      assertSourceMatchesInput(source, input);
      assertValidTitle(input.title);
      if (!isValidStartsAt(input.startsAt)) throw invalidInput();
      const reminders = validateReminders(input.reminders);
      const key = keyOf(source);
      if (entries.has(key)) return;
      entries.set(key, {
        eventId: crypto.randomUUID(),
        title: input.title,
        startsAt: input.startsAt,
        reminders,
        dismissed: false,
      });
    },

    async update(source, input) {
      ensureAvailable();
      assertValidSource(source);
      assertSourceMatchesInput(source, input);
      if (!isValidStartsAt(input.startsAt)) throw invalidInput();
      const reminders = validateReminders(input.reminders);
      const entry = entries.get(keyOf(source));
      if (!entry) throw invalidInput();
      if (entry.dismissed) return;
      entry.startsAt = input.startsAt;
      entry.reminders = reminders;
    },

    async get(source) {
      ensureAvailable();
      assertValidSource(source);
      const entry = entries.get(keyOf(source));
      if (!entry || entry.dismissed) return null;
      return {
        eventId: entry.eventId,
        startsAt: entry.startsAt,
        title: entry.title,
        reminders: copyReminders(entry.reminders),
      };
    },

    async remove(source) {
      ensureAvailable();
      assertValidSource(source);
      entries.delete(keyOf(source));
    },

    dismiss(source) {
      assertValidSource(source);
      const entry = entries.get(keyOf(source));
      if (entry) entry.dismissed = true;
    },

    setAvailable(next) {
      available = next;
    },
  };
}
