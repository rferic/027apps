/**
 * Pure form logic for the AI connector sheet: seed values, prefill from a
 * stored connector, and turn the euro/token inputs into the micros the Core
 * API accepts. Kept out of the component so the conversions (especially euros
 * to micros) are unit-tested without a browser.
 */

import type { AiConnectorView } from "@027apps/core/ai/connectors.js";
import {
  AI_PROVIDERS,
  aiProviderDefaultModel,
  aiProviderMeta,
  type AiProviderId,
} from "@/lib/ai-providers";

export interface ConnectorFormValues {
  provider: AiProviderId;
  name: string;
  model: string;
  apiKey: string;
  monthlyCapEuros: string;
  inputPriceEuros: string;
  outputPriceEuros: string;
  maxInputTokens: string;
  maxOutputTokens: string;
  billingCurrency: string;
}

export interface CreateConnectorPayload {
  name: string;
  provider: AiProviderId;
  model: string;
  api_key: string;
  input_price_micros_per_mtok: number;
  output_price_micros_per_mtok: number;
  max_input_tokens?: number;
  max_output_tokens?: number;
  monthly_cap_micros?: number | null;
  billing_currency?: string;
  zero_retention_confirmed: true;
}

export interface UpdateConnectorPayload {
  name?: string;
  model?: string;
  api_key?: string;
  input_price_micros_per_mtok?: number;
  output_price_micros_per_mtok?: number;
  max_input_tokens?: number;
  max_output_tokens?: number;
  monthly_cap_micros?: number | null;
  billing_currency?: string;
  archived?: boolean;
}

export type ConnectorPayloadResult<T> =
  | { ok: true; payload: T }
  | { ok: false; errorKey: string };

/** The connector form defaults: the model is preselected, prices start at 0. */
export function initialConnectorFormValues(
  provider: AiProviderId = "openai",
): ConnectorFormValues {
  const meta = aiProviderMeta(provider) ?? AI_PROVIDERS[0]!;
  return {
    provider: meta.id,
    name: "",
    model: meta.defaultModel,
    apiKey: "",
    monthlyCapEuros: "",
    inputPriceEuros: "0",
    outputPriceEuros: "0",
    maxInputTokens: "32000",
    maxOutputTokens: "8000",
    billingCurrency: "EUR",
  };
}

/** Micros → the decimal euro text prefilled in the form. */
export function microsToEuroInput(micros: number): string {
  const euros = micros / 1_000_000;
  if (!Number.isFinite(euros)) return "0";
  if (Number.isInteger(euros)) return String(euros);
  return euros.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

/** "3", "3,5" or "3.500000" into micros; `null` for blank, `NaN` for invalid. */
export function parseEuroInput(raw: string): number | null {
  const normalized = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (normalized === "") return null;
  if (!/^\d+(\.\d{1,6})?$/.test(normalized)) return Number.NaN;
  const micros = Math.round(Number(normalized) * 1_000_000);
  return Number.isSafeInteger(micros) && micros >= 0 ? micros : Number.NaN;
}

function parseTokenLimit(raw: string, min: number): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  if (!/^\d+$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < min) return Number.NaN;
  return value;
}

export function formValuesFromConnector(connector: AiConnectorView): ConnectorFormValues {
  const provider = (aiProviderMeta(connector.provider)?.id ??
    "openai") as AiProviderId;
  return {
    provider,
    name: connector.name,
    model: connector.model,
    apiKey: "",
    monthlyCapEuros:
      connector.monthlyCapMicros === null
        ? ""
        : microsToEuroInput(connector.monthlyCapMicros),
    inputPriceEuros: microsToEuroInput(connector.inputPriceMicrosPerMtok),
    outputPriceEuros: microsToEuroInput(connector.outputPriceMicrosPerMtok),
    maxInputTokens: String(connector.maxInputTokens),
    maxOutputTokens: String(connector.maxOutputTokens),
    billingCurrency: connector.billingCurrency,
  };
}

function parseCommonNumbers(values: ConnectorFormValues):
  | {
      ok: true;
      inputPrice: number | null;
      outputPrice: number | null;
      cap: number | null;
      maxInput: number | null;
      maxOutput: number | null;
    }
  | { ok: false; errorKey: string } {
  const parsed = {
    inputPrice: parseEuroInput(values.inputPriceEuros),
    outputPrice: parseEuroInput(values.outputPriceEuros),
    cap: parseEuroInput(values.monthlyCapEuros),
    maxInput: parseTokenLimit(values.maxInputTokens, 1000),
    maxOutput: parseTokenLimit(values.maxOutputTokens, 100),
  };
  const invalid = Object.values(parsed).some(
    (value) => typeof value === "number" && Number.isNaN(value),
  );
  if (invalid) {
    return { ok: false, errorKey: "Use valid numbers for prices, cap and token limits." };
  }
  return { ok: true, ...parsed };
}

