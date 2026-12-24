import type { ReactElement } from "react";
import { t } from "@027apps/i18n/t.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import {
  localizedCatalogue,
  type DocumentCategoryColor,
  type DocumentCategoryIcon,
} from "../../src/catalogue";
import { DocumentsDomainError } from "../../src/errors";
import {
  canOfferAlertsSwitch,
  isDueSoon,
  projectExpiry,
  expiryLabel,
  expiryText,
  type ExpiryStatus,
} from "../../src/expiry";
import { listDocuments, type DocumentListOptions } from "../../src/list";
import { buildPaperFolders, resolvePaperFolderPath } from "../../src/folders";
import type { PaperViewMode } from "../../src/preferences";
import { DOCUMENT_NUMBER_MAX_LENGTH, DOCUMENT_NUMBER_RETENTION_DAYS, maskedDocumentNumber } from "../../src/numbers";
import {
  getDocumentDetail,
  instanceToday,
  isDocumentEventLinkAvailable,
  listDocumentSummaries,
  listRenewalHistory,
  type DocumentEventLinkView,
  type DocumentRenewalCycle,
  type DocumentSummary,
} from "../../src/service";
import { documentDisplayTitle, presentDocument, type DocumentView } from "../../src/views";
import { AlertDaysField } from "../components/alert-days-field";
import { DocumentNumberReveal } from "../components/document-number-reveal";
import {
  CatalogueFilterChips,
  CategoryChip,
  CategoryChoices,
} from "../components/category-style";
import { ConfirmForm } from "../components/confirm-form";
import {
  PaperFolderBreadcrumbs,
  PaperFolderEmpty,
  PaperFolderList,
  PaperViewTabs,
} from "../components/folder-view";
import { PaperViewMemory } from "../components/paper-view-memory";
import {
  CONTROL,
  PAPERS_PATH,
  ErrorBanner,
  ExpiryBadge,
  FIELD,
  FilesNotice,
  INPUT,
  LINK,
  OkBanner,
  expiryOf,
  formatDay,
  linkStatusLabel,
  stateLabel,
  singleParam,
  textParam,
  uuidParam,
  pageParam,
  type Translate,
} from "../components/helpers";

export interface DocumentPanelActions {
  create?: (formData: FormData) => void | Promise<void>;
  update?: (formData: FormData) => void | Promise<void>;
  remove?: (formData: FormData) => void | Promise<void>;
  renew?: (formData: FormData) => void | Promise<void>;
  archive?: (formData: FormData) => void | Promise<void>;
  revealNumber?: (documentId: string) => Promise<{
    ok: boolean;
    number?: string;
    code?: string;
  }>;
}

export interface DocumentsPanelPageProps {
  context: ModulePageContext;
  actions?: DocumentPanelActions;
}

interface CatalogueOptions {
  groups: { key: string; label: string; color: DocumentCategoryColor; icon: DocumentCategoryIcon }[];
  categories: {
    key: string;
    label: string;
    group_key: string;
    color: DocumentCategoryColor;
    icon: DocumentCategoryIcon;
  }[];
}

function catalogueOptions(context: ModulePageContext): CatalogueOptions {
  const catalogue = localizedCatalogue(context.locale);
  return {
    groups: catalogue.groups.map((group) => ({
      key: group.key,
      label: group.label,
      color: group.color,
      icon: group.icon,
    })),
    categories: catalogue.categories.map((category) => ({
      key: category.key,
      label: category.label,
      group_key: category.group_key,
      color: category.color,
      icon: category.icon,
    })),
  };
}

const DEFAULT_ALERT_DAYS = [60, 30, 7];

const PRIMARY_CONTROL =
  "inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";
const DANGER_CONTROL =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-destructive/40 bg-surface px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const TEXT_ACTION =
  "inline-flex min-h-11 items-center rounded-control px-2 text-xs font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function alertDaysLabels(tr: Translate) {
  return {
    legend: tr("Days before expiry"),
    help: tr("Choose the days before expiry for reminders. Dates sends one reminder for each day in the list."),
    presets: tr("Quick presets"),
    inputLabel: tr("Days before"),
    add: tr("Add reminder"),
    removeTemplate: tr("Remove {days}"),
    dayTemplate: tr("Days before: {days}"),
    errors: {
      range: tr("Enter a whole number from 1 to 365."),
      duplicate: tr("That reminder is already added."),
      max: tr("You can add up to 10 reminders."),
    },
  };
}

function searchText(value: string | string[] | undefined, max = 100): string | undefined {
  const parsed = textParam(value, max);
  return parsed ?? undefined;
}

async function safeAvailability(
  deps: {
    db: ModulePageContext["db"];
    caller: ModulePageContext["caller"];
    locale: string;
  },
  userId: string,
): Promise<boolean> {
  try {
    return await isDocumentEventLinkAvailable(deps, userId);
  } catch {
    return false;
  }
}

async function safeHistory(
  deps: { db: ModulePageContext["db"] },
  userId: string,
  documentId: string,
): Promise<DocumentRenewalCycle[]> {
  try {
    return await listRenewalHistory(deps, userId, documentId);
  } catch {
    return [];
  }
}

