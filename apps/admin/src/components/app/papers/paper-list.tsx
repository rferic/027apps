import Link from "next/link";
import { maskedDocumentNumber } from "@027apps/papers/numbers.js";
import { CategoryChip } from "@027apps/papers/admin/components/category-style";
import { EmptyState } from "@/components/app/states";
import { DocumentExpiryBadge } from "./document-expiry-badge";
import {
  paperFailureText,
  paperStateLabel,
  type PaperLabels,
} from "@/lib/app/papers-labels";
import type { PaperListData, PaperListRow } from "@/lib/app/papers";
import type { Translator } from "@/lib/app/types";

function PaperRowView({
  row,
  locale,
  labels,
  available,
  tr,
}: {
  row: PaperListRow;
  locale: string;
  labels: PaperLabels;
  available: boolean;
  tr: Translator;
}) {
  const showChip = available && row.alertsEnabled;
  const displayTitle = row.title?.trim() || row.categoryLabel;
  return (
    <li data-document-row={row.id} className="app-doc-list-row">
      <Link className="app-doc-row-link" href={`/app/papers/${row.id}`}>
        <span className="app-doc-row-main">
          <span className="app-doc-row-title">
            <CategoryChip
              label={row.categoryLabel}
              color={row.categoryColor}
              icon={row.categoryIcon}
            />
          </span>
          <span className="app-member-note">
            <CategoryChip
              kind="group"
              label={row.groupLabel}
              color={row.groupColor}
              icon={row.groupIcon}
            />
          </span>
          <span className="app-doc-row-name">{displayTitle}</span>
          {row.subject || row.issuer ? (
            <span className="app-doc-row-subject">
              {[row.subject, row.issuer].filter(Boolean).join(" · ")}
            </span>
          ) : null}
          <span className="app-doc-row-meta">
            <span>{paperStateLabel(row.state, tr)}</span>
            {row.numberLast4 ? (
              <span>{maskedDocumentNumber(row.numberLast4)}</span>
            ) : null}
            {row.archived ? <span>{labels.archived}</span> : null}
            {showChip ? (
              <span data-event-chip="true" className="app-doc-chip">
                {labels.alertsOn}
              </span>
            ) : null}
          </span>
        </span>
        <DocumentExpiryBadge expiry={row.expiry} locale={locale} />
      </Link>
    </li>
  );
}

/** The filtered list, its error banner and the empty state. */
export function PaperListSection({
  data,
  locale,
  labels,
  tr,
  emptyMessage,
}: {
  data: PaperListData;
  locale: string;
  labels: PaperLabels;
  tr: Translator;
  emptyMessage?: string;
}) {
  if (data.filterError) {
    return (
      <p role="alert" className="app-form-error">
        {paperFailureText(data.filterError, labels.errors)}
      </p>
    );
  }
  if (data.rows.length === 0) {
    return <EmptyState message={emptyMessage ?? labels.noMatches} />;
  }
  return (
    <ul role="list" className="app-doc-list">
      {data.rows.map((row) => (
        <PaperRowView
          key={row.id}
          row={row}
          locale={locale}
          labels={labels}
          available={data.available}
          tr={tr}
        />
      ))}
    </ul>
  );
}
