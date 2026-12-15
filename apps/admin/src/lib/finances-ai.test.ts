import { describe, expect, it } from "vitest";
import {
  buildFinancesAiSetting,
  formChoiceFromModelOption,
  formStateFromSetting,
  parseFinancesAiSetting,
  toAiSelection,
  validateFinancesAiSetting,
} from "./finances-ai";

const CONNECTOR = "00000000-0000-4000-8000-000000000001";
const FALLBACK = "00000000-0000-4000-8000-000000000002";

const SETTING = {
  primary: {
    connector_id: CONNECTOR,
    model: "gemini-2.5-flash-lite",
    input_price_micros_per_mtok: 75_000,
    output_price_micros_per_mtok: 300_000,
    max_input_tokens: 1_048_576,
    max_output_tokens: 65_536,
  },
  fallbacks: [
    {
      connector_id: FALLBACK,
      model: "glm-5.3-flash",
      input_price_micros_per_mtok: 100_000,
      output_price_micros_per_mtok: 400_000,
      max_input_tokens: 128_000,
      max_output_tokens: 16_000,
    },
  ],
};

describe("Finanzas AI selection setting", () => {
  it("validates the stored JSON and converts it into the Core gateway selection", () => {
    const parsed = parseFinancesAiSetting(SETTING);
    expect(parsed).toEqual(SETTING);
    expect(toAiSelection(parsed!)).toEqual({
      primary: {
        connectorId: CONNECTOR,
        model: "gemini-2.5-flash-lite",
        inputPriceMicrosPerMtok: 75_000,
        outputPriceMicrosPerMtok: 300_000,
        maxInputTokens: 1_048_576,
        maxOutputTokens: 65_536,
      },
      fallbacks: [
        {
          connectorId: FALLBACK,
          model: "glm-5.3-flash",
          inputPriceMicrosPerMtok: 100_000,
          outputPriceMicrosPerMtok: 400_000,
          maxInputTokens: 128_000,
          maxOutputTokens: 16_000,
        },
      ],
    });
    expect(parseFinancesAiSetting(null)).toBeNull();
    expect(parseFinancesAiSetting("not json")).toBeNull();
  });

  it("never accepts missing prices or invalid token limits", () => {
    const missingPrice = validateFinancesAiSetting({
      ...SETTING,
      primary: { ...SETTING.primary, input_price_micros_per_mtok: null },
    });
    expect(missingPrice).toEqual({
      ok: false,
      errorKey:
        "Enter the input and output prices per million tokens: this model does not publish them.",
    });

    const badLimit = validateFinancesAiSetting({
      ...SETTING,
      primary: { ...SETTING.primary, max_input_tokens: 10 },
    });
    expect(badLimit.ok).toBe(false);

    const badConnector = validateFinancesAiSetting({
      ...SETTING,
      primary: { ...SETTING.primary, connector_id: "nope" },
    });
    expect(badConnector).toEqual({ ok: false, errorKey: "Choose a connector and a model." });

    const emptyModel = validateFinancesAiSetting({
      ...SETTING,
      primary: { ...SETTING.primary, model: " " },
    });
    expect(emptyModel).toEqual({ ok: false, errorKey: "Choose a model." });
  });

  it("round-trips the form state through save/reload and builds the stored value", () => {
    const state = formStateFromSetting(parseFinancesAiSetting(SETTING));
    expect(state.primary).toMatchObject({
      connectorId: CONNECTOR,
      model: "gemini-2.5-flash-lite",
      inputPriceEuros: "0.075",
      outputPriceEuros: "0.3",
      maxInputTokens: "1048576",
      maxOutputTokens: "65536",
    });
    expect(state.fallbacks).toHaveLength(1);

    const built = buildFinancesAiSetting(state);
    expect(built).toEqual({ ok: true, value: SETTING });
  });

  it("auto-fills prices and limits from a model option and leaves unknown prices blank", () => {
    const known = formChoiceFromModelOption(CONNECTOR, {
      model: "gpt-5-nano",
      input_price_micros_per_mtok: 50_000,
      output_price_micros_per_mtok: 400_000,
      max_input_tokens: 400_000,
      max_output_tokens: 128_000,
    });
    expect(known).toMatchObject({
      connectorId: CONNECTOR,
      model: "gpt-5-nano",
      inputPriceEuros: "0.05",
      outputPriceEuros: "0.4",
      maxInputTokens: "400000",
      maxOutputTokens: "128000",
    });

    const unknown = formChoiceFromModelOption(CONNECTOR, { model: "custom/model" });
    expect(unknown.inputPriceEuros).toBe("");
    expect(unknown.outputPriceEuros).toBe("");
    expect(unknown.maxInputTokens).toBe("32000");
    expect(unknown.maxOutputTokens).toBe("8000");

    const blocked = buildFinancesAiSetting({
      primary: unknown,
      fallbacks: [],
    });
    expect(blocked.ok).toBe(false);

    const manual = buildFinancesAiSetting({
      primary: { ...unknown, inputPriceEuros: "0.15", outputPriceEuros: "0.6" },
      fallbacks: [],
    });
    expect(manual.ok).toBe(true);
    if (manual.ok) {
      expect(manual.value.primary).toMatchObject({
        connector_id: CONNECTOR,
        model: "custom/model",
        input_price_micros_per_mtok: 150_000,
        output_price_micros_per_mtok: 600_000,
      });
    }
  });
});
