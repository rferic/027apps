import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DocumentNumberField } from "./document-number-field";

const LABELS = {
  field: "Document number",
  hint: "Stored apart and shown only when you ask.",
};

describe("PWA DocumentNumberField", () => {
  it("renders the PWA-styled optional number field with its hint and cap", () => {
    const html = renderToStaticMarkup(<DocumentNumberField labels={LABELS} />);

    expect(html).toContain('class="app-field"');
    expect(html).toContain('class="app-input"');
    expect(html).toContain("Document number");
    expect(html).toContain("Stored apart and shown only when you ask.");
    expect(html).toContain('name="number"');
    expect(html).toMatch(/maxlength="40"/i);
  });
});
