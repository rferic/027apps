import type { NotificationKind } from "@027apps/core/notifications/catalog.js";
import type { Translator } from "@/lib/app/types";

/**
 * The catalogue's user-facing name, written as literal `t()` calls so the i18n
 * scan indexes every one and no notice is left in English. The switch is the
 * same list the Android app shows in its notifications screen.
 */
// One case per notification kind: the catalogue grows by adding branches.
// eslint-disable-next-line complexity
export function notificationLabel(key: NotificationKind, tr: Translator): string {
  switch (key) {
    case "invitation.requested":
      return tr("Seat requests");
    case "invitation.request_resolved":
      return tr("Answers to my requests");
    case "owe_no.movement_created":
      return tr("New expense");
    case "owe_no.movement_changed":
      return tr("Expense edited or deleted");
    case "todo.task":
      return tr("Task created, taken or done");
    case "todo.overdue":
      return tr("Task overdue");
    case "todo.request":
      return tr("Task requested");
    case "todo.season":
      return tr("Season closed");
    case "finances.statement_missing":
      return tr("Missing statement reminder");
    case "dates.reminder":
      return tr("Date reminders");
    case "routines.take":
      return tr("Routine reminders");
    case "routines.courtesy":
      return tr("Routine updates");
    default:
      return key;
  }
}