function resolveIdentity(values: ConnectorFormValues, meta: ReturnType<typeof aiProviderMeta> & object):
  | { ok: true; name: string; model: string }
  | { ok: false; errorKey: string } {
  const name = values.name.trim() || meta.label;
  if (name.length > 80) return { ok: false, errorKey: "The display name is too long." };
  const model = values.model.trim() || aiProviderDefaultModel(meta.id);
  if (model.length > 120) return { ok: false, errorKey: "The model name is too long." };
  return { ok: true, name, model };
}

function resolveCurrency(raw: string): { ok: true; currency: string } | { ok: false; errorKey: string } {
  const currency = raw.trim().toUpperCase();
  if (currency === "") return { ok: true, currency: "EUR" };
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { ok: false, errorKey: "Use a three-letter currency code." };
  }
  return { ok: true, currency };
}

function optionalLimit(limit: number | null, key: "max_input_tokens" | "max_output_tokens") {
  if (limit === null) return {};
  return { [key]: limit };
}

function commonFields(values: ConnectorFormValues):
  | { ok: true; fields: Omit<UpdateConnectorPayload, "api_key"> }
  | { ok: false; errorKey: string } {
  const meta = aiProviderMeta(values.provider);
  if (!meta) return { ok: false, errorKey: "Select a provider." };
  const identity = resolveIdentity(values, meta);
  if (!identity.ok) return identity;
  const numbers = parseCommonNumbers(values);
  if (!numbers.ok) return numbers;
  const currency = resolveCurrency(values.billingCurrency);
  if (!currency.ok) return currency;
  return {
    ok: true,
    fields: {
      name: identity.name,
      model: identity.model,
      input_price_micros_per_mtok: numbers.inputPrice ?? 0,
      output_price_micros_per_mtok: numbers.outputPrice ?? 0,
      monthly_cap_micros: numbers.cap,
      billing_currency: currency.currency,
      ...optionalLimit(numbers.maxInput, "max_input_tokens"),
      ...optionalLimit(numbers.maxOutput, "max_output_tokens"),
    },
  };
}

function parseKey(raw: string, mode: "required" | "optional"):
  | { ok: true; apiKey: string | undefined }
  | { ok: false; errorKey: string } {
  const apiKey = raw.trim();
  if (apiKey === "") {
    return mode === "required"
      ? { ok: false, errorKey: "Enter the API key." }
      : { ok: true, apiKey: undefined };
  }
  if (apiKey.length < 4) {
    return { ok: false, errorKey: "The API key must be at least 4 characters." };
  }
  if (apiKey.length > 512) {
    return { ok: false, errorKey: "The API key is too long." };
  }
  return { ok: true, apiKey };
}

export function buildCreateConnectorPayload(
  values: ConnectorFormValues,
): ConnectorPayloadResult<CreateConnectorPayload> {
  const common = commonFields(values);
  if (!common.ok) return common;
  const key = parseKey(values.apiKey, "required");
  if (!key.ok) return key;

  return {
    ok: true,
    payload: {
      ...common.fields,
      name: common.fields.name!,
      model: common.fields.model!,
      provider: values.provider,
      api_key: key.apiKey!,
      input_price_micros_per_mtok: common.fields.input_price_micros_per_mtok!,
      output_price_micros_per_mtok: common.fields.output_price_micros_per_mtok!,
      monthly_cap_micros: common.fields.monthly_cap_micros ?? null,
      billing_currency: common.fields.billing_currency,
      zero_retention_confirmed: true,
    },
  };
}

export function buildUpdateConnectorPayload(
  values: ConnectorFormValues,
): ConnectorPayloadResult<UpdateConnectorPayload> {
  const common = commonFields(values);
  if (!common.ok) return common;
  const key = parseKey(values.apiKey, "optional");
  if (!key.ok) return key;

  return {
    ok: true,
    payload: {
      ...common.fields,
      ...(key.apiKey !== undefined ? { api_key: key.apiKey } : {}),
    },
  };
}
