import { t } from "@027apps/i18n/t.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import {
  localizedCatalogue,
  type DocumentCategoryColor,
} from "../../src/catalogue";
import { dueSoon, projectExpiry } from "../../src/expiry";
import { instanceToday, listDocumentSummaries } from "../../src/service";
import { documentDisplayTitle } from "../../src/views";
import { CategoryChip } from "../components/category-style";
import {
  CONTROL,
  PAPERS_PATH,
  ErrorBanner,
  ExpiryBadge,
  FilesNotice,
  LINK,
  dueSoonHeading,
  stateLabel,
  singleParam,
  type Translate,
} from "../components/helpers";
import type { IconName } from "@027apps/core/icons";

interface OverviewItem {
  id: string;
  categoryLabel: string;
  categoryColor: DocumentCategoryColor;
  categoryIcon: IconName;
  title: string | null;
  subject: string | null;
  issuer: string | null;
  expiresOn: string | null;
  state: string;
}

function DocumentRows({
  items,
  today,
  locale,
  tr,
  empty,
}: {
  items: readonly OverviewItem[];
  today: string;
  locale: string;
  tr: Translate;
  empty: string;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 last:border-0 last:pb-0"
        >
          <span className="flex min-w-0 flex-col">
            <a
              href={`${PAPERS_PATH}?document=${encodeURIComponent(item.id)}`}
              className={LINK}
            >
              <CategoryChip
                label={item.categoryLabel}
                color={item.categoryColor}
                icon={item.categoryIcon}
              />
            </a>
            <span className="truncate text-xs font-semibold">
              {documentDisplayTitle({ title: item.title }, item.categoryLabel)}
            </span>
            {item.subject || item.issuer ? (
              <span className="truncate text-xs text-muted-foreground">
                {[item.subject, item.issuer].filter(Boolean).join(" · ")}
              </span>
            ) : null}
            <span className="text-[11px] text-muted-foreground">{stateLabel(item.state, tr)}</span>
          </span>
          <ExpiryBadge expiry={projectExpiry(item.expiresOn, today)} locale={locale} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Papers overview in the panel: the 60-day due-soon block, what is in
 * progress and what is already expired. Only the stored document data is
 * shown; without the dates module nothing here names events or alerts.
 */
export default async function DocumentsOverview({
  context,
}: {
  context: ModulePageContext;
}) {
  const tr: Translate = (text, params) => t(text, context.messages, params);
  const deps = { db: context.db, caller: context.caller, locale: context.locale };
  const today = await instanceToday(deps, context.db);
  const summaries = await listDocumentSummaries(deps, context.caller.userId);
  const catalogue = localizedCatalogue(context.locale);
  const categoryByKey = new Map(catalogue.categories.map((category) => [category.key, category]));

  const active = summaries.filter((summary) => summary.archived_at === null);
  const due = dueSoon(summaries, today);
  const inProgress = active.filter((summary) => summary.state === "in_progress");
  const expired = active.filter(
    (summary) => projectExpiry(summary.expires_on, today).expiry_status === "expired",
  );

  const toItem = (summary: (typeof summaries)[number]): OverviewItem => {
    const category = categoryByKey.get(summary.category_key);
    return {
      id: summary.id,
      categoryLabel: category?.label ?? summary.category_key,
      categoryColor: category?.color ?? "slate",
      categoryIcon: category?.icon ?? "file",
      title: summary.title,
      subject: summary.subject,
      issuer: summary.issuer,
      expiresOn: summary.expires_on,
      state: summary.state,
    };
  };

  const error = singleParam(context.searchParams.error);
  const ok = singleParam(context.searchParams.ok);

  return (
    <section aria-labelledby="documents-overview" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 id="documents-overview" className="text-base font-bold">
            {tr("Papers overview")}
          </h1>
          <FilesNotice tr={tr} />
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={PAPERS_PATH} className={CONTROL}>
            {tr("Papers")}
          </a>
        </div>
      </header>

      <ErrorBanner code={error} tr={tr} />
      {ok ? <p className="text-xs text-muted-foreground">{tr("Saved.")}</p> : null}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-card border border-border bg-surface p-3">
          <dt className="text-xs text-muted-foreground">{tr("Expiring soon")}</dt>
          <dd className="text-xl font-bold tabular-nums">{due.length}</dd>
        </div>
        <div className="rounded-card border border-border bg-surface p-3">
          <dt className="text-xs text-muted-foreground">{tr("In progress")}</dt>
          <dd className="text-xl font-bold tabular-nums">{inProgress.length}</dd>
        </div>
        <div className="rounded-card border border-border bg-surface p-3">
          <dt className="text-xs text-muted-foreground">{tr("Expired")}</dt>
          <dd className="text-xl font-bold tabular-nums">{expired.length}</dd>
        </div>
        <div className="rounded-card border border-border bg-surface p-3">
          <dt className="text-xs text-muted-foreground">{tr("Total documents")}</dt>
          <dd className="text-xl font-bold tabular-nums">{active.length}</dd>
        </div>
      </dl>

      {due.length > 0 ? (
        <section
          aria-label={dueSoonHeading(context.locale)}
          data-due-soon="true"
          className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
        >
          <h2 className="text-sm font-semibold">{dueSoonHeading(context.locale)}</h2>
          <ul className="flex flex-col gap-2">
            {due.map(({ document, expiry }) => {
              const category = categoryByKey.get(document.category_key);
              return (
                <li
                  key={document.id}
                  className="border-b border-border pb-2 last:border-0 last:pb-0"
                >
                  <a
                    href={`${PAPERS_PATH}?document=${encodeURIComponent(document.id)}`}
                    className="flex flex-wrap items-center justify-between gap-2 text-inherit no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-semibold">
                        <CategoryChip
                          label={category?.label ?? document.category_key}
                          color={category?.color}
                          icon={category?.icon}
                        />
                      </span>
                      <span className="truncate text-xs font-semibold">
                        {documentDisplayTitle(document, category?.label ?? document.category_key)}
                      </span>
                      {document.subject ? (
                        <span className="truncate text-xs text-muted-foreground">
                          {document.subject}
                        </span>
                      ) : null}
                    </span>
                    <ExpiryBadge expiry={expiry} locale={context.locale} />
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">{tr("In progress")}</h2>
        <DocumentRows
          items={inProgress.map(toItem)}
          today={today}
          locale={context.locale}
          tr={tr}
          empty={tr("No documents in progress.")}
        />
      </section>

      <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">{tr("Expired")}</h2>
        <DocumentRows
          items={expired.map(toItem)}
          today={today}
          locale={context.locale}
          tr={tr}
          empty={tr("No expired documents.")}
        />
      </section>
    </section>
  );
}
