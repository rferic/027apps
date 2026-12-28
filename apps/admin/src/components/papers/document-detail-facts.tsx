import type { ReactNode } from "react";
import {
  canOfferAlertsSwitch,
  expiryLabel,
  expiryText,
  isDueSoon,
  type ExpiryProjection,
} from "@027apps/papers/expiry.js";
import type {
  DocumentCategoryColor,
} from "@027apps/papers/catalogue.js";
import { CategoryChip } from "@027apps/papers/admin/components/category-style";
import { DocumentExpiryBadge } from "./document-expiry-badge";
import type { IconName } from "@027apps/core/icons";

/**
 * Panel document detail facts: category with its group and style, optional
 * subject, expiry label and the due-soon line. The read-only alerts summary slot
 * is only painted when the document has an expiry, is not archived and the event
 * port is available; otherwise nothing about it appears and no copy names it.
 */
function factsTitle(title: string | null | undefined, categoryLabel: string): string {
  const trimmed = title?.trim();
  return trimmed ? trimmed : categoryLabel;
}

export function DocumentDetailFacts({
  categoryLabel,
  categoryColor,
  categoryIcon,
  groupLabel,
  groupColor,
  groupIcon,
  title,
  subject,
  issuer,
  expiry,
  locale,
  eventLinkAvailable = false,
  archived = false,
  alertsSummary,
}: {
  categoryLabel: string;
  categoryColor?: DocumentCategoryColor;
  categoryIcon?: IconName;
  groupLabel: string;
  groupColor?: DocumentCategoryColor;
  groupIcon?: IconName;
  title?: string | null;
  subject?: string | null;
  issuer?: string | null;
  expiry: ExpiryProjection;
  locale: string;
  eventLinkAvailable?: boolean;
  archived?: boolean;
  alertsSummary?: ReactNode;
}) {
  const showAlerts = canOfferAlertsSwitch(
    { expires_on: expiry.expires_on, archived_at: archived ? "archived" : null },
    eventLinkAvailable,
  );
  const dueSoon = isDueSoon(expiry);
  return (
    <section
      data-document-detail="true"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold">
          <CategoryChip label={categoryLabel} color={categoryColor} icon={categoryIcon} />
        </span>
        <span className="text-xs text-muted-foreground">
          <CategoryChip
            kind="group"
            label={groupLabel}
            color={groupColor}
            icon={groupIcon}
          />
        </span>
      </div>
      <p className="text-sm font-semibold">{factsTitle(title, categoryLabel)}</p>
      {subject ? <p className="text-sm">{subject}</p> : null}
      {issuer ? <p className="text-sm text-muted-foreground">{issuer}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <DocumentExpiryBadge expiry={expiry} locale={locale} />
      </div>
      {dueSoon ? (
        <p data-due-soon="true" className="text-sm text-muted-foreground">
          {expiryText("Expiring soon", locale)} · {expiryLabel(expiry, locale)}
        </p>
      ) : null}
      {showAlerts && alertsSummary ? <div data-alerts-summary="true">{alertsSummary}</div> : null}
    </section>
  );
}
