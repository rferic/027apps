import type { DocumentsErrorCode } from "@027apps/papers/errors.js";
import type { DocumentEventLinkStatus } from "@027apps/papers/service.js";
import type { DocumentState } from "@027apps/papers/renewals.js";
import { appDocumentListLabels, type DocumentListLabels } from "@/lib/document-expiry";
import type { Translator } from "@/lib/app/types";

/** Every failure a Papers server action can surface, including app guards. */
export type PaperFailure = DocumentsErrorCode | "maintenance" | "rate_limited" | "failed";

export type PaperErrorLabels = Record<PaperFailure, string>;

export interface PaperLabels extends DocumentListLabels {
  papers: string;
  newDocument: string;
  editDocument: string;
  back: string;
  backToDocuments: string;
  filesNotice: string;
  edit: string;
  delete: string;
  cancel: string;
  more: string;
  save: string;
  saveChanges: string;
  createDocument: string;
  noMatches: string;
  noDocumentsInCategory: string;
  viewAll: string;
  viewByCategory: string;
  viewLabel: string;
  breadcrumb: string;
  documentsCount: string;
  archived: string;
  alertsOn: string;
  selectCategory: string;
  title: string;
  titleHelp: string;
  subject: string;
  subjectHelp: string;
  issuer: string;
  issuerHelp: string;
  issuedOn: string;
  expiresOn: string;
  documentNumber: string;
  numberHint: string;
  removeNumber: string;
  leaveEmptyNumber: string;
  alerts: string;
  createEventForExpiry: string;
  reminders: string;
  reminderDayTemplate: string;
  reminderDaySingle: string;
  dismissedHint: string;
  alertDaysLegend: string;
  alertDaysHelp: string;
  alertDaysPresets: string;
  alertDaysInput: string;
  alertDaysAdd: string;
  alertDaysRemoveTemplate: string;
  alertDaysDayTemplate: string;
  alertDaysErrors: {
    range: string;
    duplicate: string;
    max: string;
  };
  alertsOff: string;
  linkedToEvent: string;
  notSynced: string;
  eventDismissed: string;
  removalPending: string;
  renewalHistory: string;
  noRenewalsYet: string;
  started: string;
  finished: string;
  startRenewal: string;
  newExpiryDate: string;
  finishRenewal: string;
  cancelRenewal: string;
  renewalStartedOk: string;
  renewalFinishedOk: string;
  renewalCancelledOk: string;
  numberChange: string;
  keepNumber: string;
  changeNumber: string;
  newNumber: string;
  newNumberHistory: string;
  keepNumberHint: string;
  number: string;
  noNumber: string;
  keepCurrentNumber: string;
  archive: string;
  unarchive: string;
  archivedOk: string;
  unarchivedOk: string;
  areYouSure: string;
  searchCategories: string;
  unsavedChanges: string;
  saving: string;
  errors: PaperErrorLabels;
}

/** The Papers copy for the PWA screens, keyed by the English catalog text. */
export function paperErrorLabels(
  tr: Translator,
  includeEventLinks = true,
): PaperErrorLabels {
  const unavailable = includeEventLinks
    ? tr("The event could not be linked right now.")
    : tr("That did not work.");
  return {
    failed: tr("That did not work."),
    maintenance: tr("Maintenance mode is on: writes are blocked until it is turned off."),
    rate_limited: tr("Too many requests. Wait a moment and try again."),
    validation_failed: tr("Check the form and try again."),
    forbidden: tr("You cannot do that."),
    not_found: tr("That item no longer exists."),
    conflict: tr("That did not work."),
    expiry_not_advanced: tr("The new expiry must be later than the current one."),
    category_not_found: tr("That category does not exist."),
    invalid_renewal_transition: tr("That renewal step is not allowed right now."),
    document_archived: tr("An archived document cannot be changed that way."),
    event_link_unavailable: unavailable,
    event_link_no_access: unavailable,
    event_link_invalid_input: unavailable,
    event_link_source_mismatch: unavailable,
    event_link_sync_failed: includeEventLinks
      ? tr("The linked event could not be updated.")
      : tr("That did not work."),
    alerts_require_expiry: includeEventLinks
      ? tr("Alerts require an expiry date.")
      : tr("Check the form and try again."),
  };
}

export function paperFailureText(
  failure: string | undefined,
  errors: PaperErrorLabels,
): string {
  if (!failure) return errors.failed;
  return (errors as Record<string, string>)[failure] ?? errors.failed;
}

/** Labels the shared AlertDaysField consumes, taken from the PWA Papers copy. */
export function paperAlertDaysLabels(labels: PaperLabels) {
  return {
    legend: labels.alertDaysLegend,
    help: labels.alertDaysHelp,
    presets: labels.alertDaysPresets,
    inputLabel: labels.alertDaysInput,
    add: labels.alertDaysAdd,
    removeTemplate: labels.alertDaysRemoveTemplate,
    dayTemplate: labels.alertDaysDayTemplate,
    errors: labels.alertDaysErrors,
  };
}

export function paperStateLabel(state: DocumentState | string, tr: Translator): string {
  switch (state) {
    case "in_progress":
      return tr("In progress");
    case "renewed":
      return tr("Renewed");
    default:
      return tr("Pending");
  }
}

export function paperLinkStatusLabel(
  status: DocumentEventLinkStatus | string,
  tr: Translator,
): string {
  switch (status) {
    case "linked":
      return tr("Linked to an event");
    case "unsynced":
      return tr("Not synced");
    case "dismissed":
      return tr("Event dismissed");
    case "pending_removal":
      return tr("Removal pending");
    default:
      return tr("Alerts are off");
  }
}

