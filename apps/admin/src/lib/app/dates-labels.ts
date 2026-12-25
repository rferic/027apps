import type { Translator } from "@/lib/app/types";
import { categoryLabel, localizedCatalogue } from "@027apps/dates/catalogue.js";
import type {
  CategoryStyleGroupOption,
  CategoryStyleOption,
} from "@027apps/dates/admin/components/category-style";
import type { ParticipantPickerLabels } from "@027apps/dates/admin/components/participant-picker";

/** Failure codes a Dates server action can return; the views translate each one. */
export type DatesActionFailure =
  | "failed"
  | "validation_failed"
  | "source_managed"
  | "owner_cannot_leave"
  | "not_found"
  | "forbidden"
  | "maintenance"
  | "rate_limited";

export interface DatesFailureLabels {
  failed: string;
  validationFailed: string;
  sourceManaged: string;
  ownerCannotLeave: string;
  notFound: string;
  forbidden: string;
  maintenance: string;
  rateLimited: string;
}

export function datesFailureLabels(tr: Translator): DatesFailureLabels {
  return {
    failed: tr("Something went wrong. Please try again."),
    validationFailed: tr(
      "Check the event fields: the time shape or reminders are not valid.",
    ),
    sourceManaged: tr(
      "The date of an event linked to another module is managed by that module.",
    ),
    ownerCannotLeave: tr("The event owner cannot leave."),
    notFound: tr("Event not found."),
    forbidden: tr("You do not have permission to edit this event."),
    maintenance: tr("Maintenance mode is on: writes are blocked until it is turned off."),
    rateLimited: tr("Too many requests. Wait a moment and try again."),
  };
}

export function datesFailureText(
  failure: DatesActionFailure | undefined,
  labels: DatesFailureLabels,
): string | null {
  if (!failure) return null;
  switch (failure) {
    case "validation_failed":
      return labels.validationFailed;
    case "source_managed":
      return labels.sourceManaged;
    case "owner_cannot_leave":
      return labels.ownerCannotLeave;
    case "not_found":
      return labels.notFound;
    case "forbidden":
      return labels.forbidden;
    case "maintenance":
      return labels.maintenance;
    case "rate_limited":
      return labels.rateLimited;
    default:
      return labels.failed;
  }
}

export interface DatesFormLabels extends DatesFailureLabels, ParticipantPickerLabels {
  type: string;
  title: string;
  notes: string;
  time: string;
  kindBirthday: string;
  kindAnniversary: string;
  kindReminder: string;
  shapeAllDay: string;
  shapeTimed: string;
  shapeRange: string;
  startsOn: string;
  endsOnOptional: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  reminders: string;
  reminderN: string;
  unit: string;
  days: string;
  hours: string;
  dayUnit: string;
  hourUnit: string;
  remove: string;
  addReminder: string;
  reminderHint: string;
  maxRemindersNote: string;
  freeTextParticipants: string;
  onlyCreatorParticipants: string;
  noParticipants: string;
  cancel: string;
  errorTitle: string;
  errorTitleLong: string;
  errorNotesLong: string;
  errorStart: string;
  errorEnd: string;
  errorEndBeforeStart: string;
  errorKindAllDay: string;
  errorReminderValue: string;
  errorReminderDuplicate: string;
  errorReminderMax: string;
  searchCategories: string;
  unsavedChanges: string;
  saving: string;
  groups: CategoryStyleOption[];
  categories: CategoryStyleGroupOption[];
  sourceLabel: string;
  googleLabel: string;
}

export function datesFormLabels(
  tr: Translator,
  maxReminders: number,
  locale = "en",
): DatesFormLabels {
  const catalogue = localizedCatalogue(locale);
  return {
    ...datesFailureLabels(tr),
    type: tr("Type"),
    title: tr("Title"),
    notes: tr("Notes"),
    time: tr("Time"),
    kindBirthday: tr("Birthday"),
    kindAnniversary: tr("Anniversary"),
    kindReminder: tr("Reminder"),
    shapeAllDay: tr("All day event"),
    shapeTimed: tr("At a time"),
    shapeRange: tr("Time range"),
    startsOn: tr("Starts on"),
    endsOnOptional: tr("Ends on (optional)"),
    startDate: tr("Start date"),
    startTime: tr("Start time"),
    endDate: tr("End date"),
    endTime: tr("End time"),
    reminders: tr("Reminders"),
    reminderN: tr("Reminder {n}"),
    unit: tr("Unit"),
    days: tr("Days"),
    hours: tr("Hours"),
    dayUnit: tr("Day"),
    hourUnit: tr("Hour"),
    remove: tr("Remove"),
    addReminder: tr("Add reminder"),
    reminderHint: tr("Leave a value empty to skip that reminder."),
    maxRemindersNote: tr("At most {max} reminders.", { max: maxReminders }),
    participants: tr("Participants"),
    peopleWithAccess: tr("People with access"),
    noPeopleWithAccess: tr("No people with access."),
    searchPeople: tr("Search people…"),
    noResults: tr("No people match your search."),
    allSelected: tr("All people with access are selected."),
    selectedCount: tr("Selected: {count}"),
    removePerson: tr("Remove {name}"),
    guests: tr("Guests"),
    guestTag: tr("Guest"),
    guestWithoutAccount: tr("Guest without an account"),
    guestName: tr("Guest name"),
    addGuest: tr("Add guest"),
    guestHint: tr("Guests without an account: only their name is saved."),
    freeTextParticipants: tr("Free-text participants (comma separated)"),
    onlyCreatorParticipants: tr("Only the creator can manage participants."),
    noParticipants: tr("No participants."),
    cancel: tr("Cancel"),
    errorTitle: tr("Enter a title (up to 120 characters)."),
    errorTitleLong: tr("The title is too long."),
    errorNotesLong: tr("The notes are too long."),
    errorStart: tr("Enter a valid start date and time."),
    errorEnd: tr("Enter a valid end date and time."),
    errorEndBeforeStart: tr("The end must be after the start."),
    errorKindAllDay: tr("Birthdays and anniversaries must be all-day events."),
    errorReminderValue: tr("Reminder values must be between 1 and 365."),
    errorReminderDuplicate: tr("Reminders cannot repeat the same offset."),
    errorReminderMax: tr("At most {max} reminders are allowed.", { max: maxReminders }),
    searchCategories: tr("Search categories"),
    unsavedChanges: tr("Discard unsaved changes?"),
    saving: tr("Saving…"),
    groups: catalogue.groups.map((group) => ({
      value: group.key,
      label: group.label,
      color: group.color,
      icon: group.icon,
    })),
    categories: catalogue.categories.map((category) => ({
      value: category.key,
      label: category.label,
      color: category.color,
      icon: category.icon,
      groupKey: category.group_key,
    })),
    sourceLabel: catalogue.source.label,
    googleLabel: categoryLabel("google", locale),
  };
}

export interface DatesDetailLabels extends DatesFailureLabels {
  edit: string;
  delete: string;
  deleteConfirm: string;
  leave: string;
  leaveConfirm: string;
  cancel: string;
}

export function datesDetailLabels(tr: Translator): DatesDetailLabels {
  return {
    ...datesFailureLabels(tr),
    edit: tr("Edit"),
    delete: tr("Delete event"),
    deleteConfirm: tr("Delete this event for everyone?"),
    leave: tr("Leave event"),
    leaveConfirm: tr("Leave this event?"),
    cancel: tr("Cancel"),
  };
}
