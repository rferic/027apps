"use server";

import { revalidatePath } from "next/cache";
import { requirePanel } from "@/lib/panel-guard";
import { saveModuleSetting } from "@/lib/panel-modules";
import { FINANCES_AI_SETTING_KEY, validateFinancesAiSetting } from "@/lib/finances-ai";

export type SaveState = { status: "idle" | "ok" | "error" };

function parseValue(type: string, raw: FormDataEntryValue | null): unknown {
  if (type === "bool") return raw === "on";
  if (type === "int") return Number(raw);
  if (type === "json") return JSON.parse(String(raw ?? "null"));
  return String(raw ?? "");
}

/**
 * One setting per action. The Core validates type and range; this only turns
 * the form value into the right JSON type and refreshes the page on success.
 */
export async function saveSettingAction(
  _prev: SaveState,
  formData: FormData,
): Promise<SaveState> {
  await requirePanel("admin");
  const moduleKey = String(formData.get("moduleKey") ?? "");
  const settingKey = String(formData.get("settingKey") ?? "");
  const type = String(formData.get("settingType") ?? "string");
  if (!moduleKey || !settingKey) return { status: "error" };

  let value: unknown;
  try {
    value = parseValue(type, formData.get("value"));
  } catch {
    return { status: "error" };
  }

  const result = await saveModuleSetting(moduleKey, settingKey, value);
  if (!result.ok) return { status: "error" };
  revalidatePath(`/panel/modules/${encodeURIComponent(moduleKey)}/settings`);
  return { status: "ok" };
}

/**
 * Saves an already-structured module setting from a proper client control
 * (the Finanzas AI selection). Validation still lives server-side: a value
 * without prices is refused instead of assumed.
 */
export async function saveModuleSettingValueAction(
  moduleKey: string,
  settingKey: string,
  value: unknown,
): Promise<SaveState> {
  await requirePanel("admin");
  if (!moduleKey || !settingKey) return { status: "error" };

  let next = value;
  if (settingKey === FINANCES_AI_SETTING_KEY) {
    const validated = validateFinancesAiSetting(value);
    if (!validated.ok) return { status: "error" };
    next = validated.value;
  }

  const result = await saveModuleSetting(moduleKey, settingKey, next);
  if (!result.ok) return { status: "error" };
  revalidatePath(`/panel/modules/${encodeURIComponent(moduleKey)}`);
  return { status: "ok" };
}
