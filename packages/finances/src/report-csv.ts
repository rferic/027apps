import type { FinancesReport, ReportCategoryTotal, ReportGroup } from "./report.js";

/**
 * CSV export of the report (spec §6.7, task 10): the same figures the screen
 * shows — period, category groups and leaves, envelopes, the twelve monthly
 * buckets per envelope, beneficiaries and the work/banca/income/internal
 * blocks. Amounts stay integer cents (`amount_minor`) next to their locale and
 * currency formatted text; percentages are a view computed from the totals and
 * never stored.
 */

export interface ReportCsvOptions {
  locale: string;
  currency: string;
}

const COLUMNS = [
  "section",
  "period",
  "year",
  "month",
  "group_key",
  "group_label",
  "category_key",
  "category_label",
  "envelope_id",
  "envelope_label",
  "beneficiary",
  "reimbursable",
  "label",
  "amount_minor",
  "amount",
  "share_percent",
] as const;

type Column = (typeof COLUMNS)[number];
type CsvRow = Partial<Record<Column, string | number | null>>;

/** Percentage of `amountMinor` over `totalMinor` rounded to two decimals. */
export function reportSharePercent(amountMinor: number, totalMinor: number): number {
  if (totalMinor === 0 || amountMinor === 0) return 0;
  return Math.round((amountMinor / totalMinor) * 10000) / 100;
}

/** Locale- and currency-aware display of integer cents. */
export function formatReportMoney(amountMinor: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
      amountMinor / 100,
    );
  } catch {
    return `${(amountMinor / 100).toFixed(2)} ${currency}`;
  }
}

/** A percentage number formatted for the UI (one decimal at most). */
export function formatReportPercent(percent: number, locale: string): string {
  try {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(percent)}%`;
  } catch {
    return `${percent}%`;
  }
}

const NON_TEXT_COLUMNS = new Set<Column>(["amount", "amount_minor", "share_percent"]);

function csvCell(value: string | number | null | undefined, column: Column): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  // Spreadsheet formula injection: user-controlled labels must not start a cell
  // with a formula trigger, even when the CSV cell is quoted.
  if (!NON_TEXT_COLUMNS.has(column) && /^[\t\r ]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function moneyRow(
  base: CsvRow,
  amountMinor: number,
  totalMinor: number,
  options: ReportCsvOptions,
  includeShare: boolean,
): CsvRow {
  return {
    ...base,
    amount_minor: amountMinor,
    amount: formatReportMoney(amountMinor, options.currency, options.locale),
    share_percent: includeShare
      ? reportSharePercent(amountMinor, totalMinor)
      : "",
  };
}

function buildRows(report: FinancesReport, options: ReportCsvOptions): CsvRow[] {
  const rows: CsvRow[] = [];
  const period = `${report.from}/${report.to}`;
  const personalTotal = report.personal_total_minor;

  const total = (label: string, amountMinor: number) => {
    rows.push(
      moneyRow(
        { section: "total", period, label },
        amountMinor,
        amountMinor,
        options,
        false,
      ),
    );
  };
  total("Personal spending", personalTotal);
  total("Work", report.work.total_minor);
  total("Banca", report.banca.total_minor);
  total("Income", report.income.total_minor);
  total("Internal", report.internal.total_minor);

  for (const group of report.category_groups) {
    rows.push(
      moneyRow(
        {
          section: "category_group",
          period,
          group_key: group.key,
          group_label: group.label,
          label: group.label,
        },
        group.amount_minor,
        personalTotal,
        options,
        true,
      ),
    );
    for (const leaf of group.leaves) {
      rows.push(
        moneyRow(
          {
            section: "category_leaf",
            period,
            group_key: group.key,
            group_label: group.label,
            category_key: leaf.category_key,
            category_label: leaf.label,
            label: leaf.label,
          },
          leaf.amount_minor,
          personalTotal,
          options,
          true,
        ),
      );
    }
  }

  const envelopeRow = (section: string, group: ReportGroup) => {
    rows.push(
      moneyRow(
        {
          section,
          period,
          envelope_id: group.key ?? "none",
          envelope_label: group.label ?? "No envelope",
          label: group.label ?? "No envelope",
        },
        group.amount_minor,
        personalTotal,
        options,
        true,
      ),
    );
  };
  for (const envelope of report.envelopes) envelopeRow("envelope", envelope);

  for (const beneficiary of report.beneficiaries) {
    rows.push(
      moneyRow(
        {
          section: "beneficiary",
          period,
          beneficiary: beneficiary.key ?? "",
          label: beneficiary.label ?? beneficiary.key ?? "",
        },
        beneficiary.amount_minor,
        personalTotal,
        options,
        true,
      ),
    );
  }

  const yearPeriod = `${report.yearly.from}/${report.yearly.to}`;
  for (const envelope of report.yearly.envelopes) {
    const envelopeLabel = envelope.label ?? "No envelope";
    for (const month of envelope.months) {
      rows.push(
        moneyRow(
          {
            section: "yearly_envelope",
            period: yearPeriod,
            year: report.yearly.year,
            month: month.month,
            envelope_id: envelope.key ?? "none",
            envelope_label: envelopeLabel,
            label: envelopeLabel,
          },
          month.amount_minor,
          envelope.total_minor,
          options,
          false,
        ),
      );
    }
    rows.push(
      moneyRow(
        {
          section: "yearly_envelope_total",
          period: yearPeriod,
          year: report.yearly.year,
          envelope_id: envelope.key ?? "none",
          envelope_label: envelopeLabel,
          label: envelopeLabel,
        },
        envelope.total_minor,
        envelope.total_minor,
        options,
        false,
      ),
    );
  }

  const block = (
    section: string,
    totalMinor: number,
    byCategory: readonly ReportCategoryTotal[],
  ) => {
    for (const entry of byCategory) {
      rows.push(
        moneyRow(
          {
            section,
            period,
            category_key: entry.category_key,
            category_label: entry.label,
            label: entry.label,
          },
          entry.amount_minor,
          totalMinor,
          options,
          true,
        ),
      );
    }
  };
  block("work_category", report.work.total_minor, report.work.by_category);
  for (const entry of report.work.by_reimbursable) {
    rows.push(
      moneyRow(
        {
          section: "work_reimbursable",
          period,
          reimbursable: entry.reimbursable,
          label: entry.reimbursable,
        },
        entry.amount_minor,
        report.work.total_minor,
        options,
        true,
      ),
    );
  }
  block("banca_category", report.banca.total_minor, report.banca.by_category);
  block("income_category", report.income.total_minor, report.income.by_category);
  block("internal_category", report.internal.total_minor, report.internal.by_category);

  return rows;
}

/** The report as RFC 4180 CSV, one row per figure with stable columns. */
export function reportToCsv(report: FinancesReport, options: ReportCsvOptions): string {
  const lines = [COLUMNS.join(",")];
  for (const row of buildRows(report, options)) {
    lines.push(COLUMNS.map((column) => csvCell(row[column], column)).join(","));
  }
  return `${lines.join("\n")}\n`;
}
