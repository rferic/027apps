import { bandLabel, expiryLabel, type ExpiryProjection } from "@027apps/documents/expiry.js";

/**
 * Expiry label plus its visual band (60/30/7 days). Both are derived at read
 * time: never persisted, never written by a job, and they promise no alerts.
 */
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
      className="inline-flex flex-wrap items-center gap-1"
      data-expiry-status={expiry.expiry_status}
      data-days-left={expiry.days_left ?? undefined}
    >
      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
        {expiryLabel(expiry, locale, documentLabel ? { document: documentLabel } : {})}
      </span>
      {band ? (
        <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          {band}
        </span>
      ) : null}
    </span>
  );
}
