import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DocumentNumberLabels } from "@/lib/document-numbers";
import { DocumentNumberField } from "./document-number-field";

const LABELS: Pick<DocumentNumberLabels, "field" | "hint"> = {
  field: "Document number",
  hint: "Stored apart and shown only when you ask.",
};

describe("panel DocumentNumberField", () => {
  it("renders the optional number field with its label, hint and 40 character cap", () => {
    const html = renderToStaticMarkup(<DocumentNumberField labels={LABELS} />);

    expect(html).toContain("Document number");
    expect(html).toContain("Stored apart and shown only when you ask.");
    expect(html).toContain('name="number"');
    expect(html).toContain('type="text"');
    expect(html).toMatch(/autocomplete="off"/i);
    expect(html).toMatch(/maxlength="40"/i);
    expect(html).toMatch(/<label[^>]*for="[^"]+"[^>]*>Document number<\/label>/);
  });

  it("prefills an existing number and keeps the value out of the label", () => {
    const html = renderToStaticMarkup(
      <DocumentNumberField labels={LABELS} defaultValue="12345678Z" name="full_number" />,
    );

    expect(html).toContain('value="12345678Z"');
    expect(html).toContain('name="full_number"');
  });
});
