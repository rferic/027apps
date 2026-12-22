import type { DocumentRetentionLabels } from "@/lib/document-numbers";

/**
 * Retention notice for the panel document detail: the full number of an
 * archived document is purged after 30 days and only `number_last4` stays
 * (spec 2026-12-14 §8.2). Panel-only: the PWA and Android surfaces do not
 * carry it.
 */
export function DocumentRetentionNotice({ labels }: { labels: DocumentRetentionLabels }) {
  return (
    <p
      data-document-retention-notice="true"
      className="text-xs text-muted-foreground"
    >
      {labels.notice}
    </p>
  );
}
