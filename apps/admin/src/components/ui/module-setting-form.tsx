"use client";

import { useActionState, useState } from "react";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { saveSettingAction, type SaveState } from "@/lib/module-settings-actions";
import { Select } from "@/components/ui/select";
import {
  FinancesAiSetting,
  type FinancesAiConnectorChoice,
} from "@/components/finances-ai-setting";

export type ModuleSettingOption = {
  value: string;
  label: string;
};

export type ModuleSettingItem = {
  key: string;
  label: string;
  help: string | null;
  isSecret: boolean;
  type: string;
  min?: number;
  max?: number;
  step?: number;
  control?: string;
  /** Choices of a manifest `select` setting, labels in English. */
  options?: ModuleSettingOption[];
  /** Already serialized for the input: `"true"`, `"12"`, `"some text"` or JSON. */
  value: string;
};

const IDLE: SaveState = { status: "idle" };

const FIELD_CLASS =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function BoolField({
  item,
  id,
  describedBy,
}: {
  item: ModuleSettingItem;
  id: string;
  describedBy?: string;
}) {
  return (
    <div className="flex min-h-11 items-center gap-2 text-sm">
      {/* Keyed by the stored value: after a save the server re-renders with the
          new prop and the input remounts, instead of keeping the DOM value. */}
      <input
        key={item.value}
        id={id}
        aria-describedby={describedBy}
        type="checkbox"
        name="value"
        defaultChecked={item.value === "true"}
        className="h-5 w-5 rounded border-border accent-accent"
      />
      <span aria-hidden="true" className="text-muted-foreground">
        {item.value === "true" ? "on" : "off"}
      </span>
    </div>
  );
}

function SliderField({
  item,
  live,
  onChange,
  id,
  describedBy,
}: {
  item: ModuleSettingItem;
  live: string;
  onChange?: (value: string) => void;
  id: string;
  describedBy?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <input
        key={item.value}
        id={id}
        aria-describedby={describedBy}
        type="range"
        name="value"
        min={item.min}
        max={item.max}
        step={item.step ?? 1}
        defaultValue={item.value}
        onChange={(event) => onChange?.(event.target.value)}
        className="h-11 min-w-0 flex-1 accent-accent"
      />
      <output className="w-14 shrink-0 text-right text-sm font-semibold tabular-nums">
        {live}
      </output>
    </div>
  );
}

function JsonField({
  item,
  id,
  describedBy,
}: {
  item: ModuleSettingItem;
  id: string;
  describedBy?: string;
}) {
  return (
    <textarea
      key={item.value}
      id={id}
      aria-describedby={describedBy}
      name="value"
      defaultValue={item.value}
      rows={4}
      className={`${FIELD_CLASS} min-w-0 py-2 font-mono text-xs break-words`}
    />
  );
}

function LocaleField({
  item,
  id,
  describedBy,
}: {
  item: ModuleSettingItem;
  id: string;
  describedBy?: string;
}) {
  return (
    <Select key={item.value} id={id} aria-describedby={describedBy} name="value" defaultValue={item.value}>
      {["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"].map((locale) => (
        <option key={locale} value={locale}>
          {locale}
        </option>
      ))}
    </Select>
  );
}

function SelectField({
  item,
  messages,
  id,
  describedBy,
}: {
  item: ModuleSettingItem;
  messages: TranslationMap;
  id: string;
  describedBy?: string;
}) {
  const options = item.options ?? [];
  const known = options.some((option) => option.value === item.value);
  return (
    <Select
      key={item.value}
      id={id}
      aria-describedby={describedBy}
      name="value"
      defaultValue={item.value}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {t(option.label, messages)}
        </option>
      ))}
      {/* A stored value the manifest no longer offers stays visible and
          selected instead of silently showing the first choice. */}
      {!known ? (
        <option value={item.value}>
          {item.value === "" ? t("Not configured", messages) : item.value}
        </option>
      ) : null}
    </Select>
  );
}

function PlainField({
  item,
  id,
  describedBy,
}: {
  item: ModuleSettingItem;
  id: string;
  describedBy?: string;
}) {
  return (
    <input
      key={item.value}
      id={id}
      aria-describedby={describedBy}
      type={item.isSecret ? "password" : item.type === "int" ? "number" : "text"}
      name="value"
      defaultValue={item.value}
      min={item.min}
      max={item.max}
      step={item.step}
      autoComplete="off"
      className={FIELD_CLASS}
    />
  );
}

