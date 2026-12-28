"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ProviderMetric } from "@027apps/core/provider/adapter.js";
import type {
  ProviderConsumptionView,
  ProviderState,
} from "@027apps/core/provider/usage.js";
import { formatMicros, formatInteger } from "@/lib/ai-usage-format";
import { formatDate } from "@/lib/format-date";
import type { MutationFailure } from "@/lib/mutation-result";
import { clearProviderToken, saveProviderToken } from "@/lib/provider-credentials";
import { ActionDock, ActionDockActions, ActionDockStart } from "@/components/ui/action-dock";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormField, inputClass } from "@/components/ui/form";
import { KpiCard } from "@/components/ui/kpi-card";

export interface ProviderConsumptionPanelProps {
  view: ProviderConsumptionView;
  locale: Locale;
  timeZone: string;
  /** Calendar day in the instance time zone (`YYYY-MM-DD`), resolved on the server. */
  today: string;
  /** Server instant (`ISO`) so "read age" is deterministic across render/hydration. */
  now: string;
  messages: TranslationMap;
}

const CARD = "flex flex-col gap-3 rounded-card border border-border bg-surface p-4";
const DAY_MS = 86_400_000;

function stateLabel(state: ProviderState, messages: TranslationMap): string {
  switch (state) {
    case "unconfigured":
      return t("Not configured", messages);
    case "ok":
      return t("Connected", messages);
    case "no_billing":
      return t("No billing", messages);
    case "no_data":
      return t("No data", messages);
    case "invalid_credentials":
      return t("Invalid credentials", messages);
    case "provider_error":
      return t("Provider error", messages);
  }
}

function stateVariant(state: ProviderState): BadgeVariant {
  if (state === "ok") return "success";
  if (state === "no_billing") return "warning";
  if (state === "invalid_credentials" || state === "provider_error") return "destructive";
  return "neutral";
}

function stateMessage(view: ProviderConsumptionView, messages: TranslationMap): string {
  switch (view.state) {
    case "unconfigured":
      return t(
        "No credentials yet. Add a read-only Vercel token to see what the server consumes.",
        messages,
      );
    case "ok":
      return t("The provider answered with billing data.", messages);
    case "no_billing":
      return t(
        "This plan has no billing charges (Hobby). Showing usage instead of a billing chart.",
        messages,
      );
    case "no_data":
      return t(
        "The provider answered, but there are no charges or usage in this range.",
        messages,
      );
    case "invalid_credentials":
      return view.errorCode === "unreadable"
        ? t(
            "The stored credentials can't be decrypted. Check PROVIDER_TOKEN_KEY and save the token again.",
            messages,
          )
        : t(
            "The provider rejected the credentials. Check that the token is valid and has read access, then save it again.",
            messages,
          );
    case "provider_error":
      return t(
        "The provider did not answer correctly. Try again in a few minutes.",
        messages,
      );
  }
}

function chartEmptyMessage(view: ProviderConsumptionView, messages: TranslationMap): string {
  if (view.state === "no_data") {
    return t("No charges or usage in this range to chart.", messages);
  }
  if (view.state === "no_billing") {
    return t("No usage recorded in this range.", messages);
  }
  if (view.state === "unconfigured") {
    return t("Charts appear here once credentials are configured.", messages);
  }
  return t("Charts appear here when the provider answers with data.", messages);
}

function relativeAge(readAt: string, now: string, messages: TranslationMap): string {
  const diff = Math.max(0, new Date(now).getTime() - new Date(readAt).getTime());
  if (!Number.isFinite(diff) || diff < 60_000) return t("just now", messages);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return t("{count} min ago", messages, { count: minutes });
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 24) return t("{count} h ago", messages, { count: hours });
  return t("{count} d ago", messages, { count: Math.floor(diff / DAY_MS) });
}

function metricLabel(key: string, messages: TranslationMap): string {
  switch (key) {
    case "function_invocations":
      return t("Function invocations", messages);
    case "fluid_duration":
      return t("Provisioned memory (GB-hours)", messages);
    case "fluid_cpu_duration":
      return t("Active CPU (hours)", messages);
    case "edge_requests":
      return t("Edge requests", messages);
    case "fast_data_transfer":
      return t("Fast data transfer (GB)", messages);
    case "fast_origin_transfer":
      return t("Fast origin transfer (GB)", messages);
    default:
      return key;
  }
}

