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
 * PWA document detail facts: category with its group and style, optional
 * subject, expiry label and the due-soon line. The alerts slot
 * stays hidden without an expiry, without the event port or on an archived
 * document.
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
    <section data-document-detail="true" className="app-doc-detail">
      <div className="app-doc-due-soon-text">
        <span className="app-doc-due-soon-title">
          <CategoryChip label={categoryLabel} color={categoryColor} icon={categoryIcon} />
        </span>
        <span className="app-member-note">
          <CategoryChip
            kind="group"
            label={groupLabel}
            color={groupColor}
            icon={groupIcon}
          />
        </span>
      </div>
      <p className="app-doc-detail-title">{factsTitle(title, categoryLabel)}</p>
      {subject ? <p className="app-member-note">{subject}</p> : null}
      {issuer ? <p className="app-member-note">{issuer}</p> : null}
      <div>
        <DocumentExpiryBadge expiry={expiry} locale={locale} />
      </div>
      {dueSoon ? (
        <p data-due-soon="true" className="app-member-note">
          {expiryText("Expiring soon", locale)} · {expiryLabel(expiry, locale)}
        </p>
      ) : null}
      {showAlerts && alertsSummary ? <div data-alerts-summary="true">{alertsSummary}</div> : null}
    </section>
  );
}