function hasSliderRange(item: ModuleSettingItem): boolean {
  return (
    item.type === "int" &&
    item.control === "slider" &&
    item.min !== undefined &&
    item.max !== undefined
  );
}

function isSelectSetting(item: ModuleSettingItem): boolean {
  return (
    item.type === "string" &&
    item.control === "select" &&
    item.options !== undefined &&
    item.options.length > 0
  );
}

function Field({
  item,
  live,
  onChange,
  messages,
  id,
  describedBy,
}: {
  item: ModuleSettingItem;
  live: string;
  onChange?: (value: string) => void;
  messages: TranslationMap;
  id: string;
  describedBy?: string;
}) {
  if (item.type === "bool") return <BoolField item={item} id={id} describedBy={describedBy} />;
  if (hasSliderRange(item)) {
    return (
      <SliderField
        item={item}
        live={live}
        onChange={onChange}
        id={id}
        describedBy={describedBy}
      />
    );
  }
  if (isSelectSetting(item)) {
    return <SelectField item={item} messages={messages} id={id} describedBy={describedBy} />;
  }
  if (item.type === "json") return <JsonField item={item} id={id} describedBy={describedBy} />;
  if (item.type === "locale") return <LocaleField item={item} id={id} describedBy={describedBy} />;
  return <PlainField item={item} id={id} describedBy={describedBy} />;
}

function SettingRow({
  moduleKey,
  item,
  messages,
  labels,
}: {
  moduleKey: string;
  item: ModuleSettingItem;
  messages: TranslationMap;
  labels: { save: string; saved: string; failed: string };
}) {
  const [state, action, pending] = useActionState(saveSettingAction, IDLE);
  // Only the slider needs a live value while dragging; the rest read the prop
  // and remount on change, which keeps the stored value on screen after a save.
  const [live, setLive] = useState(item.value);
  const fieldId = `module-setting-${item.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  const helpId = `${fieldId}-help`;

  return (
    <form action={action} className="flex min-w-0 flex-col gap-2 rounded-card border border-border p-3">
      <input type="hidden" name="moduleKey" value={moduleKey} />
      <input type="hidden" name="settingKey" value={item.key} />
      <input type="hidden" name="settingType" value={item.type} />

      <div className="flex min-w-0 flex-col gap-0.5">
        {/* The manifest ships English: the panel dictionary is what makes a
            module setting readable in the operator's language. */}
        <label htmlFor={fieldId} className="text-sm font-semibold">
          {t(item.label, messages)}
        </label>
        <code className="break-words font-mono text-[11px] text-muted-foreground">
          {item.key}
        </code>
        {item.help ? (
          <span id={helpId} className="text-xs text-muted-foreground">
            {t(item.help, messages)}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <Field
            item={item}
            live={live}
            onChange={setLive}
            messages={messages}
            id={fieldId}
            describedBy={item.help ? helpId : undefined}
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {labels.save}
        </button>
      </div>

      {state.status === "ok" ? (
        <p role="status" className="text-xs text-success">
          {labels.saved}
        </p>
      ) : null}
      {state.status === "error" ? (
        <p role="alert" className="text-xs text-destructive">
          {labels.failed}
        </p>
      ) : null}
    </form>
  );
}

export function ModuleSettingsForm({
  moduleKey,
  items,
  messages,
  labels,
  aiConnectors,
}: {
  moduleKey: string;
  items: ModuleSettingItem[];
  messages: TranslationMap;
  labels: { save: string; saved: string; failed: string };
  aiConnectors?: FinancesAiConnectorChoice[];
}) {
  if (items.length === 0) return null;
  return (
    <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
      {items.map((item) => {
        if (item.key === "finances.ai") {
          return (
            <FinancesAiSetting
              key={item.key}
              moduleKey={moduleKey}
              settingKey={item.key}
              initialValue={item.value}
              connectors={aiConnectors ?? []}
              label={item.label}
              help={item.help}
              messages={messages}
            />
          );
        }
        return (
          <SettingRow
            key={item.key}
            moduleKey={moduleKey}
            item={item}
            messages={messages}
            labels={labels}
          />
        );
      })}
    </div>
  );
}
