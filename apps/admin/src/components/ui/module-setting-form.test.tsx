import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ModuleSettingsForm, type ModuleSettingItem } from "./module-setting-form";

vi.mock("@/lib/module-settings-actions", () => ({
  saveSettingAction: vi.fn(),
}));

const ITEMS: ModuleSettingItem[] = [
  {
    key: "default_power",
    label: "Default power",
    help: "Value a new task gets when the group uses power.",
    isSecret: false,
    type: "int",
    min: 1,
    max: 5,
    step: 1,
    value: "1",
  },
  {
    key: "request_ttl_hours",
    label: "Request validity (hours)",
    help: null,
    isSecret: false,
    type: "int",
    min: 1,
    max: 168,
    step: 1,
    value: "24",
  },
];

const LABELS = { save: "Guardar", saved: "Guardado.", failed: "Error al guardar" };

function render(messages: Record<string, string>): string {
  return renderToStaticMarkup(
    <ModuleSettingsForm
      moduleKey="todo"
      items={ITEMS}
      messages={messages}
      labels={LABELS}
    />,
  );
}

describe("module settings form", () => {
  it("translates the manifest label and help with the panel dictionary", () => {
    const html = render({
      "Default power": "Power por defecto",
      "Value a new task gets when the group uses power.":
        "Valor que recibe una tarea nueva cuando el grupo usa power.",
      "Request validity (hours)": "Validez de la solicitud (horas)",
    });
    expect(html).toContain("Power por defecto");
    expect(html).toContain("Valor que recibe una tarea nueva cuando el grupo usa power.");
    expect(html).toContain("Validez de la solicitud (horas)");
    expect(html).not.toContain("Default power");
    expect(html).not.toContain("Request validity (hours)");
  });

  it("keeps the manifest text when the dictionary has no entry", () => {
    const html = render({});
    expect(html).toContain("Default power");
    expect(html).toContain("Value a new task gets when the group uses power.");
  });

  it("lays the setting blocks in a responsive grid: one column on mobile, two on desktop", () => {
    const html = render({});

    expect(html).toContain("grid-cols-1");
    expect(html).toContain("md:grid-cols-2");
    expect(html.match(/<form /g)).toHaveLength(ITEMS.length);
    for (const item of ITEMS) {
      const id = `module-setting-${item.key}`;
      expect(html).toContain(`for="${id}"`);
      expect(html).toContain(`id="${id}"`);
      expect(html).toContain("Guardar");
    }
    expect(html).toContain('aria-describedby="module-setting-default_power-help"');
    expect(html).toContain('id="module-setting-default_power-help"');
  });

  it("renders a locale setting through the shared select with the centred chevron", () => {
    const html = renderToStaticMarkup(
      <ModuleSettingsForm
        moduleKey="inventory"
        items={[
          {
            key: "inventory.locale",
            label: "Language",
            help: null,
            isSecret: false,
            type: "locale",
            value: "es",
          },
        ]}
        messages={{}}
        labels={LABELS}
      />,
    );

    expect(html).toContain('name="value"');
    expect(html).toContain("appearance-none");
    expect(html).toContain("min-h-11");
    expect(html).toContain("pr-8");
    expect(html).toContain(
      'class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground"',
    );
  });

  it("renders a manifest select setting through the shared select and translates its options", () => {
    const html = renderToStaticMarkup(
      <ModuleSettingsForm
        moduleKey="papers"
        items={[
          {
            key: "papers.default_visibility",
            label: "Default visibility",
            help: "household or private.",
            isSecret: false,
            type: "string",
            control: "select",
            options: [
              { value: "household", label: "Household" },
              { value: "private", label: "Private" },
            ],
            value: "household",
          },
        ]}
        messages={{
          "Default visibility": "Visibilidad por defecto",
          "household or private.": "Hogar o privado.",
          Household: "Hogar",
          Private: "Privado",
        }}
        labels={LABELS}
      />,
    );

    expect(html).toContain("<select");
    expect(html).toContain('name="value"');
    expect(html).toContain("appearance-none");
    expect(html).toContain("min-h-11");
    expect(html).toContain('value="household" selected=""');
    expect(html).toContain(">Hogar</option>");
    expect(html).toContain(">Privado</option>");
    expect(html).toContain("Visibilidad por defecto");
    expect(html).toContain("Hogar o privado.");
    expect(html).not.toContain("Household");
    expect(html).not.toContain("Private");
    expect(html).not.toContain('type="text"');
  });

  it("keeps an unknown stored select value visible instead of showing another option", () => {
    const item = {
      key: "papers.default_visibility",
      label: "Default visibility",
      help: null,
      isSecret: false,
      type: "string",
      control: "select",
      options: [
        { value: "household", label: "Household" },
        { value: "private", label: "Private" },
      ],
      value: "shared",
    };
    const html = renderToStaticMarkup(
      <ModuleSettingsForm
        moduleKey="papers"
        items={[item]}
        messages={{ "Not configured": "Sin configurar" }}
        labels={LABELS}
      />,
    );

    expect(html).toContain('value="shared" selected=""');
    expect(html).toContain(">shared</option>");

    const empty = renderToStaticMarkup(
      <ModuleSettingsForm
        moduleKey="papers"
        items={[{ ...item, value: "" }]}
        messages={{ "Not configured": "Sin configurar" }}
        labels={LABELS}
      />,
    );
    expect(empty).toContain('value="" selected=""');
    expect(empty).toContain(">Sin configurar</option>");
  });

  it("keeps a JSON textarea inside its column without fixed minimums", () => {
    const html = renderToStaticMarkup(
      <ModuleSettingsForm
        moduleKey="inventory"
        items={[
          {
            key: "inventory.long_json",
            label: "Long JSON",
            help: "Arbitrary configuration",
            isSecret: false,
            type: "json",
            value: JSON.stringify({ a: "x".repeat(200) }, null, 2),
          },
        ]}
        messages={{}}
        labels={LABELS}
      />,
    );

    expect(html).toContain("<textarea");
    expect(html).toContain("min-w-0");
    expect(html).toContain("inventory.long_json");
    expect(html).toContain("Arbitrary configuration");
  });
});
