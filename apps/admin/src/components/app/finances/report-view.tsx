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

function monthLabels(year: number, locale: Locale): string[] {
  return Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { month: "narrow", timeZone: "UTC" }).format(
      new Date(Date.UTC(year, index, 1)),
    ),
  );
}

function monthLongLabels(year: number, locale: Locale): string[] {
  return Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
      new Date(Date.UTC(year, index, 1)),
    ),
  );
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

function YearlyEnvelopes({
  report,
  envelopes,
  labels,
  locale,
}: {
  report: AccountReport;
  envelopes: readonly { id: string; name: string }[];
  labels: FinancesReportLabels;
  locale: Locale;
}) {
  if (report.yearly_envelopes.length === 0) {
    return <p className="app-fin-note">{labels.noMovements}</p>;
  }
  const short = monthLabels(report.year, locale);
  const long = monthLongLabels(report.year, locale);
  const max = Math.max(
    1,
    ...report.yearly_envelopes.flatMap((row) => row.months.map((amount) => Math.abs(amount))),
  );
  const envelopeName = (id: string | null): string =>
    id === null
      ? labels.noEnvelope
      : (envelopes.find((entry) => entry.id === id)?.name ?? labels.noEnvelope);
  return (
    <ul role="list" className="app-fin-year-list">
      {report.yearly_envelopes.map((row) => (
        <li key={row.envelope_id ?? "none"} className="app-fin-year-card">
          <div className="app-fin-report-row-head">
            <span className="app-fin-report-name">{envelopeName(row.envelope_id)}</span>
            <span className="app-fin-report-value">
              {formatMoney(row.total_minor, report.currency, locale)}
            </span>
          </div>
          <div className="app-fin-year-months" role="img" aria-label={`${envelopeName(row.envelope_id)}: ${formatMoney(row.total_minor, report.currency, locale)}`}>
            {row.months.map((amount, index) => {
              const height = amount === 0 ? 0 : Math.max(4, Math.round((Math.abs(amount) / max) * 100));
              return (
                <span
                  key={index}
                  className="app-fin-year-col"
                  aria-label={`${long[index] ?? ""}: ${formatMoney(amount, report.currency, locale)}`}
                >
                  <span className="app-fin-year-track" aria-hidden="true">
                    <span className="app-fin-year-fill" style={{ height: `${height}%` }} />
                  </span>
                  <span className="app-fin-year-label" aria-hidden="true">
                    {short[index] ?? ""}
                  </span>
                </span>
              );
            })}
          </div>
        </li>
      ))}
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
}: {
  report: AccountReport;
  catalogue: LocalizedCatalogue;
  labels: FinancesReportLabels;
  locale: Locale;
}) {
  const series = financesMonthlyTrendSeries(report.monthly_categories);
  const groupName = (key: string): string =>
    financesGroupLookup(key, catalogue)?.label ?? key;
  const labelStep =
    series.months.length > 12 ? Math.ceil(series.months.length / 12) : 1;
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
          <div
            className="app-fin-trend-months"
            role="group"
            aria-label={labels.monthlyTrend}
          >
            {series.months.map((month, index) => {
              const longMonth = monthLabel(month.month, locale, "long");
              const segmentsText = month.segments
                .map(
                  (segment) =>
                    `${groupName(segment.key)} ${formatMoney(segment.amount_minor, report.currency, locale)}`,
                )
                .join(", ");
              const monthAria = `${longMonth}: ${formatMoney(month.total_minor, report.currency, locale)}${segmentsText ? ` — ${segmentsText}` : ""}`;
              const height = Math.round(
                (month.stack_total_minor / series.max_stack_minor) * 100,
              );
              return (
                <div
                  key={month.month}
                  className="app-fin-trend-month"
                  data-testid={`finances-report-monthly-month-${month.month}`}
                  role="img"
                  aria-label={monthAria}
                  title={monthAria}
                >
                  <div className="app-fin-trend-track" aria-hidden="true">
                    {month.stack_total_minor > 0 ? (
                      <span
                        className="app-fin-trend-stack"
                        style={{ height: `${height}%` }}
                      >
                        {month.segments.map((segment) => {
                          const entry = financesGroupLookup(segment.key, catalogue);
                          const slot = entry?.color_slot ?? "slate";
                          const segmentHeight = Math.round(
                            (segment.amount_minor / month.stack_total_minor) * 100,
                          );
                          return (
                            <span
                              key={segment.key}
                              className={`app-fin-trend-seg fin-slot fin-slot-${slot}`}
                              data-testid={`finances-report-monthly-segment-${month.month}-${segment.key}`}
                              style={{ height: `${segmentHeight}%` }}
                            />
                          );
                        })}
                      </span>
                    ) : null}
                  </div>
                  <span className="app-fin-trend-label" aria-hidden="true">
                    {index % labelStep === 0
                      ? monthLabel(month.month, locale, "short")
                      : "\u00a0"}
                  </span>
                </div>
              );
            })}
          </div>
          <ul
            role="list"
            className="app-fin-trend-legend"
            data-testid="finances-report-monthly-legend"
          >
            {series.groups.map((group) => {
              const entry = financesGroupLookup(group.key, catalogue);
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
}: {
  group: FinancesReportCategoryGroup;
  catalogue: LocalizedCatalogue;
  currency: string;
  locale: Locale;
  labels: FinancesReportLabels;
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
          return (
          <li
            key={leaf.key}
            className="app-fin-report-row"
            data-testid={`finances-report-leaf-${leaf.key}`}
          >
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
          </li>
          );
        })}
      </ul>
    </section>
  );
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
export function FinancesReportView({
  report,
  catalogue,
  envelopes,
  labels,
  locale,
  categoryHref,
  detail,
}: {
  report: AccountReport;
  catalogue: LocalizedCatalogue;
  envelopes: readonly { id: string; name: string }[];
  labels: FinancesReportLabels;
  locale: Locale;
  /** When present, category groups link to their drill-down detail. */
  categoryHref?: (groupKey: string) => string;
  /** Drill-down state: leaf breakdown plus the report filtered to the group. */
  detail?: { group: FinancesReportCategoryGroup; backHref: string };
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
      {detail ? (
        <Link
          className="app-fin-back-link"
          data-testid="finances-report-back"
          href={detail.backHref}
        >
          <span aria-hidden="true">←</span> {labels.backToReport}
        </Link>
      ) : null}
      {detail ? (
        <CategoryDetail
          group={detail.group}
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

      {detail ? null : (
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
        <YearlyEnvelopes report={report} envelopes={envelopes} labels={labels} locale={locale} />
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
