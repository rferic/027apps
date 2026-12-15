/**
 * Shared shape, validation and conversion of the Finanzas AI selection setting.
 *
 * The connector credential lives in the Core (`public.ai_connectors`), but the
 * model — and its prices and token budgets — is chosen by the module. Finanzas
 * stores it as JSON in `finances.ai`:
 *
 * {
 *   primary: { connector_id, model, input_price_micros_per_mtok,
 *              output_price_micros_per_mtok, max_input_tokens, max_output_tokens },
 *   fallbacks: [ ...same shape ]
 * }
 *
 * Pure functions so the panel client, the server action and the extraction
 * route share exactly the same validation. A choice without prices is never
 * accepted: an unknown price must be entered explicitly, never assumed.
 */

import type { AiSelection, AiModelSelection } from "@027apps/core/ai/gateway.js";

export const FINANCES_AI_SETTING_KEY = "finances.ai";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface FinancesAiChoice {
  connector_id: string;
  model: string;
  input_price_micros_per_mtok: number;
  output_price_micros_per_mtok: number;
  max_input_tokens: number;
  max_output_tokens: number;
}

export interface FinancesAiSetting {
  primary: FinancesAiChoice;
  fallbacks: FinancesAiChoice[];
}

export type FinancesAiValidation =
  | { ok: true; value: FinancesAiSetting }
  | { ok: false; errorKey: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function validMaxTokens(value: unknown, min: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min;
}

function choiceIdentity(
  value: Record<string, unknown>,
  label: "primary" | "fallback",
): { ok: true; connectorId: string; model: string } | { ok: false; errorKey: string } {
  const connectorId = typeof value.connector_id === "string" ? value.connector_id.trim() : "";
  if (!UUID.test(connectorId)) {
    return { ok: false, errorKey: "Choose a connector and a model." };
  }
  const model = typeof value.model === "string" ? value.model.trim() : "";
  if (model === "" || model.length > 120) {
    return {
      ok: false,
      errorKey: label === "primary" ? "Choose a model." : "Choose a model for the fallback.",
    };
  }
  return { ok: true, connectorId, model };
}

function choiceNumbers(
  value: Record<string, unknown>,
): { ok: true; inputPrice: number; outputPrice: number; maxInput: number; maxOutput: number } | { ok: false; errorKey: string } {
  const inputPrice = value.input_price_micros_per_mtok;
  const outputPrice = value.output_price_micros_per_mtok;
  if (!validPrice(inputPrice) || !validPrice(outputPrice)) {
    return {
      ok: false,
      errorKey:
        "Enter the input and output prices per million tokens: this model does not publish them.",
    };
  }
  const maxInput = value.max_input_tokens;
  const maxOutput = value.max_output_tokens;
  if (!validMaxTokens(maxInput, 1000) || !validMaxTokens(maxOutput, 100)) {
    return {
      ok: false,
      errorKey: "Use valid input (>= 1000) and output (>= 100) token limits.",
    };
  }
  return { ok: true, inputPrice, outputPrice, maxInput, maxOutput };
}

function validateChoice(
  value: unknown,
  label: "primary" | "fallback",
): { ok: true; value: FinancesAiChoice } | { ok: false; errorKey: string } {
  if (!isRecord(value)) {
    return { ok: false, errorKey: "Choose a connector and a model." };
  }
  const identity = choiceIdentity(value, label);
  if (!identity.ok) return identity;
  const numbers = choiceNumbers(value);
  if (!numbers.ok) return numbers;
  return {
    ok: true,
    value: {
      connector_id: identity.connectorId,
      model: identity.model,
      input_price_micros_per_mtok: numbers.inputPrice,
      output_price_micros_per_mtok: numbers.outputPrice,
      max_input_tokens: numbers.maxInput,
      max_output_tokens: numbers.maxOutput,
    },
  };
}

/** Strict validation used before saving and when reading the setting for a call. */
export function validateFinancesAiSetting(value: unknown): FinancesAiValidation {
  if (!isRecord(value)) {
    return { ok: false, errorKey: "Choose a connector and a model." };
  }
  const primary = validateChoice(value.primary, "primary");
  if (!primary.ok) return primary;
  const rawFallbacks = value.fallbacks ?? [];
  if (!Array.isArray(rawFallbacks)) {
    return { ok: false, errorKey: "Choose a connector and a model." };
  }
  const fallbacks: FinancesAiChoice[] = [];
  for (const entry of rawFallbacks) {
    const fallback = validateChoice(entry, "fallback");
    if (!fallback.ok) return fallback;
    fallbacks.push(fallback.value);
  }
  return { ok: true, value: { primary: primary.value, fallbacks } };
}

/** Reads a stored setting: `null` means not configured or malformed. */
export function parseFinancesAiSetting(value: unknown): FinancesAiSetting | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  const parsed = validateFinancesAiSetting(value);
  return parsed.ok ? parsed.value : null;
}