const EMPTY_ALERT_DAYS_ERRORS = { range: "", duplicate: "", max: "" };

function eventLinkPaperLabels(tr: Translator, includeEventLinks: boolean) {
  if (!includeEventLinks) {
    return {
      alertsOn: "",
      alerts: "",
      createEventForExpiry: "",
      reminders: "",
      reminderDayTemplate: "",
      reminderDaySingle: "",
      dismissedHint: "",
      alertDaysLegend: "",
      alertDaysHelp: "",
      alertDaysPresets: "",
      alertDaysInput: "",
      alertDaysAdd: "",
      alertDaysRemoveTemplate: "",
      alertDaysDayTemplate: "",
      alertDaysErrors: EMPTY_ALERT_DAYS_ERRORS,
      alertsOff: "",
      linkedToEvent: "",
      notSynced: "",
      eventDismissed: "",
      removalPending: "",
    };
  }
  return {
    alertsOn: tr("Alerts on"),
    alerts: tr("Alerts"),
    createEventForExpiry: tr(
      "Turn on alerts so Dates reminds you before expiry. Each day in the list is a reminder.",
    ),
    reminders: tr("Reminders"),
    reminderDayTemplate: tr("{days} days before expiry"),
    reminderDaySingle: tr("1 day before expiry"),
    dismissedHint: tr("Edit the document to generate it again."),
    alertDaysLegend: tr("Days before expiry"),
    alertDaysHelp: tr(
      "Choose the days before expiry for reminders. Dates sends one reminder for each day in the list.",
    ),
    alertDaysPresets: tr("Quick presets"),
    alertDaysInput: tr("Days before"),
    alertDaysAdd: tr("Add reminder"),
    alertDaysRemoveTemplate: tr("Remove {days}"),
    alertDaysDayTemplate: tr("Days before: {days}"),
    alertDaysErrors: {
      range: tr("Enter a whole number from 1 to 365."),
      duplicate: tr("That reminder is already added."),
      max: tr("You can add up to 10 reminders."),
    },
    alertsOff: tr("Alerts are off"),
    linkedToEvent: tr("Linked to an event"),
    notSynced: tr("Not synced"),
    eventDismissed: tr("Event dismissed"),
    removalPending: tr("Removal pending"),
  };
}

/**
 * All Papers PWA copy, built once per request so every screen agrees. Without
 * the event port the event and alerts strings stay empty, so no copy about the
 * dates module ever reaches a client prop or the page.
 */
export function paperLabels(tr: Translator, includeEventLinks = true): PaperLabels {
  return {
    ...appDocumentListLabels(tr),
    ...eventLinkPaperLabels(tr, includeEventLinks),
    papers: tr("Papers"),
    newDocument: tr("New document"),
    editDocument: tr("Edit document"),
    back: tr("Back"),
    backToDocuments: tr("Back to documents"),
    filesNotice: tr("Files are stored only on the Android app"),
    edit: tr("Edit"),
    delete: tr("Delete"),
    cancel: tr("Cancel"),
    more: tr("More"),
    save: tr("Save"),
    saveChanges: tr("Save changes"),
    createDocument: tr("Create document"),
    noMatches: tr("No documents match these filters."),
    noDocumentsInCategory: tr("No documents in this category."),
    viewAll: tr("All"),
    viewByCategory: tr("By category"),
    viewLabel: tr("View"),
    breadcrumb: tr("Breadcrumb"),
    documentsCount: tr("Documents: {count}"),
    archived: tr("Archived"),
    selectCategory: tr("Select a category"),
    title: tr("Document name"),
    titleHelp: tr("Shown in the list. If left empty, the category name is used."),
    subject: tr("Who or what does it belong to?"),
    subjectHelp: tr("The person or item the document belongs to."),
    issuer: tr("Who issued it?"),
    issuerHelp: tr("The organisation or person that issued it (optional)."),
    issuedOn: tr("Issued on"),
    expiresOn: tr("Expires on"),
    documentNumber: tr("Number or reference"),
    numberHint: tr("ID, policy, card… Can be left empty."),
    removeNumber: tr("Remove number"),
    leaveEmptyNumber: tr("Leave empty to keep the current number."),
    renewalHistory: tr("Renewal history"),
    noRenewalsYet: tr("No renewals yet."),
    started: tr("Started"),
    finished: tr("Finished"),
    startRenewal: tr("Start renewal"),
    newExpiryDate: tr("New expiry date"),
    finishRenewal: tr("Finish renewal"),
    cancelRenewal: tr("Cancel renewal"),
    renewalStartedOk: tr("Renewal started"),
    renewalFinishedOk: tr("Renewal completed"),
    renewalCancelledOk: tr("Renewal cancelled"),
    numberChange: tr("Does the number change?"),
    keepNumber: tr("Keep the same number"),
    changeNumber: tr("Change the number"),
    newNumber: tr("New number"),
    newNumberHistory: tr("The current number will be saved in the history."),
    keepNumberHint: tr("The same number will be used for the new cycle."),
    number: tr("Number"),
    noNumber: tr("No number"),
    keepCurrentNumber: tr("Keep the current number"),
    archive: tr("Archive"),
    unarchive: tr("Unarchive"),
    archivedOk: tr("Document archived"),
    unarchivedOk: tr("Document unarchived"),
    areYouSure: tr("Are you sure?"),
    searchCategories: tr("Search categories"),
    unsavedChanges: tr("Discard unsaved changes?"),
    saving: tr("Saving…"),
    errors: paperErrorLabels(tr, includeEventLinks),
  };
}
