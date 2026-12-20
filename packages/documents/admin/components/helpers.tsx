import { expiryLabel, bandLabel, projectExpiry, expiryText, type ExpiryProjection } from "../../src/expiry";

export type Translate = (text: string, params?: Record<string, string | number>) => string;

export const DOCUMENTS_PATH = "/panel/documents/documents";
export const HOLDERS_PATH = "/panel/documents/holders";
export const MODULE_PATH = "/panel/documents";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuidParam(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && UUID.test(raw) ? raw : null;
}

export function textParam(value: string | string[] | undefined, max = 100): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, max);
}

export function pageParam(value: string | string[] | undefined): number {
  const parsed = Number(Array.isArray(value) ? value[0] : value);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
}

export function singleParam(value: string | string[] | undefined): string | null {
  return typeof value === "string" ? value : null;
}

/** A calendar date as read by the panel in its own locale (UTC-safe). */
export function formatDay(day: string | null | undefined, locale: string): string {
  if (!day) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) return day;
  try {
    return new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return day;
  }
}

export function stateLabel(state: string, tr: Translate): string {
  switch (state) {
    case "in_progress":
      return tr("In progress");
    case "renewed":
      return tr("Renewed");
    default:
      return tr("Pending");
  }
}

export function visibilityLabel(visibility: string, tr: Translate): string {
  return visibility === "private" ? tr("Private") : tr("Household");
}

export function errorLabel(code: string, tr: Translate): string {
  switch (code) {
    case "validation_failed":
      return tr("Check the form and try again.");
    case "category_not_found":
      return tr("That category does not exist.");
    case "alerts_require_expiry":
      return tr("Alerts require an expiry date.");
    case "event_link_unavailable":
      return tr("The event could not be linked right now.");
    case "event_link_sync_failed":
      return tr("The linked event could not be updated.");
    case "expiry_not_advanced":
      return tr("The new expiry must be later than the current one.");
    case "invalid_renewal_transition":
      return tr("That renewal step is not allowed right now.");
    case "document_archived":
      return tr("An archived document cannot be changed that way.");
    case "private_requires_holder_user":
      return tr("A private document needs a holder linked to a user.");
    case "holder_has_documents":
      return tr("This holder still has documents.");
    case "conflict":
      return tr("An active holder with that name already exists.");
    case "not_found":
      return tr("That item no longer exists.");
    case "forbidden":
      return tr("You cannot do that.");
    case "unavailable":
      return tr("The module is not available.");
    default:
      return tr("That did not work.");
  }
}

export function okLabel(ok: string, tr: Translate): string {
  if (ok === "deleted") return tr("Deleted.");
  return tr("Saved.");
}

export function linkStatusLabel(status: string, tr: Translate): string {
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

export function ExpiryBadge({
  expiry,
  locale,
  documentLabel,
}: {
  expiry: ExpiryProjection;
  locale: string;
  documentLabel?: string;
}) {
  const band = bandLabel(expiry, locale);
  return (
    <span
      data-expiry-status={expiry.expiry_status}
      data-days-left={expiry.days_left ?? undefined}
      className="inline-flex flex-wrap items-center gap-1"
    >
      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
        {expiryLabel(expiry, locale, documentLabel ? { document: documentLabel } : {})}
      </span>
      {band ? (
        <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          {band}
        </span>
      ) : null}
    </span>
  );
}

export function expiryOf(expiresOn: string | null, today: string): ExpiryProjection {
  return projectExpiry(expiresOn, today);
}

export function dueSoonHeading(locale: string): string {
  return expiryText("Expiring soon", locale);
}

/** The shared notice every panel documents screen carries (no attachments). */
export function FilesNotice({ tr }: { tr: Translate }) {
  return (
    <p data-files-notice="true" className="text-xs text-muted-foreground">
      {tr("Files are stored only on the Android app")}
    </p>
  );
}

export function ErrorBanner({ code, tr }: { code: string | null; tr: Translate }) {
  if (!code) return null;
  return (
    <p
      role="alert"
      className="rounded-control border border-destructive/40 bg-surface p-3 text-xs text-destructive"
    >
      {errorLabel(code, tr)}
    </p>
  );
}

export function OkBanner({ ok, tr }: { ok: string | null; tr: Translate }) {
  if (!ok) return null;
  return (
    <p
      role="status"
      className="rounded-control border border-border bg-surface p-3 text-xs text-muted-foreground"
    >
      {okLabel(ok, tr)}
    </p>
  );
}

export const CONTROL =
  "inline-flex min-h-9 items-center justify-center rounded-control border border-border bg-surface px-2.5 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const LINK =
  "font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const INPUT =
  "min-h-11 rounded-control border border-border bg-background px-2.5 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm";

export const FIELD = "flex min-w-40 flex-col gap-1 text-xs font-semibold";
