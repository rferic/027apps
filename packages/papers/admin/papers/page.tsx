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
import { listHolders, type DocumentHolderListItem } from "../../src/holders";
import { listDocuments, type DocumentListOptions } from "../../src/list";
import { buildPaperFolders, resolvePaperFolderPath } from "../../src/folders";
import type { PaperViewMode } from "../../src/preferences";
import { DOCUMENT_NUMBER_MAX_LENGTH, DOCUMENT_NUMBER_RETENTION_DAYS, maskedDocumentNumber } from "../../src/numbers";
import {
  getDefaultDocumentVisibility,
  getDocumentDetail,
  instanceToday,
  isDocumentEventLinkAvailable,
  listDocumentSummaries,
  listRenewalHistory,
  type DocumentEventLinkView,
  type DocumentRenewalCycle,
  type DocumentSummary,
} from "../../src/service";
import { presentDocument, type DocumentView } from "../../src/views";
import { DocumentNumberReveal } from "../components/document-number-reveal";
import {
  CatalogueFilterChips,
  CategoryChip,
  CategoryChoices,
} from "../components/category-style";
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
  HOLDERS_PATH,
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
  visibilityLabel,
  pageParam,
  type Translate,
} from "../components/helpers";

export interface DocumentPanelActions {
  create?: (formData: FormData) => void | Promise<void>;
  update?: (formData: FormData) => void | Promise<void>;
  remove?: (formData: FormData) => void | Promise<void>;
  renew?: (formData: FormData) => void | Promise<void>;
  archive?: (formData: FormData) => void | Promise<void>;
  setAlerts?: (formData: FormData) => void | Promise<void>;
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

function searchText(value: string | string[] | undefined, max = 100): string | undefined {
  const parsed = textParam(value, max);
  return parsed ?? undefined;
}

async function safeHolders(
  deps: { db: ModulePageContext["db"]; caller: ModulePageContext["caller"] },
  userId: string,
): Promise<DocumentHolderListItem[]> {
  try {
    return await listHolders(deps, userId);
  } catch {
    return [];
  }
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

async function safeDefaultVisibility(db: ModulePageContext["db"]): Promise<"household" | "private"> {
  try {
    return await getDefaultDocumentVisibility(db);
  } catch {
    return "household";
  }
}

async function safeHistory(
  deps: { db: ModulePageContext["db"] },
  documentId: string,
): Promise<DocumentRenewalCycle[]> {
  try {
    return await listRenewalHistory(deps, documentId);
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
  holders,
  document,
  defaultVisibility,
  eventLinkAvailable,
  actions,
  error,
  ok,
}: {
  mode: "create" | "edit";
  context: ModulePageContext;
  tr: Translate;
  catalogue: CatalogueOptions;
  holders: DocumentHolderListItem[];
  document?: DocumentView;
  defaultVisibility: "household" | "private";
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
        {mode === "create" ? (
          <label className={FIELD}>
            <span>{tr("Holder")}</span>
            <select name="holder_id" required defaultValue="" className={INPUT}>
              <option value="">{tr("Choose a holder")}</option>
              {holders
                .filter((holder) => holder.archived_at === null)
                .map((holder) => (
                  <option key={holder.id} value={holder.id}>
                    {holder.display_name}
                  </option>
                ))}
            </select>
            {holders.filter((holder) => holder.archived_at === null).length === 0 ? (
              <span className="text-[11px] font-normal text-muted-foreground">
                {tr("Add a holder first.")}{" "}
                <a href={HOLDERS_PATH} className={LINK}>
                  {tr("Holders")}
                </a>
              </span>
            ) : null}
          </label>
        ) : (
          <p className="text-xs text-muted-foreground">
            {tr("Holder")}: <span className="font-semibold">{document?.holder_name ?? ""}</span>
          </p>
        )}
        <CategoryChoices
          name="category_key"
          legend={tr("Category")}
          groups={choiceGroups(catalogue)}
          categories={choiceCategories(catalogue)}
          defaultValue={document?.category_key ?? ""}
        />
        <label className={FIELD}>
          <span>{tr("Subject")}</span>
          <input
            type="text"
            name="subject"
            maxLength={60}
            defaultValue={document?.subject ?? ""}
            className={INPUT}
          />
        </label>
        <label className={FIELD}>
          <span>{tr("Issuer")}</span>
          <input
            type="text"
            name="issuer"
            maxLength={80}
            defaultValue={document?.issuer ?? ""}
            className={INPUT}
          />
        </label>
        <label className={FIELD}>
          <span>{tr("Document number")}</span>
          <input
            type="text"
            name="number"
            maxLength={DOCUMENT_NUMBER_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            className={INPUT}
          />
          <span className="text-[11px] font-normal text-muted-foreground">
            {tr("Stored apart from the rest of the document and shown only when you ask.")}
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
        <label className={FIELD}>
          <span>{tr("Visibility")}</span>
          <select
            name="visibility"
            defaultValue={document?.visibility ?? defaultVisibility}
            className={INPUT}
          >
            <option value="household">{tr("Household")}</option>
            <option value="private">{tr("Private")}</option>
          </select>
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
              {tr("Create an event for this expiry")}
            </span>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={CONTROL}>
            {mode === "create" ? tr("Create document") : tr("Save changes")}
          </button>
          <a href={cancelHref} className={CONTROL}>
            {tr("Cancel")}
          </a>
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

function AlertsSwitch({
  document,
  link,
  tr,
  actions,
}: {
  document: DocumentView;
  link: DocumentEventLinkView;
  tr: Translate;
  actions: DocumentPanelActions;
}) {
  return (
    <form
      action={actions.setAlerts}
      data-alerts-switch="true"
      className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3"
    >
      <input type="hidden" name="document" value={document.id} />
      <input type="hidden" name="alerts_field" value="1" />
      <label className="flex items-center gap-2 text-xs font-semibold">
        <input
          type="checkbox"
          name="alerts_enabled"
          value="true"
          defaultChecked={document.alerts_enabled}
        />
        {tr("Alerts")}
      </label>
      <span className="text-[11px] text-muted-foreground">
        {tr("Create an event for this expiry")}
      </span>
      <span data-link-status={link.status} className="text-[11px] text-muted-foreground">
        {linkStatusLabel(link.status, tr)}
      </span>
      <div>
        <button type="submit" className={CONTROL}>
          {tr("Save")}
        </button>
      </div>
    </form>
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
    field: tr("Document number"),
    hint: tr("Stored apart from the rest of the document and shown only when you ask."),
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
        <div className="flex flex-wrap gap-2">
          <a href={`${PAPERS_PATH}?edit=${encodeURIComponent(document.id)}`} className={CONTROL}>
            {tr("Edit")}
          </a>
          <a href={PAPERS_PATH} className={CONTROL}>
            {tr("Back to documents")}
          </a>
        </div>
      </header>

      <ErrorBanner code={error} tr={tr} />
      <OkBanner ok={ok} tr={tr} />

      <section
        data-document-detail="true"
        className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
      >
        {document.subject ? <p className="text-sm">{document.subject}</p> : null}
        {document.holder_name ? (
          <p className="text-sm text-muted-foreground">
            {tr("Holder")}: <span className="font-semibold">{document.holder_name}</span>
          </p>
        ) : null}
        {document.issuer ? (
          <p className="text-sm text-muted-foreground">
            {tr("Issuer")}: <span className="font-semibold">{document.issuer}</span>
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
          <div>
            <dt className="text-muted-foreground">{tr("Visibility")}</dt>
            <dd className="font-semibold">{visibilityLabel(document.visibility, tr)}</dd>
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
          <AlertsSwitch document={document} link={link} tr={tr} actions={actions} />
        ) : null}
      </section>

      <section className="flex flex-wrap gap-2 rounded-card border border-border bg-surface p-4">
        {!archived && (document.state === "pending" || document.state === "renewed") && document.expires_on ? (
          <form action={actions.renew}>
            <input type="hidden" name="document" value={document.id} />
            <input type="hidden" name="action" value="start" />
            <button type="submit" className={CONTROL}>
              {tr("Start renewal")}
            </button>
          </form>
        ) : null}
        {!archived && document.state === "in_progress" ? (
          <>
            <form action={actions.renew} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="document" value={document.id} />
              <input type="hidden" name="action" value="finish" />
              <label className={FIELD}>
                {tr("New expiry date")}
                <input type="date" name="expires_on" required className={INPUT} />
              </label>
              <button type="submit" className={CONTROL}>
                {tr("Finish renewal")}
              </button>
            </form>
            <form action={actions.renew}>
              <input type="hidden" name="document" value={document.id} />
              <input type="hidden" name="action" value="cancel" />
              <button type="submit" className={CONTROL}>
                {tr("Cancel renewal")}
              </button>
            </form>
          </>
        ) : null}
        <form action={actions.archive}>
          <input type="hidden" name="document" value={document.id} />
          <input type="hidden" name="archived" value={archived ? "false" : "true"} />
          <button type="submit" className={CONTROL}>
            {archived ? tr("Unarchive") : tr("Archive")}
          </button>
        </form>
        <form action={actions.remove}>
          <input type="hidden" name="document" value={document.id} />
          <button type="submit" className={CONTROL}>
            {tr("Delete")}
          </button>
        </form>
      </section>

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
      <span className="flex min-w-0 flex-col gap-0.5">
        <a
          href={`${PAPERS_PATH}?document=${encodeURIComponent(document.id)}`}
          className={LINK}
        >
          <CategoryChip
            label={item.category.label}
            color={item.category.color}
            icon={item.category.icon}
          />
        </a>
        <span className="text-xs text-muted-foreground">
          <CategoryChip
            kind="group"
            label={item.group.label}
            color={item.group.color}
            icon={item.group.icon}
          />
        </span>
        {document.subject ? <span className="text-xs">{document.subject}</span> : null}
        {document.holder_name ? (
          <span className="text-xs text-muted-foreground">{document.holder_name}</span>
        ) : null}
        <span className="text-[11px] text-muted-foreground">
          {stateLabel(document.state, tr)}
          {document.number_last4 ? ` · ${maskedDocumentNumber(document.number_last4)}` : ""}
          {document.archived_at ? ` · ${tr("Archived")}` : ""}
        </span>
        {eventLinkAvailable && document.alerts_enabled ? (
          <span data-event-chip="true" className="text-[11px] font-semibold text-accent">
            {tr("Alerts on")}
          </span>
        ) : null}
      </span>
      <ExpiryBadge expiry={expiry} locale={locale} />
    </li>
  );
}

interface PanelListFilterValues {
  q?: string;
  category_key?: string;
  group_key?: string;
  holder_id?: string;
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
  if (values.holder_id) params.set("holder_id", values.holder_id);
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
  holders,
  values,
  view,
  showCatalogue = true,
}: {
  tr: Translate;
  catalogue: CatalogueOptions;
  holders: DocumentHolderListItem[];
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
          {tr("Holder")}
          <select name="holder_id" defaultValue={values.holder_id ?? ""} className={INPUT}>
            <option value="">{tr("All holders")}</option>
            {holders.map((holder) => (
              <option key={holder.id} value={holder.id}>
                {holder.display_name}
              </option>
            ))}
          </select>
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
  const holderId = uuidParam(params.holder_id) ?? undefined;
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
  const [summaries, holders, available] = await Promise.all([
    listDocumentSummaries(deps, userId),
    safeHolders(deps, userId),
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

  const visible = holderId
    ? summaries.filter((summary) => summary.holder_id === holderId)
    : summaries;
  let projected: ReturnType<typeof listDocuments<DocumentSummary>> = [];
  let folders: ReturnType<typeof buildPaperFolders> = [];
  let folderGroup: (typeof folders)[number] | undefined;
  let folderCategory: (typeof folders)[number]["categories"][number] | undefined;

  if (!filterError) {
    if (view === "folders") {
      const base = listDocuments(visible, nonFolderOptions);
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
        projected = listDocuments(visible, options);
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
    if (holderId) next.set("holder_id", holderId);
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
    if (holderId) next.set("holder_id", holderId);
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
        holders={holders}
        view={view}
        showCatalogue={view === "all"}
        values={{
          q: q ?? undefined,
          category_key: view === "folders" ? folderCategoryKey : categoryKey,
          group_key: view === "folders" ? folderGroupKey : groupKey,
          holder_id: holderId,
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
 * category order, detail with renew/archive/delete and the optional alerts
 * switch, create with mandatory category, and edit. Only metadata is managed:
 * no screen uploads, stores or displays files.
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
    const userId = context.caller.userId;
    const [holders, defaultVisibility, available] = await Promise.all([
      safeHolders(deps, userId),
      safeDefaultVisibility(context.db),
      safeAvailability(deps, userId),
    ]);
    return (
      <DocumentForm
        mode="create"
        context={context}
        tr={tr}
        catalogue={catalogueOptions(context)}
        holders={holders}
        defaultVisibility={defaultVisibility}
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
    const [holders, defaultVisibility, available] = await Promise.all([
      safeHolders(deps, context.caller.userId),
      safeDefaultVisibility(context.db),
      safeAvailability(deps, context.caller.userId),
    ]);
    return (
      <DocumentForm
        mode="edit"
        context={context}
        tr={tr}
        catalogue={catalogueOptions(context)}
        holders={holders}
        document={view}
        defaultVisibility={defaultVisibility}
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
    const cycles = await safeHistory(deps, documentId);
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