function choiceGroups(catalogue: CatalogueOptions) {
  return catalogue.groups.map((group) => ({
    value: group.key,
    label: group.label,
    color: group.color,
    icon: group.icon,
  }));
}

function choiceCategories(catalogue: CatalogueOptions) {
  return catalogue.categories.map((category) => ({
    value: category.key,
    label: category.label,
    groupKey: category.group_key,
    color: category.color,
    icon: category.icon,
  }));
}

function DocumentForm({
  mode,
  context,
  tr,
  catalogue,
  document,
  eventLinkAvailable,
  actions,
  error,
  ok,
}: {
  mode: "create" | "edit";
  context: ModulePageContext;
  tr: Translate;
  catalogue: CatalogueOptions;
  document?: DocumentView;
  eventLinkAvailable: boolean;
  actions: DocumentPanelActions;
  error: string | null;
  ok: string | null;
}) {
  const showAlertsOnForm =
    eventLinkAvailable && (mode === "create" || Boolean(document?.expires_on && !document?.archived_at));
  const action = mode === "create" ? actions.create : actions.update;
  const cancelHref =
    mode === "edit" && document
      ? `${PAPERS_PATH}?document=${encodeURIComponent(document.id)}`
      : PAPERS_PATH;
  return (
    <section aria-labelledby="document-form-title" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 id="document-form-title" className="text-base font-bold">
          {mode === "create" ? tr("New document") : tr("Edit document")}
        </h1>
        <FilesNotice tr={tr} />
      </header>
      <ErrorBanner code={error} tr={tr} />
      <OkBanner ok={ok} tr={tr} />
      <form
        action={action}
        data-document-form={mode}
        className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4"
      >
        {document ? <input type="hidden" name="document" value={document.id} /> : null}
        <CategoryChoices
          name="category_key"
          legend={tr("Category")}
          groups={choiceGroups(catalogue)}
          categories={choiceCategories(catalogue)}
          defaultValue={document?.category_key ?? ""}
        />
        <label className={FIELD}>
          <span>{tr("Document name")}</span>
          <input
            type="text"
            name="title"
            maxLength={120}
            defaultValue={document?.title ?? ""}
            className={INPUT}
          />
          <span className="text-[11px] font-normal text-muted-foreground">
            {tr("Shown in the list. If left empty, the category name is used.")}
          </span>
        </label>
        <label className={FIELD}>
          <span>{tr("Who or what does it belong to?")}</span>
          <input
            type="text"
            name="subject"
            maxLength={60}
            defaultValue={document?.subject ?? ""}
            className={INPUT}
          />
          <span className="text-[11px] font-normal text-muted-foreground">
            {tr("The person or item the document belongs to.")}
          </span>
        </label>
        <label className={FIELD}>
          <span>{tr("Who issued it?")}</span>
          <input
            type="text"
            name="issuer"
            maxLength={80}
            defaultValue={document?.issuer ?? ""}
            className={INPUT}
          />
          <span className="text-[11px] font-normal text-muted-foreground">
            {tr("The organisation or person that issued it (optional).")}
          </span>
        </label>
        <label className={FIELD}>
          <span>{tr("Number or reference")}</span>
          <input
            type="text"
            name="number"
            maxLength={DOCUMENT_NUMBER_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            className={INPUT}
          />
          <span className="text-[11px] font-normal text-muted-foreground">
            {tr("ID, policy, card… Can be left empty.")}
          </span>
          {mode === "edit" ? (
            <span className="text-[11px] font-normal text-muted-foreground">
              {tr("Leave empty to keep the current number.")}
            </span>
          ) : null}
        </label>
        {mode === "edit" && document?.number_last4 ? (
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" name="remove_number" value="1" />
            {tr("Remove number")}
          </label>
        ) : null}
        <label className={FIELD}>
          <span>{tr("Issued on")}</span>
          <input
            type="date"
            name="issued_on"
            defaultValue={document?.issued_on ?? ""}
            className={INPUT}
          />
        </label>
        <label className={FIELD}>
          <span>{tr("Expires on")}</span>
          <input
            type="date"
            name="expires_on"
            defaultValue={document?.expires_on ?? ""}
            className={INPUT}
          />
        </label>
        {showAlertsOnForm ? (
          <div data-alerts-switch="true" className="flex flex-col gap-1">
            <input type="hidden" name="alerts_field" value="1" />
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                name="alerts_enabled"
                value="true"
                defaultChecked={Boolean(document?.alerts_enabled)}
              />
              {tr("Alerts")}
            </label>
            <span className="text-[11px] text-muted-foreground">
              {tr(
                "Turn on alerts so Dates reminds you before expiry. Each day in the list is a reminder.",
              )}
            </span>
            <AlertDaysField
              initial={document?.alert_days ?? DEFAULT_ALERT_DAYS}
              labels={alertDaysLabels(tr)}
            />
          </div>
        ) : null}
        <div className="action-dock action-dock--card">
          <div className="action-dock__start">
            <a href={cancelHref} className={TEXT_ACTION}>
              {tr("Cancel")}
            </a>
          </div>
          <div className="action-dock__actions">
            <button type="submit" className={PRIMARY_CONTROL}>
              {mode === "create" ? tr("Create document") : tr("Save changes")}
            </button>
          </div>
        </div>
      </form>
      <p className="text-xs text-muted-foreground">
        <a href={PAPERS_PATH} className={LINK}>
          {tr("Back to documents")}
        </a>
      </p>
    </section>
  );
}

function RenewalHistory({
  cycles,
  locale,
  tr,
}: {
  cycles: readonly DocumentRenewalCycle[];
  locale: string;
  tr: Translate;
}) {
  return (
    <section
      aria-labelledby="document-renewals-title"
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
    >
      <h2 id="document-renewals-title" className="text-sm font-semibold">
        {tr("Renewal history")}
      </h2>
      {cycles.length === 0 ? (
        <p className="text-xs text-muted-foreground">{tr("No renewals yet.")}</p>
      ) : (
        <ul className="flex flex-col gap-2 text-xs">
          {cycles.map((cycle) => (
            <li key={cycle.id} className="border-b border-border pb-2 last:border-0 last:pb-0">
              <span className="font-semibold">
                {cycle.expires_before ? formatDay(cycle.expires_before, locale) : "—"}
                {" → "}
                {cycle.expires_after ? formatDay(cycle.expires_after, locale) : tr("In progress")}
              </span>
              <span className="ml-2 text-muted-foreground" data-cycle-number={cycle.number_last4 ?? "none"}>
                {tr("Number")}: {maskedDocumentNumber(cycle.number_last4) ?? tr("No number")}
              </span>
              <span className="ml-2 text-muted-foreground">
                {tr("Started")} {formatDay(cycle.started_on, locale)}
              </span>
              {cycle.finished_on ? (
                <span className="ml-2 text-muted-foreground">
                  {tr("Finished")} {formatDay(cycle.finished_on, locale)}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AlertsSummary({
  document,
  link,
  tr,
}: {
  document: DocumentView;
  link: DocumentEventLinkView;
  tr: Translate;
}) {
  const alertDays = document.alert_days ?? DEFAULT_ALERT_DAYS;
  return (
    <section
      data-alerts-summary="true"
      aria-label={tr("Alerts")}
      className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3"
    >
      <span className="text-xs font-semibold">{tr("Alerts")}</span>
      <span
        data-alerts-state={document.alerts_enabled ? "on" : "off"}
        className="text-sm font-semibold"
      >
        {document.alerts_enabled ? tr("Alerts on") : tr("Alerts are off")}
      </span>
      <span className="text-[11px] text-muted-foreground">
        {tr(
          "Turn on alerts so Dates reminds you before expiry. Each day in the list is a reminder.",
        )}
      </span>
      {document.alerts_enabled ? (
        <div data-alert-reminders="true" className="flex flex-col gap-1">
          <span className="text-xs font-semibold">{tr("Reminders")}</span>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {alertDays.map((day) => (
              <li
                key={day}
                data-alert-reminder={day}
                className="rounded-full border border-border bg-background px-2 py-1 text-xs font-semibold"
              >
                {day === 1
                  ? tr("1 day before expiry")
                  : tr("{days} days before expiry", { days: day })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {link.status === "dismissed" ? (
        <span data-dismissed-hint="true" className="text-[11px] text-muted-foreground">
          {tr("Edit the document to generate it again.")}
        </span>
      ) : null}
      {link.status !== "offered" ? (
        <span data-link-status={link.status} className="text-[11px] text-muted-foreground">
          {linkStatusLabel(link.status, tr)}
        </span>
      ) : null}
    </section>
  );
}

function DocumentDetail({
  context,
  tr,
  document,
  link,
  cycles,
  today,
  actions,
  error,
  ok,
}: {
  context: ModulePageContext;
  tr: Translate;
  document: DocumentView;
  link: DocumentEventLinkView | null;
  cycles: readonly DocumentRenewalCycle[];
  today: string;
  actions: DocumentPanelActions;
  error: string | null;
  ok: string | null;
}) {
  const expiry = expiryOf(document.expires_on, today);
  const archived = document.archived_at !== null;
  const showAlerts = canOfferAlertsSwitch(document, link !== null);
  const dueSoon = isDueSoon(expiry);
  const numberLabels = {
    field: tr("Number or reference"),
    hint: tr("ID, policy, card… Can be left empty."),
    reveal: tr("Reveal number"),
    hide: tr("Hide number"),
    failed: tr("The number could not be revealed. Try again."),
    empty: tr("No number"),
  };

  return (
    <section aria-labelledby="document-detail-title" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 id="document-detail-title" className="text-base font-bold">
            <CategoryChip
              label={document.category_label}
              color={document.category_color}
              icon={document.category_icon}
            />
          </h1>
          <p className="text-sm font-semibold">
            {documentDisplayTitle(document, document.category_label)}
          </p>
          <p className="text-xs text-muted-foreground">
            <CategoryChip
              kind="group"
              label={document.group_label}
              color={document.group_color}
              icon={document.group_icon}
            />
          </p>
          <FilesNotice tr={tr} />
        </div>
        <a href={PAPERS_PATH} className={LINK}>
          {tr("Back to documents")}
        </a>
      </header>

      <ErrorBanner code={error} tr={tr} />
      <OkBanner ok={ok} tr={tr} />

      <section
        data-document-detail="true"
        className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
      >
        <p className="text-base font-semibold">
          {documentDisplayTitle(document, document.category_label)}
        </p>
        {document.subject ? (
          <p className="text-sm">
            {tr("Who or what does it belong to?")}:{" "}
            <span className="font-semibold">{document.subject}</span>
          </p>
        ) : null}
        {document.issuer ? (
          <p className="text-sm text-muted-foreground">
            {tr("Who issued it?")}: <span className="font-semibold">{document.issuer}</span>
          </p>
        ) : null}
        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{tr("Category")}</dt>
            <dd className="font-semibold">{document.category_label}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{tr("Group")}</dt>
            <dd className="font-semibold">{document.group_label}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{tr("State")}</dt>
            <dd className="font-semibold">{stateLabel(document.state, tr)}</dd>
          </div>
          {document.issued_on ? (
            <div>
              <dt className="text-muted-foreground">{tr("Issued on")}</dt>
              <dd className="font-semibold">{formatDay(document.issued_on, context.locale)}</dd>
            </div>
          ) : null}
          {document.expires_on ? (
            <div>
              <dt className="text-muted-foreground">{tr("Expires on")}</dt>
              <dd className="font-semibold">{formatDay(document.expires_on, context.locale)}</dd>
            </div>
          ) : null}
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          <ExpiryBadge expiry={expiry} locale={context.locale} />
        </div>
        {dueSoon ? (
          <p data-due-soon="true" className="text-sm text-muted-foreground">
            {expiryText("Expiring soon", context.locale)} · {expiryLabel(expiry, context.locale)}
          </p>
        ) : null}
        <DocumentNumberReveal
          documentId={document.id}
          masked={maskedDocumentNumber(document.number_last4)}
          labels={numberLabels}
          reveal={actions.revealNumber}
        />
        <p
          data-document-retention-notice="true"
          className="text-xs text-muted-foreground"
        >
          {tr(
            "Archived documents lose their full number after {days} days. Only the last four characters are kept.",
            { days: DOCUMENT_NUMBER_RETENTION_DAYS },
          )}
        </p>
        {archived ? (
          <p className="text-xs font-semibold text-muted-foreground">{tr("Archived")}</p>
        ) : null}
        {showAlerts && link ? (
          <AlertsSummary document={document} link={link} tr={tr} />
        ) : null}
      </section>

      {!archived && document.state === "in_progress" ? (
        <>
          <form
            id={`document-renew-${document.id}`}
            action={actions.renew}
            className="flex flex-wrap items-end gap-2 rounded-card border border-border bg-surface p-4"
          >
            <input type="hidden" name="document" value={document.id} />
            <input type="hidden" name="action" value="finish" />
            <label className={FIELD}>
              {tr("New expiry date")}
              <input type="date" name="expires_on" required className={INPUT} />
            </label>
            <fieldset className="flex min-w-56 flex-col gap-1 text-xs">
              <legend className="text-xs font-semibold">{tr("Does the number change?")}</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="number_mode" value="keep" defaultChecked />
                <span>
                  {tr("Keep the same number")}
                  {document.number_last4 ? ` (${maskedDocumentNumber(document.number_last4)})` : ""}
                </span>
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="number_mode" value="change" />
                <span>{tr("Change the number")}</span>
              </label>
              <label className={FIELD}>
                {tr("New number")}
                <input
                  type="text"
                  name="number"
                  maxLength={DOCUMENT_NUMBER_MAX_LENGTH}
                  autoComplete="off"
                  spellCheck={false}
                  className={INPUT}
                />
                <span className="text-[11px] font-normal text-muted-foreground">
                  {tr("The current number will be saved in the history.")}
                </span>
              </label>
            </fieldset>
          </form>
          <form action={actions.renew}>
            <input type="hidden" name="document" value={document.id} />
            <input type="hidden" name="action" value="cancel" />
            <button type="submit" className={TEXT_ACTION}>
              {tr("Cancel renewal")}
            </button>
          </form>
        </>
      ) : null}

      <div className="action-dock">
        <div className="action-dock__start">
          <ConfirmForm
            action={actions.remove}
            fields={{ document: document.id }}
            label={tr("Delete")}
            title={tr("Delete document?")}
            body={tr("The document will be deleted. This cannot be undone.")}
            confirmLabel={tr("Delete")}
            cancelLabel={tr("Cancel")}
          />
        </div>
        <div className="action-dock__actions">
          {archived ? null : (
            <form action={actions.archive}>
              <input type="hidden" name="document" value={document.id} />
              <input type="hidden" name="archived" value="true" />
              <button type="submit" className={CONTROL}>
                {tr("Archive")}
              </button>
            </form>
          )}
          {!archived && document.state !== "in_progress" && document.expires_on ? (
            <a href={`${PAPERS_PATH}?edit=${encodeURIComponent(document.id)}`} className={CONTROL}>
              {tr("Edit")}
            </a>
          ) : null}
          {!archived && document.state === "in_progress" ? (
            <a href={`${PAPERS_PATH}?edit=${encodeURIComponent(document.id)}`} className={CONTROL}>
              {tr("Edit")}
            </a>
          ) : null}
          {archived ? (
            <a href={`${PAPERS_PATH}?edit=${encodeURIComponent(document.id)}`} className={CONTROL}>
              {tr("Edit")}
            </a>
          ) : null}
          {!archived && (document.state === "pending" || document.state === "renewed") && document.expires_on ? (
            <form action={actions.renew}>
              <input type="hidden" name="document" value={document.id} />
              <input type="hidden" name="action" value="start" />
              <button type="submit" className={PRIMARY_CONTROL}>
                {tr("Start renewal")}
              </button>
            </form>
          ) : null}
          {!archived && document.state === "in_progress" ? (
            <button type="submit" form={`document-renew-${document.id}`} className={PRIMARY_CONTROL}>
              {tr("Finish renewal")}
            </button>
          ) : null}
          {archived ? (
            <form action={actions.archive}>
              <input type="hidden" name="document" value={document.id} />
              <input type="hidden" name="archived" value="false" />
              <button type="submit" className={PRIMARY_CONTROL}>
                {tr("Unarchive")}
              </button>
            </form>
          ) : null}
          {!archived && document.state !== "in_progress" && !document.expires_on ? (
            <a href={`${PAPERS_PATH}?edit=${encodeURIComponent(document.id)}`} className={PRIMARY_CONTROL}>
              {tr("Edit")}
            </a>
          ) : null}
        </div>
      </div>

      <RenewalHistory cycles={cycles} locale={context.locale} tr={tr} />
    </section>
  );
}

function ListRow({
  item,
  today,
  locale,
  tr,
  eventLinkAvailable,
}: {
  item: ReturnType<typeof listDocuments<DocumentSummary>>[number];
  today: string;
  locale: string;
  tr: Translate;
  eventLinkAvailable: boolean;
}) {
  const document = item.document;
  const expiry = projectExpiry(document.expires_on, today);
  return (
    <li
      data-document-row={document.id}
      className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 last:border-0 last:pb-0"
    >
      <a
        href={`${PAPERS_PATH}?document=${encodeURIComponent(document.id)}`}
        className={`${LINK} flex min-h-11 min-w-0 flex-1 flex-col gap-0.5`}
      >
        <span className="text-xs font-normal text-muted-foreground">
          <CategoryChip
            label={item.category.label}
            color={item.category.color}
            icon={item.category.icon}
          />
        </span>
        <span className="text-xs font-normal text-muted-foreground">
          <CategoryChip
            kind="group"
            label={item.group.label}
            color={item.group.color}
            icon={item.group.icon}
          />
        </span>
        <span className="text-sm font-semibold">
          {documentDisplayTitle(document, item.category.label)}
        </span>
        {document.subject || document.issuer ? (
          <span className="text-xs font-normal text-foreground">
            {[document.subject, document.issuer].filter(Boolean).join(" · ")}
          </span>
        ) : null}
        <span className="text-[11px] font-normal text-muted-foreground">
          {stateLabel(document.state, tr)}
          {document.number_last4 ? ` · ${maskedDocumentNumber(document.number_last4)}` : ""}
          {document.archived_at ? ` · ${tr("Archived")}` : ""}
        </span>
        {eventLinkAvailable && document.alerts_enabled ? (
          <span data-event-chip="true" className="text-[11px] font-semibold text-accent">
            {tr("Alerts on")}
          </span>
        ) : null}
      </a>
      <ExpiryBadge expiry={expiry} locale={locale} />
    </li>
  );
}

interface PanelListFilterValues {
  q?: string;
  category_key?: string;
  group_key?: string;
  state?: string;
  expiry_status?: string;
  sort?: string;
  include_archived?: boolean;
}

function listFiltersHref(
  values: PanelListFilterValues,
  next: { group_key?: string; category_key?: string },
): string {
  const params = new URLSearchParams();
  if (values.q) params.set("q", values.q);
  if (next.group_key) params.set("group_key", next.group_key);
  if (next.category_key) params.set("category_key", next.category_key);
  if (values.state) params.set("state", values.state);
  if (values.expiry_status) params.set("expiry_status", values.expiry_status);
  if (values.sort && values.sort !== "expiry") params.set("sort", values.sort);
  if (values.include_archived) params.set("include_archived", "1");
  const query = params.toString();
  return query ? `${PAPERS_PATH}?${query}` : PAPERS_PATH;
}

function ListFilters({
  tr,
  catalogue,
  values,
  view,
  showCatalogue = true,
}: {
  tr: Translate;
  catalogue: CatalogueOptions;
  values: PanelListFilterValues;
  view: PaperViewMode;
  showCatalogue?: boolean;
}) {
  const expiryOptions: { value: ExpiryStatus; label: string }[] = [
    { value: "none", label: tr("No expiry date") },
    { value: "expired", label: tr("Expired") },
    { value: "due_7", label: tr("≤ {days} days", { days: 7 }) },
    { value: "due_30", label: tr("≤ {days} days", { days: 30 }) },
    { value: "due_60", label: tr("≤ {days} days", { days: 60 }) },
    { value: "ok", label: tr("Up to date") },
  ];
  return (
    <form
      method="get"
      action={PAPERS_PATH}
      data-document-filters="true"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <input type="hidden" name="view" value={view} />
      <input type="hidden" name="category_key" value={values.category_key ?? ""} />
      <input type="hidden" name="group_key" value={values.group_key ?? ""} />
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className={FIELD}>
          {tr("Search documents")}
          <input
            type="search"
            name="q"
            defaultValue={values.q ?? ""}
            maxLength={100}
            className={INPUT}
          />
        </label>
        <label className={FIELD}>
          {tr("State")}
          <select name="state" defaultValue={values.state ?? ""} className={INPUT}>
            <option value="">{tr("All states")}</option>
            <option value="pending">{tr("Pending")}</option>
            <option value="in_progress">{tr("In progress")}</option>
            <option value="renewed">{tr("Renewed")}</option>
          </select>
        </label>
        <label className={FIELD}>
          {tr("Expiry")}
          <select name="expiry_status" defaultValue={values.expiry_status ?? ""} className={INPUT}>
            <option value="">{tr("All expiry states")}</option>
            {expiryOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className={FIELD}>
          {tr("Sort by")}
          <select name="sort" defaultValue={values.sort ?? "expiry"} className={INPUT}>
            <option value="expiry">{tr("Expiry date")}</option>
            <option value="category">{tr("Category order")}</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            name="include_archived"
            value="1"
            defaultChecked={values.include_archived === true}
          />
          {tr("Include archived")}
        </label>
        <button type="submit" className={CONTROL}>
          {tr("Filter")}
        </button>
      </div>
      {showCatalogue ? (
        <CatalogueFilterChips
          groups={choiceGroups(catalogue)}
          categories={choiceCategories(catalogue)}
          groupKey={values.group_key}
          categoryKey={values.category_key}
          labels={{
            group: tr("Group"),
            category: tr("Category"),
            allGroups: tr("All groups"),
            allCategories: tr("All categories"),
          }}
          hrefFor={(next) => listFiltersHref(values, next)}
        />
      ) : null}
    </form>
  );
}

const PAGE_SIZE = 50;

function hasSearchValues(params: ModulePageContext["searchParams"]): boolean {
  return Object.values(params).some((value) => {
    if (Array.isArray(value)) {
      return value.some((entry) => typeof entry === "string" && entry.trim() !== "");
    }
    return typeof value === "string" && value.trim() !== "";
  });
}

async function renderList(
  context: ModulePageContext,
  deps: {
    db: ModulePageContext["db"];
    caller: ModulePageContext["caller"];
    locale: string;
  },
  today: string,
  tr: Translate,
): Promise<ReactElement> {
  const params = context.searchParams;
  const localized = localizedCatalogue(context.locale);
  const catalogue = catalogueOptions(context);
  const knownCategories = new Set(catalogue.categories.map((category) => category.key));
  const knownGroups = new Set(catalogue.groups.map((group) => group.key));
  const view: PaperViewMode = singleParam(params.view) === "folders" ? "folders" : "all";
  const explicit = hasSearchValues(params);
  let filterError: string | null = singleParam(params.error);
  const q = searchText(params.q, 100);
  const categoryKey = textParam(params.category_key, 64) ?? undefined;
  const groupKey = textParam(params.group_key, 64) ?? undefined;
  const stateRaw = textParam(params.state, 32);
  const expiryRaw = textParam(params.expiry_status, 32);
  const sort = singleParam(params.sort) === "category" ? "category" : "expiry";
  const includeArchived = singleParam(params.include_archived) === "1" ||
    singleParam(params.include_archived) === "true";
  const page = pageParam(params.page);
  const ok = singleParam(params.ok);

  let folderGroupKey: string | undefined;
  let folderCategoryKey: string | undefined;
  if (view === "folders") {
    const resolved = resolvePaperFolderPath(localized, groupKey, categoryKey);
    if (!resolved.ok) {
      filterError = "category_not_found";
    } else {
      folderGroupKey = resolved.groupKey;
      folderCategoryKey = resolved.categoryKey;
    }
  } else {
    if (categoryKey && !knownCategories.has(categoryKey)) filterError = "category_not_found";
    if (groupKey && !knownGroups.has(groupKey)) filterError = "category_not_found";
  }
  const state =
    stateRaw === "pending" || stateRaw === "in_progress" || stateRaw === "renewed"
      ? stateRaw
      : undefined;
  const expiryStatus =
    expiryRaw === "none" ||
    expiryRaw === "expired" ||
    expiryRaw === "due_7" ||
    expiryRaw === "due_30" ||
    expiryRaw === "due_60" ||
    expiryRaw === "ok"
      ? expiryRaw
      : undefined;

  const userId = context.caller.userId;
  const [summaries, available] = await Promise.all([
    listDocumentSummaries(deps, userId),
    safeAvailability(deps, userId),
  ]);

  const nonFolderOptions = {
    today,
    locale: context.locale,
    sort,
    include_archived: includeArchived,
    ...(q ? { q } : {}),
    ...(state ? { state } : {}),
    ...(expiryStatus ? { expiry_status: expiryStatus } : {}),
  } satisfies DocumentListOptions;

  let projected: ReturnType<typeof listDocuments<DocumentSummary>> = [];
  let folders: ReturnType<typeof buildPaperFolders> = [];
  let folderGroup: (typeof folders)[number] | undefined;
  let folderCategory: (typeof folders)[number]["categories"][number] | undefined;

  if (!filterError) {
    if (view === "folders") {
      const base = listDocuments(summaries, nonFolderOptions);
      folders = buildPaperFolders(
        localized,
        base.map((item) => item.document.category_key),
      );
      folderGroup = folderGroupKey
        ? folders.find((group) => group.key === folderGroupKey)
        : undefined;
      folderCategory = folderCategoryKey
        ? folderGroup?.categories.find((category) => category.key === folderCategoryKey)
        : undefined;
      if (folderCategoryKey) {
        projected = base.filter((item) => item.document.category_key === folderCategoryKey);
      }
    } else {
      const options: DocumentListOptions = {
        ...nonFolderOptions,
        ...(categoryKey ? { category_key: categoryKey } : {}),
        ...(groupKey ? { group_key: groupKey } : {}),
      };
      try {
        projected = listDocuments(summaries, options);
      } catch (error) {
        if (error instanceof DocumentsDomainError) filterError = error.code;
        else throw error;
      }
    }
  }
  const pages = Math.max(1, Math.ceil(projected.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const pageItems = projected.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const pageHref = (target: number): string => {
    const next = new URLSearchParams();
    if (view === "folders") {
      next.set("view", "folders");
    }
    if (q) next.set("q", q);
    if (view === "folders") {
      if (folderGroupKey) next.set("group_key", folderGroupKey);
      if (folderCategoryKey) next.set("category_key", folderCategoryKey);
    } else {
      if (categoryKey) next.set("category_key", categoryKey);
      if (groupKey) next.set("group_key", groupKey);
    }
    if (state) next.set("state", state);
    if (expiryStatus) next.set("expiry_status", expiryStatus);
    if (sort !== "expiry") next.set("sort", sort);
    if (includeArchived) next.set("include_archived", "1");
    if (target > 1) next.set("page", String(target));
    const query = next.toString();
    return query ? `${PAPERS_PATH}?${query}` : PAPERS_PATH;
  };

  const preservedFilters = (): URLSearchParams => {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (state) next.set("state", state);
    if (expiryStatus) next.set("expiry_status", expiryStatus);
    if (sort !== "expiry") next.set("sort", sort);
    if (includeArchived) next.set("include_archived", "1");
    return next;
  };
  const viewHref = (target: PaperViewMode): string => {
    const next = preservedFilters();
    next.set("view", target);
    return `${PAPERS_PATH}?${next.toString()}`;
  };
  const folderHref = (folder: { group_key?: string; category_key?: string }): string => {
    const next = preservedFilters();
    next.set("view", "folders");
    if (folder.group_key) next.set("group_key", folder.group_key);
    if (folder.category_key) next.set("category_key", folder.category_key);
    return `${PAPERS_PATH}?${next.toString()}`;
  };
  const countTemplate = tr("Documents: {count}", { count: "{count}" });
  const breadcrumbs = [
    {
      label: tr("By category"),
      ...(folderGroupKey ? { href: folderHref({}) } : {}),
    },
    ...(folderGroup
      ? [
          {
            label: folderGroup.label,
            ...(folderCategoryKey ? { href: folderHref({ group_key: folderGroup.key }) } : {}),
          },
        ]
      : []),
    ...(folderCategory ? [{ label: folderCategory.label }] : []),
  ];
  const pagination =
    pages > 1 ? (
      <nav
        aria-label={tr("Pagination")}
        className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs"
      >
        {current > 1 ? (
          <a href={pageHref(current - 1)} rel="prev" className={LINK}>
            {tr("Previous")}
          </a>
        ) : (
          <span className="text-muted-foreground">{tr("Previous")}</span>
        )}
        <span className="text-muted-foreground">
          {tr("Page {page} of {pages}", { page: current, pages })}
        </span>
        {current < pages ? (
          <a href={pageHref(current + 1)} rel="next" className={LINK}>
            {tr("Next")}
          </a>
        ) : (
          <span className="text-muted-foreground">{tr("Next")}</span>
        )}
      </nav>
    ) : null;

  return (
    <section aria-labelledby="documents-list-title" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 id="documents-list-title" className="text-base font-bold">
            {tr("Papers")}
          </h1>
          <FilesNotice tr={tr} />
        </div>
        <a href={`${PAPERS_PATH}?new=1`} className={CONTROL}>
          {tr("New document")}
        </a>
      </header>

      <PaperViewTabs
        view={view}
        allHref={viewHref("all")}
        foldersHref={viewHref("folders")}
        labels={{
          all: tr("All"),
          byCategory: tr("By category"),
          view: tr("View"),
        }}
      />
      <PaperViewMemory
        view={view}
        groupKey={folderGroupKey}
        categoryKey={folderCategoryKey}
        explicit={explicit}
        groups={localized.groups.map((group) => group.key)}
        categories={localized.categories.map((category) => ({
          key: category.key,
          groupKey: category.group_key,
        }))}
      />

      <ErrorBanner code={filterError} tr={tr} />
      <OkBanner ok={ok} tr={tr} />

      <ListFilters
        tr={tr}
        catalogue={catalogue}
        view={view}
        showCatalogue={view === "all"}
        values={{
          q: q ?? undefined,
          category_key: view === "folders" ? folderCategoryKey : categoryKey,
          group_key: view === "folders" ? folderGroupKey : groupKey,
          state,
          expiry_status: expiryStatus,
          sort,
          include_archived: includeArchived,
        }}
      />

      {view === "folders" ? (
        filterError ? null : (
          <section
            data-paper-folders="true"
            data-folder-level={folderCategory ? "category" : folderGroup ? "group" : "root"}
            className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
          >
            <PaperFolderBreadcrumbs label={tr("Breadcrumb")} items={breadcrumbs} />
            {folderCategory ? (
              <>
                <h2 className="text-sm font-semibold">{folderCategory.label}</h2>
                {pageItems.length === 0 ? (
                  <PaperFolderEmpty message={tr("No documents in this category.")} />
                ) : (
                  <ul className="flex flex-col gap-2">
                    {pageItems.map((item) => (
                      <ListRow
                        key={item.document.id}
                        item={item}
                        today={today}
                        locale={context.locale}
                        tr={tr}
                        eventLinkAvailable={available}
                      />
                    ))}
                  </ul>
                )}
                {pagination}
              </>
            ) : folderGroup ? (
              <PaperFolderList
                kind="categories"
                heading={folderGroup.label}
                items={folderGroup.categories}
                hrefFor={(key) => folderHref({ group_key: folderGroup.key, category_key: key })}
                countTemplate={countTemplate}
              />
            ) : (
              <PaperFolderList
                kind="groups"
                heading={tr("By category")}
                items={folders}
                hrefFor={(key) => folderHref({ group_key: key })}
                countTemplate={countTemplate}
              />
            )}
          </section>
        )
      ) : (
        <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">{tr("Papers")}</h2>
          {pageItems.length === 0 ? (
            <p className="text-xs text-muted-foreground">{tr("No documents match these filters.")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {pageItems.map((item) => (
                <ListRow
                  key={item.document.id}
                  item={item}
                  today={today}
                  locale={context.locale}
                  tr={tr}
                  eventLinkAvailable={available}
                />
              ))}
            </ul>
          )}
          {pagination}
        </section>
      )}
    </section>
  );
}

/**
 * Documents workspace in the panel: list with category/group filters and
 * category order, detail with renew/archive/delete and a read-only alerts
 * summary, create with mandatory category, and edit with the alerts switch and
 * reminder days. Only metadata is managed: no screen uploads, stores or
 * displays files.
 */
export default async function DocumentsPanelPage({
  context,
  actions = {},
}: DocumentsPanelPageProps) {
  const tr: Translate = (text, params) => t(text, context.messages, params);
  const deps = { db: context.db, caller: context.caller, locale: context.locale };
  const today = await instanceToday(deps, context.db);
  const params = context.searchParams;
  const newMode = singleParam(params.new) === "1" || singleParam(params.new) === "true";
  const editId = uuidParam(params.edit);
  const documentId = uuidParam(params.document);
  const error = singleParam(params.error);
  const ok = singleParam(params.ok);

  if (newMode) {
    const available = await safeAvailability(deps, context.caller.userId);
    return (
      <DocumentForm
        mode="create"
        context={context}
        tr={tr}
        catalogue={catalogueOptions(context)}
        eventLinkAvailable={available}
        actions={actions}
        error={error}
        ok={ok}
      />
    );
  }

  if (editId) {
    let detail;
    try {
      detail = await getDocumentDetail(deps, context.caller.userId, editId);
    } catch (caught) {
      if (caught instanceof DocumentsDomainError && caught.code === "not_found") {
        return (
          <section className="flex flex-col gap-3">
            <ErrorBanner code="not_found" tr={tr} />
            <a href={PAPERS_PATH} className={LINK}>
              {tr("Back to documents")}
            </a>
          </section>
        );
      }
      throw caught;
    }
    const view = presentDocument(detail.document, { locale: context.locale, today });
    const available = await safeAvailability(deps, context.caller.userId);
    return (
      <DocumentForm
        mode="edit"
        context={context}
        tr={tr}
        catalogue={catalogueOptions(context)}
        document={view}
        eventLinkAvailable={available}
        actions={actions}
        error={error}
        ok={ok}
      />
    );
  }

  if (documentId) {
    let detail;
    try {
      detail = await getDocumentDetail(deps, context.caller.userId, documentId);
    } catch (caught) {
      if (caught instanceof DocumentsDomainError && caught.code === "not_found") {
        return (
          <section className="flex flex-col gap-3">
            <ErrorBanner code="not_found" tr={tr} />
            <a href={PAPERS_PATH} className={LINK}>
              {tr("Back to documents")}
            </a>
          </section>
        );
      }
      throw caught;
    }
    const view = presentDocument(detail.document, { locale: context.locale, today });
    const cycles = await safeHistory(deps, context.caller.userId, documentId);
    return (
      <DocumentDetail
        context={context}
        tr={tr}
        document={view}
        link={detail.event_link}
        cycles={cycles}
        today={today}
        actions={actions}
        error={error}
        ok={ok}
      />
    );
  }

  return renderList(context, deps, today, tr);
}
