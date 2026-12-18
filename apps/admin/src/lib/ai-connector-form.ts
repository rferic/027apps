/**
 * Pure form logic for the AI connector sheet: seed values, prefill from a
 * stored connector, and turn the euro/token inputs into the micros the Core
 * API accepts. Kept out of the component so the conversions (especially euros
 * to micros) are unit-tested without a browser.
 *
 * A connector is only the provider account: provider, name, key, monthly cap
 * and billing currency. The model, prices and token budgets live in the module
 * AI selection (for example Finanzas settings).
 */

import type { AiConnectorView } from "@027apps/core/ai/connectors.js";
import {
  AI_PROVIDERS,
  aiProviderMeta,
  type AiProviderId,
} from "@/lib/ai-providers";

export interface ConnectorFormValues {
  provider: AiProviderId;
  name: string;
  apiKey: string;
  monthlyCapEuros: string;
  billingCurrency: string;
}

export interface CreateConnectorPayload {
  name: string;
  provider: AiProviderId;
  api_key: string;
  monthly_cap_micros?: number | null;
  billing_currency?: string;
  zero_retention_confirmed: true;
}

export interface UpdateConnectorPayload {
  name?: string;
  api_key?: string;
  monthly_cap_micros?: number | null;
  billing_currency?: string;
  archived?: boolean;
}

export type ConnectorPayloadResult<T> =
  | { ok: true; payload: T }
  | { ok: false; errorKey: string };

/** The connector form defaults: no model, no prices; cap starts empty. */
export function initialConnectorFormValues(
  provider: AiProviderId = "openai",
): ConnectorFormValues {
  const meta = aiProviderMeta(provider) ?? AI_PROVIDERS[0]!;
  return {
    provider: meta.id,
    name: "",
    apiKey: "",
    monthlyCapEuros: "",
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

export function formValuesFromConnector(connector: AiConnectorView): ConnectorFormValues {
  const provider = (aiProviderMeta(connector.provider)?.id ??
    "openai") as AiProviderId;
  return {
    provider,
    name: connector.name,
    apiKey: "",
    monthlyCapEuros:
      connector.monthlyCapMicros === null
        ? ""
        : microsToEuroInput(connector.monthlyCapMicros),
    billingCurrency: connector.billingCurrency,
  };
}

function resolveIdentity(
  values: ConnectorFormValues,
  meta: ReturnType<typeof aiProviderMeta> & object,
): { ok: true; name: string } | { ok: false; errorKey: string } {
  const name = values.name.trim() || meta.label;
  if (name.length > 80) return { ok: false, errorKey: "The display name is too long." };
  return { ok: true, name };
}

function resolveCurrency(raw: string): { ok: true; currency: string } | { ok: false; errorKey: string } {
  const currency = raw.trim().toUpperCase();
  if (currency === "") return { ok: true, currency: "EUR" };
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { ok: false, errorKey: "Use a three-letter currency code." };
  }
  return { ok: true, currency };
}

function commonFields(values: ConnectorFormValues):
  | { ok: true; fields: Omit<UpdateConnectorPayload, "api_key"> }
  | { ok: false; errorKey: string } {
  const meta = aiProviderMeta(values.provider);
  if (!meta) return { ok: false, errorKey: "Select a provider." };
  const identity = resolveIdentity(values, meta);
  if (!identity.ok) return identity;
  const cap = parseEuroInput(values.monthlyCapEuros);
  if (typeof cap === "number" && Number.isNaN(cap)) {
    return { ok: false, errorKey: "Use valid numbers for prices, cap and token limits." };
  }
  const currency = resolveCurrency(values.billingCurrency);
  if (!currency.ok) return currency;
  return {
    ok: true,
    fields: {
      name: identity.name,
      monthly_cap_micros: cap,
      billing_currency: currency.currency,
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
      provider: values.provider,
      api_key: key.apiKey!,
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
