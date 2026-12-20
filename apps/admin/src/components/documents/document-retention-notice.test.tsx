import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DOCUMENT_NUMBER_RETENTION_DAYS } from "@027apps/documents/numbers.js";
import { panelDocumentRetentionLabels } from "@/lib/document-numbers";
import { DocumentRetentionNotice } from "./document-retention-notice";

const NOTICE_KEY =
  "Archived documents lose their full number after {days} days. Only the last four characters are kept.";
const FORBIDDEN = /event|aviso|alert|notific|recordator|reminder/i;

describe("panel document retention notice", () => {
  it("announces the 30-day purge and that only the last four characters remain", () => {
    expect(DOCUMENT_NUMBER_RETENTION_DAYS).toBe(30);
    const labels = panelDocumentRetentionLabels({});
    const html = renderToStaticMarkup(<DocumentRetentionNotice labels={labels} />);

    expect(html).toContain('data-document-retention-notice="true"');
    expect(visibleText(html)).toContain(
      "Archived documents lose their full number after 30 days. Only the last four characters are kept.",
    );
    expect(visibleText(html)).not.toMatch(FORBIDDEN);
  });

  it("uses the panel catalogue translation with the retention constant", () => {
    const labels = panelDocumentRetentionLabels({
      [NOTICE_KEY]:
        "Los documentos archivados pierden su número completo a los {days} días. Solo se conservan los cuatro últimos caracteres.",
    });
    const html = renderToStaticMarkup(<DocumentRetentionNotice labels={labels} />);

    expect(html).toContain(
      "Los documentos archivados pierden su número completo a los 30 días. Solo se conservan los cuatro últimos caracteres.",
    );
  });
});

function visibleText(html: string): string {
  return html.replace(/<[^>]*>/g, " ");
}
