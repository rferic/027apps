import type { ReactNode } from "react";
import {
  canOfferAlertsSwitch,
  expiryLabel,
  expiryText,
  isDueSoon,
  type ExpiryProjection,
} from "@027apps/documents/expiry.js";
import { DocumentExpiryBadge } from "./document-expiry-badge";

/**
 * Panel document detail facts: category with its group, optional subject and
 * holder, expiry label and the due-soon line. The alerts slot is only painted
 * when the document has an expiry, is not archived and the event port is
 * available; otherwise nothing about it appears and no copy names it.
 */
export function DocumentDetailFacts({
  categoryLabel,
  groupLabel,
  subject,
  holderLabel,
  expiry,
  locale,
  eventLinkAvailable = false,
  archived = false,
  alertsSwitch,
}: {
  categoryLabel: string;
  groupLabel: string;
  subject?: string | null;
  holderLabel?: string | null;
  expiry: ExpiryProjection;
  locale: string;
  eventLinkAvailable?: boolean;
  archived?: boolean;
  alertsSwitch?: ReactNode;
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
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold">{categoryLabel}</span>
        <span className="text-xs text-muted-foreground">{groupLabel}</span>
      </div>
      {subject ? <p className="text-sm">{subject}</p> : null}
      {holderLabel ? <p className="text-sm text-muted-foreground">{holderLabel}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <DocumentExpiryBadge expiry={expiry} locale={locale} />
      </div>
      {dueSoon ? (
        <p data-due-soon="true" className="text-sm text-muted-foreground">
          {expiryText("Expiring soon", locale)} · {expiryLabel(expiry, locale)}
        </p>
      ) : null}
      {showAlerts && alertsSwitch ? <div data-alerts-switch="true">{alertsSwitch}</div> : null}
    </section>
  );
}
