import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Select } from "./select";

describe("Select", () => {
  it("renders a native select with the shared control classes and a block-level wrapper", () => {
    const html = renderToStaticMarkup(
      <Select aria-label="Estado" defaultValue="all">
        <option value="all">Todos</option>
      </Select>,
    );

    expect(html).toContain("<select");
    expect(html).toContain('<span class="relative flex min-w-0">');
    expect(html).not.toContain("inline-flex");
    for (const className of [
      "min-h-11",
      "rounded-control",
      "border-border",
      "bg-background",
      "pl-3",
      "pr-8",
      "text-sm",
      "text-foreground",
      "appearance-none",
      "focus-visible:outline-2",
      "focus-visible:outline-accent",
      "disabled:opacity-50",
    ]) {
      expect(html, `missing ${className}`).toContain(className);
    }
    // One consistent 44 px height replaces the conflicting fixed heights.
    expect(html).not.toContain("h-9");
    expect(html).not.toContain("sm:h-10");
    expect(html).not.toContain("min-h-10");
  });

  it("renders a decorative chevron vertically centred on the right", () => {
    const html = renderToStaticMarkup(<Select aria-label="Estado" />);

    expect(html).toContain("<svg");
    expect(html).toContain(
      'class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground"',
    );
    expect(html).toContain('aria-hidden="true"');
  });

  it("renders a decorative leading icon inside the control with matching text padding", () => {
    const html = renderToStaticMarkup(
      <Select
        aria-label="Proveedor"
        leading={<span data-icon="provider" />}
      >
        <option value="openai">OpenAI</option>
      </Select>,
    );

    expect(html).toContain('data-icon="provider"');
    expect(html).toContain(
      'class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground"',
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("pl-10");
    expect(html).not.toContain("pl-3");
  });

  it("hides the chevron for a multiple select", () => {
    const html = renderToStaticMarkup(
      <Select aria-label="Módulos" multiple>
        <option value="a">A</option>
      </Select>,
    );

    expect(html).toContain("multiple");
    expect(html).not.toContain("<svg");
  });

  it("forwards aria attributes and native props", () => {
    const html = renderToStaticMarkup(
      <Select
        aria-label="Rol"
        aria-invalid
        aria-describedby="role-error"
        name="role"
        disabled
        className="w-full"
      />,
    );

    expect(html).toContain('aria-label="Rol"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="role-error"');
    expect(html).toContain('name="role"');
    expect(html).toContain("disabled");
    expect(html).toContain("w-full");
  });
});
