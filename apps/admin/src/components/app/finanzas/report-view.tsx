import type { Locale } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finanzas/catalogue.js";
import type { AccountReport, ReportTotalRow } from "@027apps/finanzas/report.js";
import { formatMoney } from "@/lib/app/format";
import { finanzasCategoryLabel } from "@/lib/app/finanzas-format";
import type { FinanzasReportLabels } from "@/lib/app/finanzas-labels";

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

function Bar({ fraction }: { fraction: number }) {
  const percent = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return (
    <span className="app-fin-bar" aria-hidden="true">
      <span className="app-fin-bar-fill" style={{ width: `${percent}%` }} />
    </span>
  );
}

function BucketList({
  rows,
  labelOf,
  currency,
  locale,
  emptyLabel,
}: {
  rows: readonly ReportTotalRow[];
  labelOf: (key: string) => string;
  currency: string;
  locale: Locale;
  emptyLabel: string;
}) {
  if (rows.length === 0) return <p className="app-fin-note">{emptyLabel}</p>;
  const max = Math.max(1, ...rows.map((row) => Math.abs(row.amount_minor)));
  return (
    <ul role="list" className="app-fin-report-list">
      {rows.map((row) => (
        <li key={row.key} className="app-fin-report-row">
          <span className="app-fin-report-row-head">
            <span className="app-fin-report-name">{labelOf(row.key)}</span>
            <span className="app-fin-report-value">
              {formatMoney(row.amount_minor, currency, locale)}
            </span>
          </span>
          <Bar fraction={Math.abs(row.amount_minor) / max} />
        </li>
      ))}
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
  labels: FinanzasReportLabels;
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

/** Read-only report: personal spend, envelopes, categories, people, year and work. */
export function FinanzasReportView({
  report,
  catalogue,
  envelopes,
  labels,
  locale,
}: {
  report: AccountReport;
  catalogue: LocalizedCatalogue;
  envelopes: readonly { id: string; name: string }[];
  labels: FinanzasReportLabels;
  locale: Locale;
}) {
  const envelopeName = (key: string): string =>
    key === "none"
      ? labels.noEnvelope
      : (envelopes.find((entry) => entry.id === key)?.name ?? key);
  const categoryName = (key: string): string =>
    finanzasCategoryLabel(key, catalogue, { uncategorised: labels.noEnvelope });
  const beneficiaryName = (key: string): string => labels.beneficiaryOption[key] ?? key;
  return (
    <div className="app-fin-report">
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

      <section className="app-fin-card">
        <h2 className="app-fin-card-title">{labels.byEnvelope}</h2>
        <BucketList
          rows={report.by_envelope}
          labelOf={envelopeName}
          currency={report.currency}
          locale={locale}
          emptyLabel={labels.noMovements}
        />
      </section>

      <section className="app-fin-card">
        <h2 className="app-fin-card-title">{labels.byCategory}</h2>
        <BucketList
          rows={report.by_category}
          labelOf={categoryName}
          currency={report.currency}
          locale={locale}
          emptyLabel={labels.noMovements}
        />
      </section>

      <section className="app-fin-card">
        <h2 className="app-fin-card-title">{labels.byBeneficiary}</h2>
        <BucketList
          rows={report.by_beneficiary}
          labelOf={beneficiaryName}
          currency={report.currency}
          locale={locale}
          emptyLabel={labels.noMovements}
        />
      </section>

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
