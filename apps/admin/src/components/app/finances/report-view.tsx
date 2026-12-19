import Link from "next/link";
import type { Locale } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import { CategoryIcon } from "@/components/finances/category-icon";
import { financesCategoryLookup, financesGroupLookup } from "@/lib/finances-category";
import type {
  AccountReport,
  ReportAttributeTotal,
  ReportTotalRow,
} from "@027apps/finances/report.js";
import { formatMoney } from "@/lib/app/format";
import { financesCategoryLabel } from "@/lib/app/finances-format";
import type { FinancesReportLabels } from "@/lib/app/finances-labels";
import {
  financesCategoryGroups,
  financesMonthlyTrendSeries,
  type FinancesReportCategoryGroup,
} from "@/lib/app/finances-report";
import { MonthlyTrendChart, YearlyEnvelopesList } from "./report-charts";
import { FinancesDrillLink } from "@/components/finances/report-drill-link";

function formatShare(share: number, locale: Locale): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 1,
    }).format(share);
  } catch {
    return `${Math.round(share * 100)}%`;
  }
}

function Bar({ fraction, testId }: { fraction: number; testId?: string }) {
  const negative = fraction < 0;
  const percent = Math.round(Math.max(0, Math.min(1, Math.abs(fraction))) * 100);
  return (
    <span className="app-fin-bar" aria-hidden="true" data-testid={testId}>
      <span
        className={negative ? "app-fin-bar-fill app-fin-bar-fill-negative" : "app-fin-bar-fill"}
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}

function BucketList({
  rows,
  labelOf,
  total,
  currency,
  locale,
  emptyLabel,
  iconFor,
  barTestId,
}: {
  rows: readonly ReportTotalRow[];
  labelOf: (key: string) => string;
  /** Total the bars represent the share of; zero draws empty bars. */
  total: number;
  currency: string;
  locale: Locale;
  emptyLabel: string;
  iconFor?: (key: string) => { icon: string; colorSlot: string } | null;
  barTestId?: string;
}) {
  if (rows.length === 0) return <p className="app-fin-note">{emptyLabel}</p>;
  return (
    <ul role="list" className="app-fin-report-list">
      {rows.map((row) => {
        const icon = iconFor?.(row.key) ?? null;
        const share = total === 0 ? 0 : row.amount_minor / total;
        return (
          <li key={row.key} className="app-fin-report-row">
            <span className="app-fin-report-row-head">
              <span className="app-fin-report-name app-fin-category-inline">
                {icon ? (
                  <CategoryIcon
                    icon={icon.icon}
                    colorSlot={icon.colorSlot}
                    size={20}
                    iconSize={12}
                  />
                ) : null}
                <span>{labelOf(row.key)}</span>
              </span>
              <span className="app-fin-report-value">
                {formatMoney(row.amount_minor, currency, locale)}
              </span>
            </span>
            <Bar
              fraction={share}
              testId={barTestId ? `${barTestId}-${row.key}` : undefined}
            />
          </li>
        );
      })}
    </ul>
  );
}

function CategoryGroups({
  groups,
  catalogue,
  currency,
  locale,
  categoryHref,
  emptyLabel,
}: {
  groups: readonly FinancesReportCategoryGroup[];
  catalogue: LocalizedCatalogue;
  currency: string;
  locale: Locale;
  categoryHref?: (groupKey: string) => string;
  emptyLabel: string;
}) {
  if (groups.length === 0) return <p className="app-fin-note">{emptyLabel}</p>;
  return (
    <ul role="list" className="app-fin-report-list">
      {groups.map((group) => {
        const entry = financesGroupLookup(group.key, catalogue);
        const head = (
          <span className="app-fin-report-row-head">
            <span className="app-fin-report-name app-fin-category-inline">
              {entry ? (
                <CategoryIcon
                  icon={entry.icon}
                  colorSlot={entry.color_slot}
                  size={22}
                  iconSize={13}
                  testId={`finances-pwa-report-category-icon-${entry.key}`}
                />
              ) : null}
              <span>{group.label}</span>
            </span>
            <span className="app-fin-report-value">
              {formatMoney(group.amount_minor, currency, locale)}
              <span className="app-fin-report-share">{formatShare(group.share, locale)}</span>
            </span>
          </span>
        );
        return (
          <li key={group.key} className="app-fin-report-row">
            {categoryHref ? (
              <Link
                className="app-fin-report-group-link"
                data-testid={`finances-report-category-${group.key}`}
                href={categoryHref(group.key)}
              >
                {head}
                <Bar
                  fraction={group.share}
                  testId={`finances-report-category-bar-${group.key}`}
                />
              </Link>
            ) : (
              <>
                {head}
                <Bar
                  fraction={group.share}
                  testId={`finances-report-category-bar-${group.key}`}
                />
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function monthLabel(month: string, locale: Locale, style: "short" | "long"): string {
  const match = /^(\d{4})-(\d{2})/.exec(month);
  if (!match) return month;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  try {
    return new Intl.DateTimeFormat(locale, {
      month: style === "long" ? "long" : "short",
      ...(style === "long" ? { year: "numeric" as const } : {}),
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, monthIndex, 1)));
  } catch {
    return month;
  }
}

function MonthlyTrend({
  report,
  catalogue,
  labels,
  locale,
  leafOverride = null,
}: {
  report: AccountReport;
  catalogue: LocalizedCatalogue;
  labels: FinancesReportLabels;
  locale: Locale;
  leafOverride?: {
    key: string;
    label: string;
    groupKey: string;
    icon: string;
    colorSlot: string;
  } | null;
}) {
  const series = financesMonthlyTrendSeries(report.monthly_categories);
  const groupEntry = (key: string) =>
    leafOverride && key === leafOverride.groupKey
      ? { icon: leafOverride.icon, color_slot: leafOverride.colorSlot }
      : financesGroupLookup(key, catalogue);
  const groupName = (key: string): string =>
    leafOverride && key === leafOverride.groupKey
      ? leafOverride.label
      : (financesGroupLookup(key, catalogue)?.label ?? key);
  return (
    <section
      className="app-fin-card"
      data-testid="finances-report-monthly"
      aria-labelledby="finances-report-monthly-title"
    >
      <h2 id="finances-report-monthly-title" className="app-fin-card-title">
        {labels.monthlyTrend}
      </h2>
      <p className="app-fin-note">{labels.monthlyTrendNote}</p>
      {series.empty ? (
        <p className="app-fin-note" data-testid="finances-report-monthly-empty">
          {labels.noMovements}
        </p>
      ) : (
        <>
          <MonthlyTrendChart
            report={report}
            catalogue={catalogue}
            labels={labels}
            locale={locale}
            leafOverride={leafOverride}
          />
          <ul
            role="list"
            className="app-fin-trend-legend"
            data-testid="finances-report-monthly-legend"
          >
            {series.groups.map((group) => {
              const entry = groupEntry(group.key);
              return (
                <li key={group.key} className="app-fin-trend-legend-item">
                  <CategoryIcon
                    icon={entry?.icon ?? "shapes"}
                    colorSlot={entry?.color_slot ?? "slate"}
                    size={18}
                    iconSize={10}
                  />
                  <span>{groupName(group.key)}</span>
                </li>
              );
            })}
          </ul>
          <details className="app-fin-trend-details">
            <summary>{labels.viewMonthlyData}</summary>
            <div className="app-fin-trend-table-wrap">
              <table className="app-fin-trend-table">
                <caption className="sr-only">{labels.monthlyTrend}</caption>
                <thead>
                  <tr>
                    <th scope="col">{labels.month}</th>
                    <th scope="col" className="app-fin-num">
                      {labels.total}
                    </th>
                    {series.groups.map((group) => (
                      <th key={group.key} scope="col" className="app-fin-num">
                        {groupName(group.key)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {series.months.map((month) => (
                    <tr
                      key={month.month}
                      data-testid={`finances-report-monthly-row-${month.month}`}
                    >
                      <th scope="row">{monthLabel(month.month, locale, "long")}</th>
                      <td className="app-fin-num">
                        {formatMoney(month.total_minor, report.currency, locale)}
                      </td>
                      {series.groups.map((group) => {
                        const segment = month.segments.find(
                          (entry) => entry.key === group.key,
                        );
                        return (
                          <td key={group.key} className="app-fin-num">
                            {segment
                              ? formatMoney(
                                  segment.amount_minor,
                                  report.currency,
                                  locale,
                                )
                              : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function CategoryDetail({
  group,
  catalogue,
  currency,
  locale,
  labels,
  leafHref,
}: {
  group: FinancesReportCategoryGroup;
  catalogue: LocalizedCatalogue;
  currency: string;
  locale: Locale;
  labels: FinancesReportLabels;
  leafHref?: (leafKey: string) => string;
}) {
  const entry = financesGroupLookup(group.key, catalogue);
  return (
    <section className="app-fin-card" data-testid="finances-report-category-detail">
      <p className="app-fin-summary-label">{labels.byCategory}</p>
      <h2 className="app-fin-card-title app-fin-category-inline">
        {entry ? (
          <CategoryIcon
            icon={entry.icon}
            colorSlot={entry.color_slot}
            size={26}
            iconSize={16}
            testId={`finances-pwa-report-detail-icon-${entry.key}`}
          />
        ) : null}
        <span>{group.label}</span>
      </h2>
      <p className="app-fin-report-row-head">
        <span className="app-fin-report-name">{labels.total}</span>
        <span className="app-fin-report-value">
          {formatMoney(group.amount_minor, currency, locale)}
          <span className="app-fin-report-share">{formatShare(group.share, locale)}</span>
        </span>
      </p>
      <h3 className="app-field-label">{labels.subcategories}</h3>
      <ul role="list" className="app-fin-report-list">
        {group.leaves.map((leaf) => {
          const selected = financesCategoryLookup(leaf.key, catalogue);
          const row = (
            <>
              <span className="app-fin-report-row-head">
                <span className="app-fin-report-name app-fin-category-inline">
                  {selected ? (
                    <CategoryIcon
                      icon={selected.leaf.icon}
                      colorSlot={selected.group.color_slot}
                      size={20}
                      iconSize={12}
                      testId={`finances-pwa-report-leaf-icon-${leaf.key}`}
                    />
                  ) : null}
                  <span>{leaf.label}</span>
                </span>
                <span className="app-fin-report-value">
                  {formatMoney(leaf.amount_minor, currency, locale)}
                  <span className="app-fin-report-share">{formatShare(leaf.share, locale)}</span>
                </span>
              </span>
              <Bar
                fraction={leaf.share}
                testId={`finances-report-leaf-bar-${leaf.key}`}
              />
            </>
          );
          return (
            <li
              key={leaf.key}
              className="app-fin-report-row"
              data-testid={`finances-report-leaf-${leaf.key}`}
            >
              {leafHref ? (
                <FinancesDrillLink
                  href={leafHref(leaf.key)}
                  testId={`finances-report-leaf-link-${leaf.key}`}
                  className="app-fin-report-leaf-link"
                  ariaLabel={`${leaf.label}, ${formatMoney(
                    leaf.amount_minor,
                    currency,
                    locale,
                  )}, ${formatShare(leaf.share, locale)}`}
                >
                  {row}
                </FinancesDrillLink>
              ) : (
                row
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The leaf detail header: parent group context, leaf total, share and movements. */
function LeafDetail({
  leaf,
  catalogue,
  currency,
  locale,
  labels,
}: {
  leaf: FinancesReportLeafDetail;
  catalogue: LocalizedCatalogue;
  currency: string;
  locale: Locale;
  labels: FinancesReportLabels;
}) {
  const entry = financesCategoryLookup(leaf.key, catalogue);
  const group = financesGroupLookup(leaf.groupKey, catalogue);
  const groupLabel = group?.label ?? leaf.groupLabel;
  return (
    <section className="app-fin-card" data-testid="finances-report-leaf-detail">
      <p className="app-fin-summary-label">{labels.byCategory}</p>
      <h2 className="app-fin-card-title app-fin-category-inline">
        {entry ? (
          <CategoryIcon
            icon={entry.leaf.icon}
            colorSlot={entry.group.color_slot}
            size={26}
            iconSize={16}
            testId={`finances-pwa-report-leaf-detail-icon-${leaf.key}`}
          />
        ) : null}
        <span>{leaf.label}</span>
      </h2>
      <p className="app-fin-note" data-testid="finances-report-leaf-group">
        {groupLabel}
      </p>
      <p className="app-fin-report-row-head">
        <span className="app-fin-report-name">{labels.total}</span>
        <span className="app-fin-report-value" data-testid="finances-report-leaf-total">
          {formatMoney(leaf.amountMinor, currency, locale)}
          <span className="app-fin-report-share" data-testid="finances-report-leaf-share">
            {formatShare(leaf.share, locale)}
          </span>
        </span>
      </p>
      <p className="app-fin-note" data-testid="finances-report-leaf-count">
        {labels.movementCount.replace("{count}", String(leaf.movementCount))}
      </p>
    </section>
  );
}

/** A leaf drill-down: its own detail header plus the report filtered to the leaf. */
export interface FinancesReportLeafDetail {
  key: string;
  label: string;
  groupKey: string;
  groupLabel: string;
  amountMinor: number;
  /** Share of the leaf's parent category group (0 when the group total is 0). */
  share: number;
  movementCount: number;
  /** Link back to the parent group detail. */
  backHref: string;
}

function AttributeBreakdown({
  kind,
  title,
  rows,
  total,
  options,
  notSet,
  currency,
  locale,
  emptyLabel,
}: {
  kind: "cost-type" | "nature" | "recurring" | "reimbursable";
  title: string;
  rows: readonly ReportAttributeTotal[];
  total: number;
  options: Record<string, string>;
  notSet: string;
  currency: string;
  locale: Locale;
  emptyLabel: string;
}) {
  return (
    <section className="app-fin-card" data-testid={`finances-report-attributes-${kind}`}>
      <h2 className="app-fin-card-title">{title}</h2>
      {rows.length === 0 ? (
        <p className="app-fin-note">{emptyLabel}</p>
      ) : (
        <ul role="list" className="app-fin-report-list">
          {rows.map((row) => {
            const share = total === 0 ? 0 : row.amount_minor / total;
            const label = row.key === "none" ? notSet : (options[row.key] ?? row.key);
            return (
              <li
                key={row.key}
                className="app-fin-report-row"
                data-testid={`finances-report-attribute-${kind}-${row.key}`}
              >
                <span className="app-fin-report-row-head">
                  <span className="app-fin-report-name">{label}</span>
                  <span className="app-fin-report-value">
                    {formatMoney(row.amount_minor, currency, locale)}
                    <span className="app-fin-report-share">{formatShare(share, locale)}</span>
                  </span>
                </span>
                <Bar
                  fraction={share}
                  testId={`finances-report-attribute-bar-${kind}-${row.key}`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The four personal-spending attribute breakdowns, sharing one layout. */
function AttributeSections({
  report,
  labels,
  currency,
  locale,
}: {
  report: AccountReport;
  labels: FinancesReportLabels;
  currency: string;
  locale: Locale;
}) {
  return (
    <>
      <AttributeBreakdown
        kind="cost-type"
        title={labels.byCostType}
        rows={report.by_cost_type ?? []}
        total={report.personal_total_minor}
        options={labels.costTypeOption}
        notSet={labels.notSet}
        currency={currency}
        locale={locale}
        emptyLabel={labels.noMovements}
      />
      <AttributeBreakdown
        kind="nature"
        title={labels.byNature}
        rows={report.by_nature ?? []}
        total={report.personal_total_minor}
        options={labels.natureOption}
        notSet={labels.notSet}
        currency={currency}
        locale={locale}
        emptyLabel={labels.noMovements}
      />
      <AttributeBreakdown
        kind="recurring"
        title={labels.byRecurring}
        rows={report.by_recurring ?? []}
        total={report.personal_total_minor}
        options={labels.recurringOption}
        notSet={labels.notSet}
        currency={currency}
        locale={locale}
        emptyLabel={labels.noMovements}
      />
      <AttributeBreakdown
        kind="reimbursable"
        title={labels.byReimbursable}
        rows={report.by_reimbursable ?? []}
        total={report.personal_total_minor}
        options={labels.reimbursableOption}
        notSet={labels.notSet}
        currency={currency}
        locale={locale}
        emptyLabel={labels.noMovements}
      />
    </>
  );
}

/** Read-only report: personal spend, envelopes, categories, people, year and work. */
// The view renders every report section plus the group/leaf drill-down state.
// eslint-disable-next-line complexity
export function FinancesReportView({
  report,
  catalogue,
  envelopes,
  labels,
  locale,
  categoryHref,
  leafHref,
  detail,
  detailLeaf,
}: {
  report: AccountReport;
  catalogue: LocalizedCatalogue;
  envelopes: readonly { id: string; name: string }[];
  labels: FinancesReportLabels;
  locale: Locale;
  /** When present, category groups link to their drill-down detail. */
  categoryHref?: (groupKey: string) => string;
  /** When present, leaf rows in the group detail link to their leaf detail. */
  leafHref?: (leafKey: string) => string;
  /** Drill-down state: leaf breakdown plus the report filtered to the group. */
  detail?: { group: FinancesReportCategoryGroup; backHref: string };
  /** Leaf drill-down state: the report filtered to one subcategory. */
  detailLeaf?: FinancesReportLeafDetail;
}) {
  const envelopeName = (key: string): string =>
    key === "none"
      ? labels.noEnvelope
      : (envelopes.find((entry) => entry.id === key)?.name ?? key);
  const categoryName = (key: string): string =>
    financesCategoryLabel(key, catalogue, { uncategorised: labels.noEnvelope });
  const categoryIcon = (key: string): { icon: string; colorSlot: string } | null => {
    const selected = financesCategoryLookup(key, catalogue);
    return selected ? { icon: selected.leaf.icon, colorSlot: selected.group.color_slot } : null;
  };
  const beneficiaryName = (key: string): string => labels.beneficiaryOption[key] ?? key;
  const categoryGroups = financesCategoryGroups(catalogue, report);
  return (
    <div className="app-fin-report">
      {detail || detailLeaf ? (
        <Link
          className="app-fin-back-link"
          data-testid="finances-report-back"
          href={detail ? detail.backHref : detailLeaf!.backHref}
        >
          <span aria-hidden="true">←</span>{" "}
          {detail
            ? labels.backToReport
            : labels.backToCategory.replace("{category}", detailLeaf!.groupLabel)}
        </Link>
      ) : null}
      {detail ? (
        <CategoryDetail
          group={detail.group}
          catalogue={catalogue}
          currency={report.currency}
          locale={locale}
          labels={labels}
          leafHref={leafHref}
        />
      ) : null}
      {detailLeaf ? (
        <LeafDetail
          leaf={detailLeaf}
          catalogue={catalogue}
          currency={report.currency}
          locale={locale}
          labels={labels}
        />
      ) : null}
      <section className="app-fin-card app-fin-summary">
        <p className="app-fin-summary-label">{labels.personalSpend}</p>
        <p className="app-fin-summary-value">
          {formatMoney(report.personal_total_minor, report.currency, locale)}
        </p>
        <p className="app-fin-note">{labels.personalNote}</p>
        <dl className="app-fin-summary-grid">
          <div>
            <dt>{labels.income}</dt>
            <dd>{formatMoney(report.income_minor, report.currency, locale)}</dd>
          </div>
          <div>
            <dt>{labels.transfers}</dt>
            <dd>{formatMoney(report.transfers_minor, report.currency, locale)}</dd>
          </div>
          {report.savings.total_minor !== 0 ? (
            <div>
              <dt>{labels.savings}</dt>
              <dd>{formatMoney(report.savings.total_minor, report.currency, locale)}</dd>
            </div>
          ) : null}
          <div>
            <dt>{labels.work}</dt>
            <dd>{formatMoney(report.work.total_minor, report.currency, locale)}</dd>
          </div>
        </dl>
      </section>

      <MonthlyTrend
        report={report}
        catalogue={catalogue}
        labels={labels}
        locale={locale}
        leafOverride={
          detailLeaf
            ? {
                key: detailLeaf.key,
                label: detailLeaf.label,
                groupKey: detailLeaf.groupKey,
                icon: financesCategoryLookup(detailLeaf.key, catalogue)?.leaf.icon ?? "shapes",
                colorSlot: financesGroupLookup(detailLeaf.groupKey, catalogue)?.color_slot ?? "slate",
              }
            : null
        }
      />

      <section className="app-fin-card">
        <h2 className="app-fin-card-title">{labels.byEnvelope}</h2>
        <p className="app-fin-note" data-testid="finances-report-envelope-hint">
          {labels.envelopeHint}
        </p>
        <BucketList
          rows={report.by_envelope}
          labelOf={envelopeName}
          total={report.personal_total_minor}
          barTestId="finances-report-envelope-bar"
          currency={report.currency}
          locale={locale}
          emptyLabel={labels.noMovements}
        />
      </section>

      {detail || detailLeaf ? null : (
        <section className="app-fin-card">
          <h2 className="app-fin-card-title">{labels.byCategory}</h2>
          <CategoryGroups
            groups={categoryGroups}
            catalogue={catalogue}
            currency={report.currency}
            locale={locale}
            categoryHref={categoryHref}
            emptyLabel={labels.noMovements}
          />
        </section>
      )}

      <section className="app-fin-card">
        <h2 className="app-fin-card-title">{labels.byBeneficiary}</h2>
        <BucketList
          rows={report.by_beneficiary}
          labelOf={beneficiaryName}
          total={report.personal_total_minor}
          barTestId="finances-report-beneficiary-bar"
          currency={report.currency}
          locale={locale}
          emptyLabel={labels.noMovements}
        />
      </section>

      <AttributeSections
        report={report}
        labels={labels}
        currency={report.currency}
        locale={locale}
      />

      <section className="app-fin-card">
        <h2 className="app-fin-card-title">
          {labels.yearlyByEnvelope} · {report.year}
        </h2>
        <YearlyEnvelopesList
          report={report}
          envelopes={envelopes}
          labels={labels}
          locale={locale}
        />
      </section>

      {report.savings.total_minor !== 0 || report.savings.by_category.length > 0 ? (
        <section className="app-fin-card">
          <h2 className="app-fin-card-title">{labels.savings}</h2>
          <p className="app-fin-report-row-head">
            <span className="app-fin-report-name">{labels.total}</span>
            <span className="app-fin-report-value">
              {formatMoney(report.savings.total_minor, report.currency, locale)}
            </span>
          </p>
          <BucketList
            rows={report.savings.by_category}
            labelOf={categoryName}
            iconFor={categoryIcon}
            total={report.savings.total_minor}
            barTestId="finances-report-savings-bar"
            currency={report.currency}
            locale={locale}
            emptyLabel={labels.noMovements}
          />
        </section>
      ) : null}

      <section className="app-fin-card">
        <h2 className="app-fin-card-title">{labels.workBlock}</h2>
        <p className="app-fin-report-row-head">
          <span className="app-fin-report-name">{labels.total}</span>
          <span className="app-fin-report-value">
            {formatMoney(report.work.total_minor, report.currency, locale)}
          </span>
        </p>
        <BucketList
          rows={report.work.by_category}
          labelOf={categoryName}
          iconFor={categoryIcon}
          total={report.work.total_minor}
          barTestId="finances-report-work-bar"
          currency={report.currency}
          locale={locale}
          emptyLabel={labels.noMovements}
        />
        <ul role="list" className="app-fin-report-list">
          <li className="app-fin-report-row">
            <span className="app-fin-report-row-head">
              <span className="app-fin-report-name">{labels.reimbursableYes}</span>
              <span className="app-fin-report-value">
                {formatMoney(report.work.reimbursable.yes, report.currency, locale)}
              </span>
            </span>
          </li>
          <li className="app-fin-report-row">
            <span className="app-fin-report-row-head">
              <span className="app-fin-report-name">{labels.reimbursablePending}</span>
              <span className="app-fin-report-value">
                {formatMoney(report.work.reimbursable.pending, report.currency, locale)}
              </span>
            </span>
          </li>
          <li className="app-fin-report-row">
            <span className="app-fin-report-row-head">
              <span className="app-fin-report-name">{labels.reimbursableNo}</span>
              <span className="app-fin-report-value">
                {formatMoney(report.work.reimbursable.no, report.currency, locale)}
              </span>
            </span>
          </li>
          <li className="app-fin-report-row">
            <span className="app-fin-report-row-head">
              <span className="app-fin-report-name">{labels.refunds}</span>
              <span className="app-fin-report-value">
                {formatMoney(report.work.refunds_minor, report.currency, locale)}
              </span>
            </span>
          </li>
        </ul>
      </section>
    </div>
  );
}
