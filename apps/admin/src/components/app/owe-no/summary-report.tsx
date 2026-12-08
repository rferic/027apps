"use client";

import { useState } from "react";
import type {
  SummaryCategoryRow,
  SummaryMonthsRow,
  SummaryPersonRow,
  SummaryReport,
} from "@/lib/app/owe-summary";

export interface SummaryLabels {
  sections: string;
  thisMonth: string;
  vsLastMonth: string;
  firstMonth: string;
  categories: string;
  people: string;
  evolution: string;
  allHistory: string;
  noMovements: string;
  paid: string;
  consumed: string;
}

/** A labeled share bar; the numbers next to it are the spoken value. */
function Bar({ fraction, tone = "accent" }: { fraction: number; tone?: "accent" | "muted" }) {
  const percent = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return (
    <span className="app-summary-bar" aria-hidden="true">
      <span
        className={`app-summary-bar-fill app-summary-bar-fill--${tone}`}
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}

function CategoryReport({
  categories,
  history,
  totalLabel,
  labels,
  onHistory,
}: {
  categories: readonly SummaryCategoryRow[];
  history: boolean;
  totalLabel: string;
  labels: SummaryLabels;
  onHistory: (value: boolean) => void;
}) {
  return (
    <div className="app-summary-card">
      <div className="app-summary-period" role="group" aria-label={labels.categories}>
        <button
          type="button"
          className="app-summary-period-button"
          aria-pressed={!history}
          onClick={() => onHistory(false)}
        >
          {labels.thisMonth}
        </button>
        <button
          type="button"
          className="app-summary-period-button"
          aria-pressed={history}
          onClick={() => onHistory(true)}
        >
          {labels.allHistory}
        </button>
      </div>
      <p className="app-summary-card-total">{totalLabel}</p>
      {categories.length === 0 ? (
        <p className="app-summary-empty">{labels.noMovements}</p>
      ) : (
        <ul className="app-summary-categories" role="list">
          {categories.map((category) => (
            <li key={category.key} className="app-summary-category">
              <span className="app-summary-category-head">
                <span className="app-summary-name">{category.name}</span>
                <span className="app-summary-category-value">
                  {category.amountLabel} · {category.percent} %
                </span>
              </span>
              <Bar fraction={category.fraction} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PeopleReport({
  people,
  labels,
}: {
  people: readonly SummaryPersonRow[];
  labels: SummaryLabels;
}) {
  if (people.length === 0) {
    return (
      <div className="app-summary-card">
        <p className="app-summary-empty">{labels.noMovements}</p>
      </div>
    );
  }
  return (
    <div className="app-summary-card">
      <p className="app-summary-legend">
        <span className="app-summary-dot app-summary-dot--paid" aria-hidden="true" />
        {labels.paid}
        <span className="app-summary-dot app-summary-dot--consumed" aria-hidden="true" />
        {labels.consumed}
      </p>
      <ul className="app-summary-people" role="list">
        {people.map((person) => (
          <li key={person.id} className="app-summary-person">
            <span className="app-summary-person-head">
              <span className="app-summary-name">{person.name}</span>
              <span className={`app-summary-net app-summary-net--${person.tone}`}>
                {person.netLabel}
              </span>
            </span>
            <Bar fraction={person.paidFraction} />
            <Bar fraction={person.consumedFraction} tone="muted" />
            <span className="app-summary-person-values">
              {labels.paid} {person.paidLabel} · {labels.consumed} {person.consumedLabel}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MonthsReport({ months }: { months: readonly SummaryMonthsRow[] }) {
  return (
    <div className="app-summary-card">
      <ul className="app-summary-months" role="list">
        {months.map((month) => (
          <li
            key={month.key}
            className="app-summary-month"
            aria-label={
              month.breakdown.length === 0
                ? `${month.fullLabel}: ${month.amountLabel}`
                : `${month.fullLabel}: ${month.amountLabel} — ${month.breakdown
                    .map((entry) => `${entry.name} ${entry.percent}%`)
                    .join(", ")}`
            }
          >
            <span className="app-summary-month-track" aria-hidden="true">
              <span
                className="app-summary-month-fill"
                style={{ height: `${Math.max(2, Math.round(month.fraction * 100))}%` }}
              />
            </span>
            <span className="app-summary-month-label" aria-hidden="true">
              {month.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The group at a glance, like the app's Summary tab: this month's total and
 * its change, how much is pending, where the money went, who paid versus who
 * consumed, and the last six months. Every figure is already worded by the
 * server; switching panes never refetches, so the screen is one server render.
 */
export function SummaryReportPanel({
  report,
  pendingLabel,
  pendingSettled,
  labels,
}: {
  report: SummaryReport;
  pendingLabel: string;
  pendingSettled: boolean;
  labels: SummaryLabels;
}) {
  const [tab, setTab] = useState<"categories" | "people" | "months">("categories");
  const [history, setHistory] = useState(false);

  const tabs = [
    { key: "categories" as const, label: labels.categories },
    { key: "people" as const, label: labels.people },
    { key: "months" as const, label: labels.evolution },
  ];
  const categories = history ? report.historyCategories : report.categories;
  const totalLabel = history ? report.expensesTotalLabel : report.monthTotalLabel;

  return (
    <section className="app-summary">
      <div className="app-summary-hero">
        <p className="app-summary-label">{labels.thisMonth}</p>
        <p className="app-summary-total">{report.monthTotalLabel}</p>
        {report.deltaPercent !== null ? (
          <p className="app-summary-delta">
            <span
              className={report.deltaPercent > 0 ? "app-summary-up" : "app-summary-down"}
            >
              {report.deltaPercent > 0 ? "↑" : "↓"} {Math.abs(report.deltaPercent)} %
            </span>{" "}
            {labels.vsLastMonth}
          </p>
        ) : (
          <p className="app-summary-delta">{labels.firstMonth}</p>
        )}
        <p
          className={
            pendingSettled
              ? "app-summary-pending app-summary-pending--settled"
              : "app-summary-pending"
          }
        >
          {pendingLabel}
        </p>
      </div>

      <div className="app-summary-switch" role="group" aria-label={labels.sections}>
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            className="app-summary-switch-button"
            aria-pressed={tab === item.key}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "categories" ? (
        <CategoryReport
          categories={categories}
          history={history}
          totalLabel={totalLabel}
          labels={labels}
          onHistory={setHistory}
        />
      ) : null}
      {tab === "people" ? <PeopleReport people={report.people} labels={labels} /> : null}
      {tab === "months" ? <MonthsReport months={report.months} /> : null}
    </section>
  );
}