export function toAiSelection(setting: FinancesAiSetting): AiSelection {
  const map = (choice: FinancesAiChoice): AiModelSelection => ({
    connectorId: choice.connector_id,
    model: choice.model,
    inputPriceMicrosPerMtok: choice.input_price_micros_per_mtok,
    outputPriceMicrosPerMtok: choice.output_price_micros_per_mtok,
    maxInputTokens: choice.max_input_tokens,
    maxOutputTokens: choice.max_output_tokens,
  });
  return {
    primary: map(setting.primary),
    fallbacks: setting.fallbacks.map(map),
  };
}

export type FinancesAiFormChoice = {
  connectorId: string;
  model: string;
  inputPriceEuros: string;
  outputPriceEuros: string;
  maxInputTokens: string;
  maxOutputTokens: string;
};

export interface FinancesAiFormState {
  primary: FinancesAiFormChoice;
  fallbacks: FinancesAiFormChoice[];
}

export const DEFAULT_MAX_INPUT_TOKENS = 32000;
export const DEFAULT_MAX_OUTPUT_TOKENS = 8000;

function formatEuro(micros: number): string {
  const euros = micros / 1_000_000;
  if (!Number.isFinite(euros)) return "";
  if (Number.isInteger(euros)) return String(euros);
  return euros.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

export function emptyFormChoice(): FinancesAiFormChoice {
  return {
    connectorId: "",
    model: "",
    inputPriceEuros: "",
    outputPriceEuros: "",
    maxInputTokens: String(DEFAULT_MAX_INPUT_TOKENS),
    maxOutputTokens: String(DEFAULT_MAX_OUTPUT_TOKENS),
  };
}

function formChoiceFromSetting(choice: FinancesAiChoice): FinancesAiFormChoice {
  return {
    connectorId: choice.connector_id,
    model: choice.model,
    inputPriceEuros: formatEuro(choice.input_price_micros_per_mtok),
    outputPriceEuros: formatEuro(choice.output_price_micros_per_mtok),
    maxInputTokens: String(choice.max_input_tokens),
    maxOutputTokens: String(choice.max_output_tokens),
  };
}

export function formStateFromSetting(setting: FinancesAiSetting | null): FinancesAiFormState {
  if (!setting) return { primary: emptyFormChoice(), fallbacks: [] };
  return {
    primary: formChoiceFromSetting(setting.primary),
    fallbacks: setting.fallbacks.map(formChoiceFromSetting),
  };
}

function parsePrice(raw: string): number | null {
  const normalized = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (normalized === "") return null;
  if (!/^\d+(\.\d{1,6})?$/.test(normalized)) return Number.NaN;
  const micros = Math.round(Number(normalized) * 1_000_000);
  return Number.isSafeInteger(micros) && micros >= 0 ? micros : Number.NaN;
}

function parseLimit(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

function formChoiceToChoice(choice: FinancesAiFormChoice): unknown {
  const inputPrice = parsePrice(choice.inputPriceEuros);
  const outputPrice = parsePrice(choice.outputPriceEuros);
  return {
    connector_id: choice.connectorId.trim(),
    model: choice.model.trim(),
    input_price_micros_per_mtok: inputPrice,
    output_price_micros_per_mtok: outputPrice,
    max_input_tokens: parseLimit(choice.maxInputTokens),
    max_output_tokens: parseLimit(choice.maxOutputTokens),
  };
}

/** Turns the form texts into the validated stored JSON (or an error key). */
export function buildFinancesAiSetting(
  state: FinancesAiFormState,
): FinancesAiValidation {
  return validateFinancesAiSetting({
    primary: formChoiceToChoice(state.primary),
    fallbacks: state.fallbacks.map(formChoiceToChoice),
  });
}

/** Prices and limits auto-filled from a model option (blank prices if unknown). */
export function formChoiceFromModelOption(
  connectorId: string,
  option: {
    model: string;
    input_price_micros_per_mtok?: number;
    output_price_micros_per_mtok?: number;
    max_input_tokens?: number;
    max_output_tokens?: number;
  },
): FinancesAiFormChoice {
  return {
    connectorId,
    model: option.model,
    inputPriceEuros:
      option.input_price_micros_per_mtok === undefined
        ? ""
        : formatEuro(option.input_price_micros_per_mtok),
    outputPriceEuros:
      option.output_price_micros_per_mtok === undefined
        ? ""
        : formatEuro(option.output_price_micros_per_mtok),
    maxInputTokens: String(option.max_input_tokens ?? DEFAULT_MAX_INPUT_TOKENS),
    maxOutputTokens: String(option.max_output_tokens ?? DEFAULT_MAX_OUTPUT_TOKENS),
  };
}
