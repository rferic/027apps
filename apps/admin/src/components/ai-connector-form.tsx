"use client";

import { useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import type { AiConnectorView } from "@027apps/core/ai/connectors.js";
import { AiConnectGuideButton } from "@/components/ai-connect-guide";
import { AiProviderLogo } from "@/components/ai-provider-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormAlert, FormField, inputClass } from "@/components/ui/form";
import {
  buildCreateConnectorPayload,
  buildUpdateConnectorPayload,
  formValuesFromConnector,
  initialConnectorFormValues,
  type ConnectorFormValues,
} from "@/lib/ai-connector-form";
import {
  createAiConnector,
  updateAiConnector,
} from "@/lib/ai-connector-mutations";
import {
  AI_PROVIDERS,
  aiProviderDefaultModel,
  aiProviderMeta,
  type AiProviderId,
} from "@/lib/ai-providers";
import { cn } from "@/lib/cn";
import type { MutationFailure } from "@/lib/mutation-result";

export interface ConnectorFormProps {
  mode: "create" | "edit";
  connector?: AiConnectorView;
  messages: TranslationMap;
  onCancel: () => void;
  onSaved: (connector: AiConnectorView) => void;
}

function ProviderCards({
  value,
  onChange,
  messages,
}: {
  value: AiProviderId;
  onChange: (provider: AiProviderId) => void;
  messages: TranslationMap;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-xs font-semibold">{t("Provider", messages)}</legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {AI_PROVIDERS.map((provider) => {
          const selected = provider.id === value;
          return (
            <label
              key={provider.id}
              className={cn(
                "flex min-h-11 cursor-pointer items-start gap-2.5 rounded-card border p-3 text-left transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent",
                selected
                  ? "border-accent bg-primary/10"
                  : "border-border bg-background hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name="provider"
                value={provider.id}
                checked={selected}
                onChange={() => onChange(provider.id)}
                className="sr-only"
              />
              <AiProviderLogo provider={provider.id} className="mt-0.5 h-6 w-6 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{provider.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {t(provider.descriptionKey, messages)}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function KeyField({
  values,
  mode,
  connector,
  meta,
  showKey,
  onToggleShow,
  update,
  messages,
}: {
  values: ConnectorFormValues;
  mode: "create" | "edit";
  connector?: AiConnectorView;
  meta: (typeof AI_PROVIDERS)[number];
  showKey: boolean;
  onToggleShow: () => void;
  update: <K extends keyof ConnectorFormValues>(key: K, value: ConnectorFormValues[K]) => void;
  messages: TranslationMap;
}) {
  const editHint = connector
    ? t("Leave empty to keep the current key (····{last4}).", messages, {
        last4: connector.apiKeyLast4,
      })
    : undefined;
  const placeholder =
    mode === "create"
      ? meta.keyPlaceholder
      : `····${connector?.apiKeyLast4 ?? ""}`;
  return (
    <>
      <FormField
        id="ai-connector-key"
        label={t("API key", messages)}
        hint={mode === "edit" ? editHint : undefined}
      >
        <div className="flex items-center gap-2">
          <input
            id="ai-connector-key"
            name="api_key"
            type={showKey ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            required={mode === "create"}
            value={values.apiKey}
            onChange={(event) => update("apiKey", event.target.value)}
            placeholder={placeholder}
            className={cn(inputClass, "min-w-0 flex-1 font-mono")}
          />
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            aria-pressed={showKey}
            onClick={onToggleShow}
          >
            {showKey ? t("Hide", messages) : t("Show", messages)}
          </Button>
        </div>
      </FormField>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <AiConnectGuideButton provider={meta.id} messages={messages} />
        <a
          href={meta.keysUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-accent underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {t("Where do I get my key?", messages)}
        </a>
      </div>
    </>
  );
}

function AdvancedFields({
  values,
  update,
  messages,
}: {
  values: ConnectorFormValues;
  update: <K extends keyof ConnectorFormValues>(key: K, value: ConnectorFormValues[K]) => void;
  messages: TranslationMap;
}) {
  return (
    <details className="rounded-card border border-border bg-background p-3">
      <summary className="cursor-pointer text-xs font-semibold">
        {t("Advanced options", messages)}
      </summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <FormField id="ai-connector-model" label={t("Model", messages)}>
          <input
            id="ai-connector-model"
            name="model"
            type="text"
            maxLength={120}
            autoComplete="off"
            value={values.model}
            onChange={(event) => update("model", event.target.value)}
            className={cn(inputClass, "w-full font-mono text-xs")}
          />
        </FormField>

        <FormField
          id="ai-connector-cap"
          label={t("Monthly cap (€)", messages)}
          hint={t("Leave empty for no monthly cap.", messages)}
        >
          <input
            id="ai-connector-cap"
            name="monthly_cap_euros"
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            value={values.monthlyCapEuros}
            onChange={(event) => update("monthlyCapEuros", event.target.value)}
            placeholder={t("No limit", messages)}
            className={inputClass}
          />
        </FormField>

        <FormField id="ai-connector-input-price" label={t("Input price (€/Mtok)", messages)}>
          <input
            id="ai-connector-input-price"
            name="input_price_euros_per_mtok"
            type="number"
            min={0}
            step="0.001"
            inputMode="decimal"
            value={values.inputPriceEuros}
            onChange={(event) => update("inputPriceEuros", event.target.value)}
            className={inputClass}
          />
        </FormField>

        <FormField id="ai-connector-output-price" label={t("Output price (€/Mtok)", messages)}>
          <input
            id="ai-connector-output-price"
            name="output_price_euros_per_mtok"
            type="number"
            min={0}
            step="0.001"
            inputMode="decimal"
            value={values.outputPriceEuros}
            onChange={(event) => update("outputPriceEuros", event.target.value)}
            className={inputClass}
          />
        </FormField>

        <FormField id="ai-connector-max-input" label={t("Max input tokens", messages)}>
          <input
            id="ai-connector-max-input"
            name="max_input_tokens"
            type="number"
            min={1000}
            step={1}
            inputMode="numeric"
            value={values.maxInputTokens}
            onChange={(event) => update("maxInputTokens", event.target.value)}
            className={inputClass}
          />
        </FormField>

        <FormField id="ai-connector-max-output" label={t("Max output tokens", messages)}>
          <input
            id="ai-connector-max-output"
            name="max_output_tokens"
            type="number"
            min={100}
            step={1}
            inputMode="numeric"
            value={values.maxOutputTokens}
            onChange={(event) => update("maxOutputTokens", event.target.value)}
            className={inputClass}
          />
        </FormField>

        <FormField
          id="ai-connector-currency"
          label={t("Billing currency", messages)}
          hint={t("Three-letter currency code, such as EUR.", messages)}
        >
          <input
            id="ai-connector-currency"
            name="billing_currency"
            type="text"
            maxLength={3}
            autoComplete="off"
            value={values.billingCurrency}
            onChange={(event) => update("billingCurrency", event.target.value.toUpperCase())}
            className={cn(inputClass, "w-28 uppercase")}
          />
        </FormField>
      </div>
    </details>
  );
}

function FormMessages({
  formError,
  error,
  messages,
}: {
  formError: string | null;
  error: MutationFailure | null;
  messages: TranslationMap;
}) {
  if (formError) {
    return (
      <p role="alert" className="text-xs font-semibold text-destructive">
        {t(formError, messages)}
      </p>
    );
  }
  if (!error) return null;
  if (error.code === "conflict" && error.details?.reason === "name_taken") {
    return (
      <p role="alert" className="text-xs font-semibold text-destructive">
        {t("A connector with that name already exists.", messages)}
      </p>
    );
  }
  return (
    <FormAlert
      message={t("We couldn't save the connector.", messages)}
      code={error.code}
      details={error.details?.formErrors}
      requestId={error.requestId}
      messages={messages}
    />
  );
}

function FormFooter({
  mode,
  saving,
  onCancel,
  messages,
}: {
  mode: "create" | "edit";
  saving: boolean;
  onCancel: () => void;
  messages: TranslationMap;
}) {
  const label = saving
    ? t("Saving…", messages)
    : mode === "create"
      ? t("Create connector", messages)
      : t("Save changes", messages);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button type="button" variant="secondary" className="min-h-11" onClick={onCancel}>
        {t("Cancel", messages)}
      </Button>
      <Button type="submit" className="min-h-11" disabled={saving}>
        {label}
      </Button>
    </div>
  );
}

function FormHeader({
  mode,
  connector,
  meta,
  messages,
}: {
  mode: "create" | "edit";
  connector?: AiConnectorView;
  meta: (typeof AI_PROVIDERS)[number];
  messages: TranslationMap;
}) {
  return (
    <header className="flex flex-wrap items-center gap-2">
      <h2 className="text-sm font-semibold">
        {mode === "create" ? t("New connector", messages) : t("Edit connector", messages)}
      </h2>
      {mode === "edit" && connector ? (
        <>
          <AiProviderLogo provider={connector.provider} className="h-5 w-5" />
          <span className="text-xs text-muted-foreground">{meta.label}</span>
          <Badge variant="outline">{`····${connector.apiKeyLast4}`}</Badge>
        </>
      ) : null}
    </header>
  );
}

/**
 * The simple connector sheet: provider cards, a visible password key field with
 * its show/hide toggle and the provider console link. Pricing, cap, token
 * budgets, currency and model live under a collapsed "Advanced options"
 * section, closed by default. No status or key-status control exists here: the
 * Core owns those states.
 */
export function ConnectorForm({
  mode,
  connector,
  messages,
  onCancel,
  onSaved,
}: ConnectorFormProps) {
  const [values, setValues] = useState<ConnectorFormValues>(() =>
    connector ? formValuesFromConnector(connector) : initialConnectorFormValues(),
  );
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [error, setError] = useState<MutationFailure | null>(null);

  const meta = aiProviderMeta(values.provider) ?? AI_PROVIDERS[0]!;

  function update<K extends keyof ConnectorFormValues>(
    key: K,
    value: ConnectorFormValues[K],
  ) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function chooseProvider(provider: AiProviderId) {
    setValues((prev) => ({
      ...prev,
      provider,
      model: aiProviderDefaultModel(provider) || prev.model,
    }));
  }

  async function submitCreate() {
    const built = buildCreateConnectorPayload(values);
    if (!built.ok) {
      setFormError(built.errorKey);
      return;
    }
    setSaving(true);
    const result = await createAiConnector(built.payload);
    setSaving(false);
    if (!result.ok) {
      setError(result);
      return;
    }
    onSaved(result.connector);
  }

  async function submitEdit(id: string) {
    const built = buildUpdateConnectorPayload(values);
    if (!built.ok) {
      setFormError(built.errorKey);
      return;
    }
    setSaving(true);
    const result = await updateAiConnector(id, built.payload);
    setSaving(false);
    if (!result.ok) {
      setError(result);
      return;
    }
    onSaved(result.connector);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setError(null);
    if (mode === "create") {
      await submitCreate();
      return;
    }
    if (connector) await submitEdit(connector.id);
  }

  return (
    <section className="rounded-card border border-border bg-surface p-4">
      <FormHeader mode={mode} connector={connector} meta={meta} messages={messages} />

      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-4" noValidate>
        {mode === "create" ? (
          <ProviderCards value={values.provider} onChange={chooseProvider} messages={messages} />
        ) : null}

        <FormField
          id="ai-connector-name"
          label={t("Display name (optional)", messages)}
          hint={t("If left empty, the provider name is used.", messages)}
        >
          <input
            id="ai-connector-name"
            name="name"
            type="text"
            maxLength={80}
            autoComplete="off"
            value={values.name}
            onChange={(event) => update("name", event.target.value)}
            placeholder={meta.label}
            className={inputClass}
          />
        </FormField>

        <KeyField
          values={values}
          mode={mode}
          connector={connector}
          meta={meta}
          showKey={showKey}
          onToggleShow={() => setShowKey((visible) => !visible)}
          update={update}
          messages={messages}
        />

        <AdvancedFields values={values} update={update} messages={messages} />
        <FormMessages formError={formError} error={error} messages={messages} />
        <FormFooter mode={mode} saving={saving} onCancel={onCancel} messages={messages} />
      </form>
    </section>
  );
}