function MetricsList({
  metrics,
  locale,
  messages,
}: {
  metrics: readonly ProviderMetric[];
  locale: Locale;
  messages: TranslationMap;
}) {
  if (metrics.length === 0) return null;
  return (
    <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label={t("Usage metrics", messages)}>
      {metrics.map((metric) => (
        <div
          key={metric.key}
          data-metric={metric.key}
          className="flex items-baseline justify-between gap-2 rounded-control border border-border bg-background px-3 py-2"
        >
          <dt className="text-xs text-muted-foreground">{metricLabel(metric.key, messages)}</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums">
            {formatInteger(Math.round(metric.value * 100) / 100, locale)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ChargesChart({
  view,
  locale,
  messages,
}: {
  view: ProviderConsumptionView;
  locale: Locale;
  messages: TranslationMap;
}) {
  const currency = view.currency ?? "USD";
  const max = Math.max(1, ...view.charges.map((charge) => charge.amountMicros));
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold">{t("Daily charges", messages)}</h3>
      <div
        data-chart="charges"
        role="img"
        aria-label={t("Daily charges in {currency}", messages, { currency })}
        className="flex h-32 items-end gap-1 rounded-control border border-border bg-background p-2"
      >
        {view.charges.map((charge) => {
          const height = Math.max(2, Math.round((charge.amountMicros / max) * 100));
          const formatted = formatMicros(charge.amountMicros, currency, locale);
          const day = formatDate(`${charge.date}T12:00:00.000Z`, {
            locale,
            timeZone: "UTC",
          });
          return (
            <div
              key={charge.date}
              data-bar={charge.date}
              title={`${day}: ${formatted}`}
              className="flex-1 rounded-t bg-accent"
              style={{ height: `${height}%` }}
            />
          );
        })}
      </div>
    </div>
  );
}

function ChartsCard({
  view,
  locale,
  today,
  messages,
}: {
  view: ProviderConsumptionView;
  locale: Locale;
  today: string;
  messages: TranslationMap;
}) {
  const hasCharges = view.state === "ok" && view.charges.length > 0;
  const todayCharge = view.charges.find((charge) => charge.date === today)?.amountMicros ?? 0;
  const total = view.charges.reduce((sum, charge) => sum + charge.amountMicros, 0);
  const currency = view.currency ?? "USD";
  return (
    <section data-section="charts" className={CARD}>
      <h2 className="text-sm font-semibold">{t("Consumption", messages)}</h2>
      {hasCharges ? (
        <>
          <div className="flex flex-wrap gap-3">
            <div data-kpi="today">
              <KpiCard
                label={t("Today", messages)}
                value={formatMicros(todayCharge, currency, locale)}
              />
            </div>
            <KpiCard
              label={t("Total in range", messages)}
              value={formatMicros(total, currency, locale)}
            />
          </div>
          <ChargesChart view={view} locale={locale} messages={messages} />
          <MetricsList metrics={view.metrics} locale={locale} messages={messages} />
        </>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{chartEmptyMessage(view, messages)}</p>
          {view.state === "no_billing" ? (
            <MetricsList metrics={view.metrics} locale={locale} messages={messages} />
          ) : null}
        </>
      )}
    </section>
  );
}

function statusTone(state: ProviderState): string {
  if (state === "ok") return "text-success";
  if (state === "invalid_credentials" || state === "provider_error") return "text-destructive";
  return "text-muted-foreground";
}

function StatusCard({
  view,
  now,
  messages,
}: {
  view: ProviderConsumptionView;
  now: string;
  messages: TranslationMap;
}) {
  return (
    <section data-section="status" className={CARD}>
      <h2 className="text-sm font-semibold">{t("Provider status", messages)}</h2>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">{t("Provider", messages)}</span>
        <span className="font-semibold">Vercel</span>
        <Badge variant={stateVariant(view.state)} data-state={view.state}>
          {stateLabel(view.state, messages)}
        </Badge>
      </div>
      <p className={`text-xs font-medium ${statusTone(view.state)}`}>
        {stateMessage(view, messages)}
      </p>
      {view.readAt ? (
        <p className="text-xs text-muted-foreground">
          {t("Last read {age}", messages, {
            age: relativeAge(view.readAt, now, messages),
          })}
        </p>
      ) : null}
    </section>
  );
}

function saveErrorMessage(failure: MutationFailure, messages: TranslationMap): string {
  const reason = failure.details?.reason ?? failure.details?.code;
  if (reason === "key_unavailable") {
    return t(
      "PROVIDER_TOKEN_KEY is not configured on the server. Credentials can't be saved or checked until it is set.",
      messages,
    );
  }
  if (failure.code === "insufficient_scope") {
    return t("Only a super admin can change provider credentials.", messages);
  }
  if (reason === "token_rejected") {
    return t("The provider rejected this token. Nothing was saved.", messages);
  }
  if (reason === "provider_unavailable" || reason === "token_invalid") {
    return t("The provider didn't answer the check. Nothing was saved.", messages);
  }
  return t("We couldn't save the token.", messages);
}

function savedLine(
  credentials: NonNullable<ProviderConsumptionView["credentials"]>,
  date: string,
  messages: TranslationMap,
): string {
  return credentials.updatedByName
    ? t("Saved {date} by {name}", messages, { date, name: credentials.updatedByName })
    : t("Saved {date}", messages, { date });
}

function useCredentialsActions(view: ProviderConsumptionView, messages: TranslationMap) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const tokenValid = token.trim().length >= 8;
  const canWrite = view.writable && !pending;
  const canSubmit = canWrite && tokenValid;

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setPending(true);
    setError(null);
    setNotice(null);
    const result = await saveProviderToken(token);
    setPending(false);
    if (result.ok) {
      setToken("");
      setNotice(t("Token saved and verified.", messages));
      router.refresh();
      return;
    }
    setError(saveErrorMessage(result, messages));
  }

  async function handleClear() {
    if (!canWrite) return;
    setPending(true);
    setError(null);
    setNotice(null);
    const result = await clearProviderToken();
    setPending(false);
    setConfirmOpen(false);
    if (result.ok) {
      setNotice(t("Credentials removed.", messages));
      router.refresh();
      return;
    }
    setError(t("We couldn't remove the credentials.", messages));
  }

  return {
    token,
    setToken,
    pending,
    error,
    notice,
    confirmOpen,
    setConfirmOpen,
    canWrite,
    canSubmit,
    handleSave,
    handleClear,
  };
}

function CredentialsSummary({
  credentials,
  locale,
  timeZone,
  messages,
}: {
  credentials: ProviderConsumptionView["credentials"];
  locale: Locale;
  timeZone: string;
  messages: TranslationMap;
}) {
  if (!credentials) return null;
  const savedDate = formatDate(credentials.updatedAt, { locale, timeZone });
  return (
    <div className="flex flex-col gap-1 text-xs">
      <p className="font-mono">
        {t("Token ends with {suffix}", messages, { suffix: credentials.suffix })}
      </p>
      <p className="text-muted-foreground">{savedLine(credentials, savedDate, messages)}</p>
    </div>
  );
}

type CredentialsActions = ReturnType<typeof useCredentialsActions>;

function TokenForm({
  actions,
  canRemove,
  messages,
}: {
  actions: CredentialsActions;
  canRemove: boolean;
  messages: TranslationMap;
}) {
  const describedBy = actions.error
    ? "provider-token-hint provider-token-error"
    : "provider-token-hint";
  return (
    <form onSubmit={actions.handleSave} className="flex flex-col gap-3">
      <FormField
        id="provider-token"
        label={t("Read-only Vercel token", messages)}
        hint={t(
          "The token is encrypted at rest and never shown again. Only its last four characters are kept for display.",
          messages,
        )}
        error={actions.error ?? undefined}
      >
        <input
          id="provider-token"
          name="token"
          type="password"
          autoComplete="off"
          value={actions.token}
          onChange={(event) => actions.setToken(event.target.value)}
          disabled={!actions.canWrite}
          aria-invalid={actions.error ? true : undefined}
          aria-describedby={describedBy}
          className={`${inputClass} w-full`}
        />
      </FormField>
      {actions.notice ? (
        <p role="status" className="text-xs font-semibold text-success">
          {actions.notice}
        </p>
      ) : null}
      <ActionDock className="action-dock--card">
        {canRemove ? (
          <ActionDockStart>
            <Button
              type="button"
              variant="destructive"
              disabled={!actions.canWrite}
              onClick={() => actions.setConfirmOpen(true)}
              className="min-h-11"
            >
              {t("Remove credentials", messages)}
            </Button>
          </ActionDockStart>
        ) : null}
        <ActionDockActions>
          <Button
            type="submit"
            variant="primary"
            disabled={!actions.canSubmit}
            className="min-h-11"
          >
            {t("Save token", messages)}
          </Button>
        </ActionDockActions>
      </ActionDock>
    </form>
  );
}

function CredentialsCard({
  view,
  locale,
  timeZone,
  messages,
}: {
  view: ProviderConsumptionView;
  locale: Locale;
  timeZone: string;
  messages: TranslationMap;
}) {
  const actions = useCredentialsActions(view, messages);

  return (
    <section data-section="credentials" className={CARD}>
      <h2 className="text-sm font-semibold">{t("Credentials", messages)}</h2>
      {!view.writable ? (
        <p
          role="alert"
          className="rounded-control border border-border bg-background p-3 text-xs text-destructive"
        >
          {t(
            "PROVIDER_TOKEN_KEY is not configured on the server. Credentials can't be saved or checked until it is set.",
            messages,
          )}
        </p>
      ) : null}
      <CredentialsSummary
        credentials={view.credentials}
        locale={locale}
        timeZone={timeZone}
        messages={messages}
      />
      <TokenForm
        actions={actions}
        canRemove={view.credentials !== null}
        messages={messages}
      />
      <ConfirmDialog
        open={actions.confirmOpen}
        title={t("Remove provider credentials?", messages)}
        confirmLabel={t("Remove credentials", messages)}
        cancelLabel={t("Cancel", messages)}
        pending={actions.pending}
        onCancel={() => actions.setConfirmOpen(false)}
        onConfirm={actions.handleClear}
      >
        {t(
          "The panel will stop reading provider consumption until you save a token again.",
          messages,
        )}
      </ConfirmDialog>
    </section>
  );
}

export function ProviderConsumptionPanel({
  view,
  locale,
  timeZone,
  today,
  now,
  messages,
}: ProviderConsumptionPanelProps) {
  return (
    <div className="flex flex-col gap-4" data-provider={view.provider}>
      <StatusCard view={view} now={now} messages={messages} />
      <CredentialsCard
        view={view}
        locale={locale}
        timeZone={timeZone}
        messages={messages}
      />
      <ChartsCard view={view} locale={locale} today={today} messages={messages} />
    </div>
  );
}
