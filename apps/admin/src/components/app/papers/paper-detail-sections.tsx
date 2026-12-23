import { revealDocumentNumberAction } from "@/app/app/papers/actions";
import { canOfferAlertsSwitch } from "@027apps/papers/expiry.js";
import { maskedDocumentNumber } from "@027apps/papers/numbers.js";
import type { DocumentEventLinkView, DocumentRenewalCycle } from "@027apps/papers/service.js";
import type { DocumentView } from "@027apps/papers/views.js";
import type { Locale } from "@027apps/i18n/types.js";
import { formatCalendarDate } from "@/lib/app/format";
import {
  paperLinkStatusLabel,
  paperStateLabel,
  type PaperLabels,
} from "@/lib/app/papers-labels";
import type { Translator } from "@/lib/app/types";
import { appDocumentNumberLabels } from "@/lib/document-numbers";
import { DocumentNumberReveal } from "./document-number-reveal";
import { PaperAlertsSwitch } from "./paper-alerts-switch";

function Fact({ term, value }: { term: string; value: string }) {
  return (
    <div className="app-doc-fact">
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** The alerts switch slot, present only with an expiry date and a live link. */
export function PaperDetailAlerts({
  view,
  link,
  archived,
  labels,
  tr,
}: {
  view: DocumentView;
  link: DocumentEventLinkView | null;
  archived: boolean;
  labels: PaperLabels;
  tr: Translator;
}) {
  const available = link !== null;
  const show = canOfferAlertsSwitch(
    { expires_on: view.expires_on, archived_at: archived ? "archived" : null },
    available,
  );
  if (!show || !link) return null;
  return (
    <PaperAlertsSwitch
      documentId={view.id}
      enabled={view.alerts_enabled}
      alertDays={view.alert_days ?? [60, 30, 7]}
      status={link.status}
      statusLabel={paperLinkStatusLabel(link.status, tr)}
      labels={labels}
    />
  );
}

/** Metadata facts: issuer, state, dates and number. */
export function PaperFactsCard({
  view,
  locale,
  labels,
  tr,
}: {
  view: DocumentView;
  locale: Locale;
  labels: PaperLabels;
  tr: Translator;
}) {
  return (
    <section className="app-doc-card" aria-label={labels.documentNumber}>
      <dl className="app-doc-facts" data-document-facts="true">
        {view.subject ? <Fact term={labels.subject} value={view.subject} /> : null}
        {view.issuer ? <Fact term={labels.issuer} value={view.issuer} /> : null}
        <Fact term={labels.state} value={paperStateLabel(view.state, tr)} />
        {view.issued_on ? (
          <Fact term={labels.issuedOn} value={formatCalendarDate(view.issued_on, locale)} />
        ) : null}
        {view.expires_on ? (
          <Fact term={labels.expiresOn} value={formatCalendarDate(view.expires_on, locale)} />
        ) : null}
      </dl>
      <DocumentNumberReveal
        documentId={view.id}
        masked={maskedDocumentNumber(view.number_last4)}
        labels={appDocumentNumberLabels(tr)}
        reveal={revealDocumentNumberAction}
      />
    </section>
  );
}

/** Renewal cycles, oldest inputs first as the module returns them. */
export function RenewalHistoryCard({
  cycles,
  locale,
  labels,
}: {
  cycles: readonly DocumentRenewalCycle[];
  locale: Locale;
  labels: PaperLabels;
}) {
  return (
    <section className="app-doc-card" data-renewal-history="true">
      <h2 className="app-doc-section-title">{labels.renewalHistory}</h2>
      {cycles.length === 0 ? (
        <p className="app-member-note">{labels.noRenewalsYet}</p>
      ) : (
        <ul className="app-doc-history">
          {cycles.map((cycle) => (
            <li key={cycle.id} className="app-doc-history-row">
              <span>
                {cycle.expires_before
                  ? formatCalendarDate(cycle.expires_before, locale)
                  : "—"}
                {" → "}
                {cycle.expires_after
                  ? formatCalendarDate(cycle.expires_after, locale)
                  : labels.inProgress}
              </span>
              <span className="app-member-note" data-cycle-number={cycle.number_last4 ?? "none"}>
                {labels.number}: {maskedDocumentNumber(cycle.number_last4) ?? labels.noNumber}
              </span>
              <span className="app-member-note">
                {labels.started} {formatCalendarDate(cycle.started_on, locale)}
                {cycle.finished_on
                  ? ` · ${labels.finished} ${formatCalendarDate(cycle.finished_on, locale)}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
