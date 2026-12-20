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
 * PWA document detail facts: category with its group, optional subject and
 * holder, expiry label and the due-soon line. The alerts slot stays hidden
 * without an expiry, without the event port or on an archived document.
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
    <section data-document-detail="true" className="app-doc-detail">
      <div className="app-doc-due-soon-text">
        <span className="app-doc-due-soon-title">{categoryLabel}</span>
        <span className="app-member-note">{groupLabel}</span>
      </div>
      {subject ? <p className="app-member-note">{subject}</p> : null}
      {holderLabel ? <p className="app-member-note">{holderLabel}</p> : null}
      <div>
        <DocumentExpiryBadge expiry={expiry} locale={locale} />
      </div>
      {dueSoon ? (
        <p data-due-soon="true" className="app-member-note">
          {expiryText("Expiring soon", locale)} · {expiryLabel(expiry, locale)}
        </p>
      ) : null}
      {showAlerts && alertsSwitch ? <div data-alerts-switch="true">{alertsSwitch}</div> : null}
    </section>
  );
}
