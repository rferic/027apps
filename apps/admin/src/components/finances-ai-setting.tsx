"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import type { AiModelOption } from "@027apps/core/ai/models.js";
import type { AiConnectorStatus, AiKeyStatus } from "@027apps/core/ai/connectors.js";
import {
  buildFinancesAiSetting,
  emptyFormChoice,
  formChoiceFromModelOption,
  formStateFromSetting,
  parseFinancesAiSetting,
  type FinancesAiFormChoice,
  type FinancesAiFormState,
} from "@/lib/finances-ai";
import { saveModuleSettingValueAction, type SaveState } from "@/lib/module-settings-actions";
import { aiProviderLabel } from "@/lib/ai-providers";
import { loadAiConnectorModels } from "@/lib/ai-connector-mutations";
import { AiProviderLogo } from "@/components/ai-provider-logo";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { ActionRow } from "@/components/ui/action-dock";

export interface FinancesAiConnectorChoice {
  id: string;
  name: string;
  provider: string;
  status: AiConnectorStatus;
  keyStatus: AiKeyStatus;
}

const INPUT_CLASS =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

interface LoadedModels {
  connectorId: string;
  models: AiModelOption[];
  failed: boolean;
  source: "provider" | "curated" | null;
}

// Top-level presentation component; the conditional branches are its layout.
// eslint-disable-next-line complexity
function ModelChoiceEditor({
  label,
  choice,
  connectors,
  messages,
  onChange,
  onRemove,
  onMoveUp,
  onMoveDown,
}: {
  label: string;
  choice: FinancesAiFormChoice;
  connectors: FinancesAiConnectorChoice[];
  messages: TranslationMap;
  onChange: (next: FinancesAiFormChoice) => void;
  onRemove?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const [loaded, setLoaded] = useState<LoadedModels>({
    connectorId: "",
    models: [],
    failed: false,
    source: null,
  });
  const [customMode, setCustomMode] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const connectorId = choice.connectorId;
    if (connectorId === "") return;
    void loadAiConnectorModels(connectorId)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setLoaded({ connectorId, models: [], failed: true, source: null });
          return;
        }
        setLoaded({
          connectorId,
          models: result.catalog.models,
          failed: false,
          source: result.catalog.source,
        });
        if (choice.model === "" && result.catalog.models.length > 0) {
          const preferred =
            result.catalog.models.find((option) => option.recommended) ??
            result.catalog.models[0]!;
          onChange(formChoiceFromModelOption(connectorId, preferred));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({ connectorId, models: [], failed: true, source: null });
        }
      });
    return () => {
      cancelled = true;
    };
    // Reload only when the connector changes; the current choice is read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choice.connectorId]);

  const hasLoaded = loaded.connectorId === choice.connectorId;
  const models = hasLoaded ? loaded.models : [];
  const loadFailed = hasLoaded && loaded.failed;
  const source = hasLoaded ? loaded.source : null;
  const loading = choice.connectorId !== "" && !hasLoaded;

  const provider =
    connectors.find((connector) => connector.id === choice.connectorId)?.provider ?? "";
  const providerLogo = <AiProviderLogo provider={provider} className="h-5 w-5" />;

  const knownModel = models.some((option) => option.model === choice.model);
  const selectedOption = models.find((option) => option.model === choice.model);
  const selectValue =
    customMode || (choice.model !== "" && !knownModel && !loading)
      ? "__custom__"
      : choice.model;
  const needsManualPrice =
    customMode ||
    (choice.model !== "" &&
      (!selectedOption ||
        selectedOption.input_price_micros_per_mtok === undefined ||
        selectedOption.output_price_micros_per_mtok === undefined));

  function chooseConnector(connectorId: string) {
    setCustomMode(false);
    onChange({ ...emptyFormChoice(), connectorId });
  }

  function chooseModel(value: string) {
    if (value === "__custom__") {
      setCustomMode(true);
      onChange({ ...choice, model: "", inputPriceEuros: "", outputPriceEuros: "" });
      return;
    }
    setCustomMode(false);
    const option = models.find((entry) => entry.model === value);
    if (!option) {
      onChange({ ...choice, model: value });
      return;
    }
    onChange(formChoiceFromModelOption(choice.connectorId, option));
  }

  return (
    <div className="flex flex-col gap-3 rounded-card border border-border bg-background p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold">{label}</h3>
        {onRemove || onMoveUp || onMoveDown ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {onMoveUp ? (
              <button
                type="button"
                onClick={onMoveUp}
                className="min-h-11 rounded-control border border-border px-2 text-xs font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-accent"
              >
                {t("Move up", messages)}
              </button>
            ) : null}
            {onMoveDown ? (
              <button
                type="button"
                onClick={onMoveDown}
                className="min-h-11 rounded-control border border-border px-2 text-xs font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-accent"
              >
                {t("Move down", messages)}
              </button>
            ) : null}
            {onRemove ? (
              <button
                type="button"
                onClick={onRemove}
                className="min-h-11 rounded-control border border-destructive/40 px-2 text-xs font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-accent"
              >
                {t("Remove", messages)}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("Connector", messages)}
          <Select
            value={choice.connectorId}
            onChange={(event) => chooseConnector(event.target.value)}
            leading={providerLogo}
          >
            <option value="">{t("Choose a connector", messages)}</option>
            {connectors.map((connector) => (
              <option key={connector.id} value={connector.id}>
                {connector.name} · {aiProviderLabel(connector.provider)}
              </option>
            ))}
          </Select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("Model", messages)}
          <Select
            value={selectValue}
            disabled={choice.connectorId === "" || loading}
            onChange={(event) => chooseModel(event.target.value)}
            leading={providerLogo}
          >
            <option value="">{loading ? t("Loading models…", messages) : t("Choose a model", messages)}</option>
            {models.map((option) => (
              <option key={option.model} value={option.model}>
                {option.recommended
                  ? `${t("Recommended", messages)} · ${option.label ?? option.model}`
                  : (option.label ?? option.model)}
              </option>
            ))}
            <option value="__custom__">{t("Other model…", messages)}</option>
          </Select>
        </label>
      </div>

      {customMode || (choice.model !== "" && !knownModel && !loading) ? (
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("Model identifier", messages)}
          <input
            type="text"
            maxLength={120}
            autoComplete="off"
            value={choice.model}
            onChange={(event) => onChange({ ...choice, model: event.target.value })}
            className={cn(INPUT_CLASS, "font-mono text-xs")}
          />
        </label>
      ) : null}

      {loading ? (
        <p className="text-xs text-muted-foreground">{t("Loading models…", messages)}</p>
      ) : null}
      {loadFailed ? (
        <p role="status" className="text-xs text-muted-foreground">
          {t(
            "Couldn't load models from the provider. You can still enter a model and its prices manually.",
            messages,
          )}
        </p>
      ) : null}
      {!loading && source === "curated" && !loadFailed ? (
        <p className="text-xs text-muted-foreground">
          {t("Showing the built-in model list for this provider.", messages)}
        </p>
      ) : null}
      {needsManualPrice ? (
        <p role="status" className="rounded-control border-l-2 border-accent bg-muted px-3 py-2 text-xs text-muted-foreground">
          {t(
            "No price is known for this model. Enter the input and output prices under Advanced options before saving.",
            messages,
          )}
        </p>
      ) : null}

      <details
        key={needsManualPrice ? "advanced-open" : "advanced-closed"}
        open={needsManualPrice}
        className="rounded-card border border-border bg-surface p-3"
      >
        <summary className="cursor-pointer text-xs font-semibold">
          {t("Advanced options", messages)}
        </summary>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("Prices are per million tokens, in the connector billing currency.", messages)}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {t("Input price (€/Mtok)", messages)}
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={choice.inputPriceEuros}
              onChange={(event) => onChange({ ...choice, inputPriceEuros: event.target.value })}
              className={INPUT_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {t("Output price (€/Mtok)", messages)}
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={choice.outputPriceEuros}
              onChange={(event) => onChange({ ...choice, outputPriceEuros: event.target.value })}
              className={INPUT_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {t("Max input tokens", messages)}
            <input
              type="number"
              min={1000}
              step={1}
              inputMode="numeric"
              value={choice.maxInputTokens}
              onChange={(event) => onChange({ ...choice, maxInputTokens: event.target.value })}
              className={INPUT_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {t("Max output tokens", messages)}
            <input
              type="number"
              min={100}
              step={1}
              inputMode="numeric"
              value={choice.maxOutputTokens}
              onChange={(event) => onChange({ ...choice, maxOutputTokens: event.target.value })}
              className={INPUT_CLASS}
            />
          </label>
        </div>
      </details>
    </div>
  );
}

/**
 * Proper Finanzas module control for `finances.ai`: pick the connector, then
 * the model loaded from the provider through that connector (with the curated
 * fallback), auto-fill prices/limits and allow ordered fallbacks. Rendered
 * inside the standard module settings page, never as a separate page.
 */
export function FinancesAiSetting({
  moduleKey,
  settingKey,
  initialValue,
  connectors,
  label,
  help,
  messages,
}: {
  moduleKey: string;
  settingKey: string;
  initialValue: string;
  connectors: FinancesAiConnectorChoice[];
  label: string;
  help: string | null;
  messages: TranslationMap;
}) {
  const [state, setState] = useState<FinancesAiFormState>(() => {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(initialValue);
    } catch {
      parsed = null;
    }
    return formStateFromSetting(parseFinancesAiSetting(parsed));
  });
  const [saveState, setSaveState] = useState<SaveState>({ status: "idle" });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function updatePrimary(next: FinancesAiFormChoice) {
    setSavedIdle();
    setState((prev) => ({ ...prev, primary: next }));
  }

  function updateFallback(index: number, next: FinancesAiFormChoice) {
    setSavedIdle();
    setState((prev) => ({
      ...prev,
      fallbacks: prev.fallbacks.map((entry, entryIndex) =>
        entryIndex === index ? next : entry,
      ),
    }));
  }

  function addFallback() {
    setSavedIdle();
    setState((prev) => ({ ...prev, fallbacks: [...prev.fallbacks, emptyFormChoice()] }));
  }

  function removeFallback(index: number) {
    setSavedIdle();
    setState((prev) => ({
      ...prev,
      fallbacks: prev.fallbacks.filter((_, entryIndex) => entryIndex !== index),
    }));
  }

  function moveFallback(index: number, direction: -1 | 1) {
    setSavedIdle();
    setState((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.fallbacks.length) return prev;
      const next = [...prev.fallbacks];
      const [entry] = next.splice(index, 1);
      next.splice(target, 0, entry!);
      return { ...prev, fallbacks: next };
    });
  }

  function setSavedIdle() {
    setSaveState({ status: "idle" });
    setFormError(null);
  }

  async function save() {
    setFormError(null);
    setSaveState({ status: "idle" });
    const built = buildFinancesAiSetting(state);
    if (!built.ok) {
      setFormError(built.errorKey);
      setSaveState({ status: "error" });
      return;
    }
    setSaving(true);
    const result = await saveModuleSettingValueAction(moduleKey, settingKey, built.value);
    setSaving(false);
    setSaveState(result);
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-card border border-border p-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-semibold">{t(label, messages)}</span>
        <code className="break-words font-mono text-[11px] text-muted-foreground">{settingKey}</code>
        {help ? <span className="text-xs text-muted-foreground">{t(help, messages)}</span> : null}
      </div>

      {connectors.length === 0 ? (
        <p className="rounded-card border border-border bg-muted p-3 text-xs text-muted-foreground">
          {t("No connectors yet. Create one in Settings → AI first.", messages)}
        </p>
      ) : null}

      <ModelChoiceEditor
        label={t("Primary connector and model", messages)}
        choice={state.primary}
        connectors={connectors}
        messages={messages}
        onChange={updatePrimary}
      />

      {state.fallbacks.map((choice, index) => (
        <ModelChoiceEditor
          key={index}
          label={t("Fallback {number}", messages, { number: index + 1 })}
          choice={choice}
          connectors={connectors}
          messages={messages}
          onChange={(next) => updateFallback(index, next)}
          onRemove={() => removeFallback(index)}
          onMoveUp={index > 0 ? () => moveFallback(index, -1) : undefined}
          onMoveDown={
            index < state.fallbacks.length - 1 ? () => moveFallback(index, 1) : undefined
          }
        />
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={addFallback}
          className="min-h-11 rounded-control border border-border px-3 text-xs font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-accent"
        >
          {t("Add fallback", messages)}
        </button>
        <Link
          href="/panel/settings/ai"
          className="text-xs font-semibold text-accent underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {t("Create or manage connectors in Settings → AI", messages)}
        </Link>
      </div>

      <ActionRow>
        {saveState.status === "ok" ? (
          <p role="status" className="text-xs text-success">
            {t("Changes saved.", messages)}
          </p>
        ) : null}
        {formError ? (
          <p role="alert" className="text-xs font-semibold text-destructive">
            {t(formError, messages)}
          </p>
        ) : saveState.status === "error" ? (
          <p role="alert" className="text-xs text-destructive">
            {t("Save failed", messages)}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="min-h-11 rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent"
        >
          {saving ? t("Saving…", messages) : t("Save changes", messages)}
        </button>
      </ActionRow>
    </div>
  );
}
