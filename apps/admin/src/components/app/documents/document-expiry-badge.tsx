import { bandLabel, expiryLabel, type ExpiryProjection } from "@027apps/documents/expiry.js";

/** PWA expiry label plus its visual band (60/30/7 days), derived at read time. */
export function DocumentExpiryBadge({
  expiry,
  locale,
  documentLabel,
}: {
  expiry: ExpiryProjection;
  locale: string;
  documentLabel?: string;
}) {
  const band = bandLabel(expiry, locale);
  return (
    <span
      className="app-doc-expiry"
      data-expiry-status={expiry.expiry_status}
      data-days-left={expiry.days_left ?? undefined}
    >
      <span className="app-doc-expiry-label">
        {expiryLabel(expiry, locale, documentLabel ? { document: documentLabel } : {})}
      </span>
      {band ? <span className="app-doc-expiry-band">{band}</span> : null}
    </span>
  );
}
