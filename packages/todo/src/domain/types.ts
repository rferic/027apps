import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";

/** The database these use cases talk to (the module schema, no RLS bypass). */
export interface TodoDb extends QueryClient {}

export interface TodoDeps {
  db: TodoDb;
  /** Runs a use case atomically when the caller can offer a transaction. */
  withTransaction?: <T>(fn: (db: TodoDb) => Promise<T>) => Promise<T>;
  /** Injected clock: the jobs and the tests need to move "now". */
  now?: () => Date;
  /** Overrides the instance `request_ttl_hours` setting in tests. */
  requestTtlHours?: number;
  /** The instance `default_power` a new task starts with, when the group plays. */
  defaultPower?: number | null;
}

export type TodoGroupKind = "group" | "personal";
export type TodoGroup = {
  id: string;
  name: string;
  kind: TodoGroupKind;
  ownerId: string | null;
  timezone: string;
  powerEnabled: boolean;
  powerPeriod: "infinite" | "weekly" | "monthly" | "yearly";
  seasonNumber: number;
  seasonStartedOn: string;
};

export type TodoTaskState = "pending" | "done";
export type TodoRecurrence = "none" | "daily" | "weekly" | "monthly" | "yearly";

export type TodoTask = {
  id: string;
  groupId: string;
  title: string;
  notes: string | null;
  power: number | null;
  assigneeId: string | null;
  state: TodoTaskState;
  recurrence: TodoRecurrence;
  keepAssignee: boolean;
  /** The day the task is wanted, `YYYY-MM-DD`, one-off tasks only. */
  plannedOn: string | null;
  /** Local `HH:MM` of the planned day, or null for "that day". */
  plannedTime: string | null;
  dueOn: string | null;
  /** Local `HH:MM` of the deadline; without it the task is due when the day ends. */
  dueTime: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  /** Last day the recurrence may still open a period, `YYYY-MM-DD`; null = never ends. */
  repeatUntil: string | null;
  completedAt: string | null;
};
