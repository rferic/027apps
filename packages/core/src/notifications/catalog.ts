/**
 * The notification kinds a device can silence (sprint 17, task 02).
 *
 * An event name is not a user-facing kind: `owe_no.movement_updated` and
 * `owe_no.movement_deleted` share the "edited or deleted" switch. The Core owns
 * the catalog so the sender, the API and the app agree on the same keys.
 */
export type NotificationKind =
  | "invitation.requested"
  | "invitation.request_resolved"
  | "owe_no.movement_created"
  | "owe_no.movement_changed"
  | "todo.task"
  | "todo.overdue"
  | "todo.request"
  | "todo.season"
  | "finances.statement_missing"
  | "dates.reminder"
  | "routines.take"
  | "routines.courtesy";

export interface NotificationType {
  key: NotificationKind;
  /** `null` for the Core's own notifications, which belong to no module. */
  module: string | null;
}

export const NOTIFICATION_TYPES: readonly NotificationType[] = [
  { key: "invitation.requested", module: null },
  { key: "invitation.request_resolved", module: null },
  { key: "owe_no.movement_created", module: "owe-no" },
  { key: "owe_no.movement_changed", module: "owe-no" },
  { key: "todo.task", module: "todo" },
  { key: "todo.overdue", module: "todo" },
  { key: "todo.request", module: "todo" },
  { key: "todo.season", module: "todo" },
  { key: "finances.statement_missing", module: "finances" },
  { key: "dates.reminder", module: "dates" },
  { key: "routines.take", module: "routines" },
  { key: "routines.courtesy", module: "routines" },
];

/**
 * Outbox event type → kind. Anything missing here is not mappable: the sender
 * leaves it untouched (a new module's push is never silenced by accident) and
 * the API refuses to store a mute for it.
 */
const EVENT_KIND: Readonly<Record<string, NotificationKind>> = {
  "invitation.requested": "invitation.requested",
  "invitation.request_resolved": "invitation.request_resolved",
  "owe_no.movement_created": "owe_no.movement_created",
  "owe_no.movement_updated": "owe_no.movement_changed",
  "owe_no.movement_deleted": "owe_no.movement_changed",
  // NotNow: a task moving (created, assigned, released, done) is one switch; the
  // deadline, the requests and the season close have their own.
  "todo.task_created": "todo.task",
  "todo.task_created_assigned": "todo.task",
  "todo.task_assigned": "todo.task",
  "todo.task_released": "todo.task",
  "todo.task_completed": "todo.task",
  "todo.task_overdue": "todo.overdue",
  "todo.task_overdue_assigned": "todo.overdue",
  "todo.task_planned": "todo.task",
  "todo.task_planned_assigned": "todo.task",
  "todo.task_missed_period": "todo.overdue",
  "todo.task_missed_period_assigned": "todo.overdue",
  "todo.request_created": "todo.request",
  "todo.request_resolved": "todo.request",
  "todo.season_closed": "todo.season",
  "finances.statement_missing": "finances.statement_missing",
  // Dates: the dates module's only notification kind (sprint 27).
  "dates.reminder": "dates.reminder",
  // Routines: the take push for the PWA and the shared courtesy push.
  "routines.take": "routines.take",
  "routines.courtesy": "routines.courtesy",
};

export function notificationKind(eventType: string): NotificationKind | null {
  return EVENT_KIND[eventType] ?? null;
}

export function isNotificationKind(value: string): value is NotificationKind {
  return NOTIFICATION_TYPES.some((type) => type.key === value);
}
