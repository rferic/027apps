import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DocumentNumberLabels } from "@/lib/document-numbers";
import { DocumentNumberReveal } from "./document-number-reveal";

const LABELS: DocumentNumberLabels = {
  field: "Document number",
  hint: "Stored apart and shown only when you ask.",
  reveal: "Reveal number",
  hide: "Hide number",
  failed: "The number could not be revealed. Try again.",
  empty: "No number",
};

const DOCUMENT = "11111111-1111-4111-8111-111111111111";

describe("PWA DocumentNumberReveal", () => {
  it("shows the masked last four characters and the app reveal button", () => {
    const html = renderToStaticMarkup(
      <DocumentNumberReveal
        documentId={DOCUMENT}
        masked="•••• 678Z"
        labels={LABELS}
        reveal={vi.fn()}
      />,
    );

    expect(html).toContain("•••• 678Z");
    expect(html).toContain("Reveal number");
    expect(html).toContain("app-btn");
    expect(html).not.toContain("12345678Z");
  });

  it("shows no button when the document has no number", () => {
    const html = renderToStaticMarkup(
      <DocumentNumberReveal
        documentId={DOCUMENT}
        masked={null}
        labels={LABELS}
        reveal={vi.fn()}
      />,
    );

    expect(html).toContain("No number");
    expect(html).not.toContain("<button");
  });
});
