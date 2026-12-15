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
  it("preselects a default model, placeholder-friendly empty key and default pricing", () => {
    const values = initialConnectorFormValues("gemini");

    expect(values).toMatchObject({
      provider: "gemini",
      model: "gemini-2.5-flash",
      apiKey: "",
      monthlyCapEuros: "",
      inputPriceEuros: "0",
      outputPriceEuros: "0",
      maxInputTokens: "32000",
      maxOutputTokens: "8000",
      billingCurrency: "EUR",
    });
  });

  it("converts euros per Mtok and the monthly cap into micros", () => {
    const built = buildCreateConnectorPayload({
      provider: "openai",
      name: "",
      model: "gpt-5",
      apiKey: "sk-test-1234",
      monthlyCapEuros: "20,5",
      inputPriceEuros: "3",
      outputPriceEuros: "15.5",
      maxInputTokens: "40000",
      maxOutputTokens: "5000",
      billingCurrency: "usd",
    });

    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.payload).toEqual({
      name: "OpenAI",
      provider: "openai",
      model: "gpt-5",
      api_key: "sk-test-1234",
      input_price_micros_per_mtok: 3_000_000,
      output_price_micros_per_mtok: 15_500_000,
      monthly_cap_micros: 20_500_000,
      max_input_tokens: 40000,
      max_output_tokens: 5000,
      billing_currency: "USD",
      zero_retention_confirmed: true,
    });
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

  it("rejects malformed prices, tokens and currencies", () => {
    const badPrice = buildCreateConnectorPayload({
      ...initialConnectorFormValues("openai"),
      apiKey: "sk-1234",
      inputPriceEuros: "three",
    });
    expect(badPrice.ok).toBe(false);

    const smallTokens = buildCreateConnectorPayload({
      ...initialConnectorFormValues("openai"),
      apiKey: "sk-1234",
      maxInputTokens: "10",
    });
    expect(smallTokens.ok).toBe(false);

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
      model: "gpt-5",
      apiKeyLast4: "wxyz",
      keyStatus: "ok",
      status: "active",
      statusChangedAt: null,
      lastTestAt: null,
      lastTestOk: null,
      lastTestError: null,
      inputPriceMicrosPerMtok: 3_000_000,
      outputPriceMicrosPerMtok: 15_000_000,
      maxInputTokens: 32000,
      maxOutputTokens: 8000,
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
      model: "gpt-5",
      apiKey: "",
      monthlyCapEuros: "25",
      inputPriceEuros: "3",
      outputPriceEuros: "15",
      maxInputTokens: "32000",
      maxOutputTokens: "8000",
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
