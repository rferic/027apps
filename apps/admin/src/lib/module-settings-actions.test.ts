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

import { saveSettingAction } from "./module-settings-actions";
import { loadModuleManifest } from "./module-manifests";

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  requirePanelMock.mockResolvedValue({
    user: { id: "a1", email: "ana@example.com", displayName: "Ana", role: "admin" },
  });
  saveModuleSettingMock.mockResolvedValue({ ok: true });
});

describe("events module settings save from the panel", () => {
  it("saves the maximum reminders setting as an int on the events module", async () => {
    const state = await saveSettingAction(
      { status: "idle" },
      form({
        moduleKey: "events",
        settingKey: "events.max_reminders",
        settingType: "int",
        value: "7",
      }),
    );
    expect(state).toEqual({ status: "ok" });
    expect(saveModuleSettingMock).toHaveBeenCalledWith("events", "events.max_reminders", 7);
    expect(revalidatePathMock).toHaveBeenCalledWith("/panel/modules/events/settings");
  });

  it("saves the default reminder value and unit the manifest declares", async () => {
    await saveSettingAction(
      { status: "idle" },
      form({
        moduleKey: "events",
        settingKey: "events.default_reminder_value",
        settingType: "int",
        value: "3",
      }),
    );
    await saveSettingAction(
      { status: "idle" },
      form({
        moduleKey: "events",
        settingKey: "events.default_reminder_unit",
        settingType: "string",
        value: "hours",
      }),
    );
    expect(saveModuleSettingMock).toHaveBeenNthCalledWith(
      1,
      "events",
      "events.default_reminder_value",
      3,
    );
    expect(saveModuleSettingMock).toHaveBeenNthCalledWith(
      2,
      "events",
      "events.default_reminder_unit",
      "hours",
    );

    const manifest = await loadModuleManifest("events");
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
        moduleKey: "events",
        settingKey: "events.max_reminders",
        settingType: "int",
        value: "99",
      }),
    );
    expect(state).toEqual({ status: "error" });
  });
});
