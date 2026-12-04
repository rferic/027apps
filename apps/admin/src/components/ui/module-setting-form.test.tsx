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
});
