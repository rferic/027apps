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
  holder: string;
  chooseHolder: string;
  addHolderFirst: string;
  selectCategory: string;
  subject: string;
  issuer: string;
  issuedOn: string;
  expiresOn: string;
  visibility: string;
  household: string;
  private: string;
  documentNumber: string;
  numberHint: string;
  removeNumber: string;
  leaveEmptyNumber: string;
  alerts: string;
  createEventForExpiry: string;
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
  archive: string;
  unarchive: string;
  areYouSure: string;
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
    conflict: tr("An active holder with that name already exists."),
    holder_has_documents: tr("This holder still has documents."),
    expiry_not_advanced: tr("The new expiry must be later than the current one."),
    category_not_found: tr("That category does not exist."),
    invalid_renewal_transition: tr("That renewal step is not allowed right now."),
    document_archived: tr("An archived document cannot be changed that way."),
    private_requires_holder_user: tr("A private document needs a holder linked to a user."),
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

export function paperVisibilityLabel(visibility: string, tr: Translator): string {
  return visibility === "private" ? tr("Private") : tr("Household");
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

/**
 * All Papers PWA copy, built once per request so every screen agrees. Without
 * the event port the event and alerts strings stay empty, so no copy about the
 * dates module ever reaches a client prop or the page.
 */
export function paperLabels(tr: Translator, includeEventLinks = true): PaperLabels {
  return {
    ...appDocumentListLabels(tr),
    papers: tr("Papers"),
    newDocument: tr("New document"),
    editDocument: tr("Edit document"),
    back: tr("Back"),
    backToDocuments: tr("Back to documents"),
    filesNotice: tr("Files are stored only on the Android app"),
    edit: tr("Edit"),
    delete: tr("Delete"),
    cancel: tr("Cancel"),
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
    alertsOn: includeEventLinks ? tr("Alerts on") : "",
    holder: tr("Holder"),
    chooseHolder: tr("Choose a holder"),
    addHolderFirst: tr("Add a holder first."),
    selectCategory: tr("Select a category"),
    subject: tr("Subject"),
    issuer: tr("Issuer"),
    issuedOn: tr("Issued on"),
    expiresOn: tr("Expires on"),
    visibility: tr("Visibility"),
    household: tr("Household"),
    private: tr("Private"),
    documentNumber: tr("Document number"),
    numberHint: tr("Stored apart from the rest of the document and shown only when you ask."),
    removeNumber: tr("Remove number"),
    leaveEmptyNumber: tr("Leave empty to keep the current number."),
    alerts: includeEventLinks ? tr("Alerts") : "",
    createEventForExpiry: includeEventLinks ? tr("Create an event for this expiry") : "",
    alertsOff: includeEventLinks ? tr("Alerts are off") : "",
    linkedToEvent: includeEventLinks ? tr("Linked to an event") : "",
    notSynced: includeEventLinks ? tr("Not synced") : "",
    eventDismissed: includeEventLinks ? tr("Event dismissed") : "",
    removalPending: includeEventLinks ? tr("Removal pending") : "",
    renewalHistory: tr("Renewal history"),
    noRenewalsYet: tr("No renewals yet."),
    started: tr("Started"),
    finished: tr("Finished"),
    startRenewal: tr("Start renewal"),
    newExpiryDate: tr("New expiry date"),
    finishRenewal: tr("Finish renewal"),
    cancelRenewal: tr("Cancel renewal"),
    archive: tr("Archive"),
    unarchive: tr("Unarchive"),
    areYouSure: tr("Are you sure?"),
    errors: paperErrorLabels(tr, includeEventLinks),
  };
}
