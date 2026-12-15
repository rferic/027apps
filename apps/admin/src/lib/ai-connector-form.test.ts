import { describe, expect, it } from "vitest";
import {
  buildCreateConnectorPayload,
  buildUpdateConnectorPayload,
  formValuesFromConnector,
  initialConnectorFormValues,
  microsToEuroInput,
  parseEuroInput,
} from "./ai-connector-form";

describe("AI connector form values", () => {
  it("starts with no model or pricing fields, a placeholder-friendly empty key and default currency", () => {
    const values = initialConnectorFormValues("gemini");

    expect(values).toMatchObject({
      provider: "gemini",
      name: "",
      apiKey: "",
      monthlyCapEuros: "",
      billingCurrency: "EUR",
    });
    expect(values).not.toHaveProperty("model");
    expect(values).not.toHaveProperty("inputPriceEuros");
    expect(values).not.toHaveProperty("maxInputTokens");
  });

  it("builds a provider-account payload with cap and currency, never a model or prices", () => {
    const built = buildCreateConnectorPayload({
      provider: "openai",
      name: "",
      apiKey: "sk-test-1234",
      monthlyCapEuros: "20,5",
      billingCurrency: "usd",
    });

    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.payload).toEqual({
      name: "OpenAI",
      provider: "openai",
      api_key: "sk-test-1234",
      monthly_cap_micros: 20_500_000,
      billing_currency: "USD",
      zero_retention_confirmed: true,
    });
    for (const key of [
      "model",
      "input_price_micros_per_mtok",
      "output_price_micros_per_mtok",
      "max_input_tokens",
      "max_output_tokens",
    ]) {
      expect(built.payload).not.toHaveProperty(key);
    }
  });

  it("sends a null cap when the field is left empty", () => {
    const built = buildCreateConnectorPayload({
      ...initialConnectorFormValues("opencode_console"),
      apiKey: "oc-1234",
    });

    expect(built.ok).toBe(true);
    if (built.ok) expect(built.payload.monthly_cap_micros).toBeNull();
  });

  it("requires the key on create and at least four characters", () => {
    const empty = buildCreateConnectorPayload({
      ...initialConnectorFormValues("openai"),
      apiKey: "   ",
    });
    expect(empty).toEqual({ ok: false, errorKey: "Enter the API key." });

    const short = buildCreateConnectorPayload({
      ...initialConnectorFormValues("openai"),
      apiKey: "abc",
    });
    expect(short).toEqual({
      ok: false,
      errorKey: "The API key must be at least 4 characters.",
    });
  });

  it("keeps the stored key on edit when the key field is empty", () => {
    const built = buildUpdateConnectorPayload({
      ...initialConnectorFormValues("openai"),
      apiKey: "",
    });

    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.payload).not.toHaveProperty("api_key");
    expect(built.payload).not.toHaveProperty("provider");
    expect(built.payload.monthly_cap_micros).toBeNull();
  });

  it("sends the new key on edit when one is typed", () => {
    const built = buildUpdateConnectorPayload({
      ...initialConnectorFormValues("openai"),
      apiKey: "sk-new-key-9999",
    });

    expect(built.ok).toBe(true);
    if (built.ok) expect(built.payload.api_key).toBe("sk-new-key-9999");
  });

  it("rejects malformed cap and currencies", () => {
    const badCap = buildCreateConnectorPayload({
      ...initialConnectorFormValues("openai"),
      apiKey: "sk-1234",
      monthlyCapEuros: "three",
    });
    expect(badCap.ok).toBe(false);

    const badCurrency = buildCreateConnectorPayload({
      ...initialConnectorFormValues("openai"),
      apiKey: "sk-1234",
      billingCurrency: "EURO",
    });
    expect(badCurrency).toEqual({
      ok: false,
      errorKey: "Use a three-letter currency code.",
    });
  });

  it("prefills an edit form with the stored values and a masked key placeholder", () => {
    const values = formValuesFromConnector({
      id: "00000000-0000-4000-8000-000000000001",
      name: "OpenAI",
      provider: "openai",
      apiKeyLast4: "wxyz",
      keyStatus: "ok",
      status: "active",
      statusChangedAt: null,
      lastTestAt: null,
      lastTestOk: null,
      lastTestError: null,
      monthlyCapMicros: 25_000_000,
      billingCurrency: "EUR",
      zeroRetentionConfirmedAt: null,
      zeroRetentionConfirmedBy: null,
      sortOrder: 0,
      archivedAt: null,
      createdBy: null,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });

    expect(values).toMatchObject({
      provider: "openai",
      name: "OpenAI",
      apiKey: "",
      monthlyCapEuros: "25",
      billingCurrency: "EUR",
    });
  });

  it("formats and parses micros without losing fractions", () => {
    expect(microsToEuroInput(3_000_000)).toBe("3");
    expect(microsToEuroInput(150_000)).toBe("0.15");
    expect(parseEuroInput("")).toBeNull();
    expect(parseEuroInput("0,000001")).toBe(1);
    expect(parseEuroInput("1.2345678")).toBeNaN();
    expect(parseEuroInput("-1")).toBeNaN();
  });
});
