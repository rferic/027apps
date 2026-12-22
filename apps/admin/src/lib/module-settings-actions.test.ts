import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const saveModuleSettingMock = vi.fn();
const revalidatePathMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => revalidatePathMock(path),
}));

vi.mock("@/lib/panel-guard", () => ({
  requirePanel: (role: string) => requirePanelMock(role),
}));

vi.mock("@/lib/panel-modules", () => ({
  saveModuleSetting: (moduleKey: string, settingKey: string, value: unknown) =>
    saveModuleSettingMock(moduleKey, settingKey, value),
}));

import { saveModuleSettingValueAction, saveSettingAction } from "./module-settings-actions";
import { loadModuleManifest } from "./module-manifests";

const CONNECTOR = "00000000-0000-4000-8000-000000000001";
const VALID = {
  primary: {
    connector_id: CONNECTOR,
    model: "gemini-2.5-flash-lite",
    input_price_micros_per_mtok: 75_000,
    output_price_micros_per_mtok: 300_000,
    max_input_tokens: 1_048_576,
    max_output_tokens: 65_536,
  },
  fallbacks: [],
};

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
}

beforeEach(() => {
  requirePanelMock.mockReset();
  requirePanelMock.mockResolvedValue({
    user: { id: "a1", email: "ana@example.com", displayName: "Ana", role: "admin" },
  });
  saveModuleSettingMock.mockReset();
  saveModuleSettingMock.mockResolvedValue({ ok: true });
  revalidatePathMock.mockReset();
});

describe("saveModuleSettingValueAction", () => {
  it("validates and saves the Finanzas AI selection, refreshing the module page", async () => {
    const result = await saveModuleSettingValueAction("finances", "finances.ai", VALID);

    expect(result).toEqual({ status: "ok" });
    expect(requirePanelMock).toHaveBeenCalledWith("admin");
    expect(saveModuleSettingMock).toHaveBeenCalledWith("finances", "finances.ai", VALID);
    expect(revalidatePathMock).toHaveBeenCalledWith("/panel/finances/settings");
  });

  it("refuses to save a selection without explicit prices", async () => {
    const result = await saveModuleSettingValueAction("finances", "finances.ai", {
      ...VALID,
      primary: { ...VALID.primary, input_price_micros_per_mtok: null },
    });

    expect(result).toEqual({ status: "error" });
    expect(saveModuleSettingMock).not.toHaveBeenCalled();
  });

  it("reports a Core save failure without refreshing", async () => {
    saveModuleSettingMock.mockResolvedValue({ ok: false, code: "validation_failed" });

    const result = await saveModuleSettingValueAction("finances", "finances.ai", VALID);

    expect(result).toEqual({ status: "error" });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("dates module settings save from the panel", () => {
  it("saves the maximum reminders setting as an int on the dates module", async () => {
    const state = await saveSettingAction(
      { status: "idle" },
      form({
        moduleKey: "dates",
        settingKey: "dates.max_reminders",
        settingType: "int",
        value: "7",
      }),
    );
    expect(state).toEqual({ status: "ok" });
    expect(saveModuleSettingMock).toHaveBeenCalledWith("dates", "dates.max_reminders", 7);
    expect(revalidatePathMock).toHaveBeenCalledWith("/panel/dates/settings");
  });

  it("saves the default reminder value and unit the manifest declares", async () => {
    await saveSettingAction(
      { status: "idle" },
      form({
        moduleKey: "dates",
        settingKey: "dates.default_reminder_value",
        settingType: "int",
        value: "3",
      }),
    );
    await saveSettingAction(
      { status: "idle" },
      form({
        moduleKey: "dates",
        settingKey: "dates.default_reminder_unit",
        settingType: "string",
        value: "hours",
      }),
    );
    expect(saveModuleSettingMock).toHaveBeenNthCalledWith(
      1,
      "dates",
      "dates.default_reminder_value",
      3,
    );
    expect(saveModuleSettingMock).toHaveBeenNthCalledWith(
      2,
      "dates",
      "dates.default_reminder_unit",
      "hours",
    );

    const manifest = await loadModuleManifest("dates");
    expect(manifest?.settings[0]?.settings.map((setting) => setting.key)).toEqual([
      "default_reminder_value",
      "default_reminder_unit",
      "max_reminders",
    ]);
  });

  it("reports a rejected save instead of a false success", async () => {
    saveModuleSettingMock.mockResolvedValue({ ok: false, code: "validation_failed" });
    const state = await saveSettingAction(
      { status: "idle" },
      form({
        moduleKey: "dates",
        settingKey: "dates.max_reminders",
        settingType: "int",
        value: "99",
      }),
    );
    expect(state).toEqual({ status: "error" });
  });
});
