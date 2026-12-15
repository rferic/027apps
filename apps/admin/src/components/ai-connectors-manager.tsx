"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type {
  AiConnectorStatus,
  AiConnectorView,
} from "@027apps/core/ai/connectors.js";
import { AiConnectGuideButton } from "@/components/ai-connect-guide";
import { AiProviderLogo } from "@/components/ai-provider-logo";
import { ConnectorForm } from "@/components/ai-connector-form";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  archiveAiConnector,
  restoreAiConnector,
  testAiConnector,
} from "@/lib/ai-connector-mutations";
import { aiProviderLabel } from "@/lib/ai-providers";
import { formatMicros } from "@/lib/ai-usage-format";
import { formatDate } from "@/lib/format-date";
import { useResetOnRouteChange } from "@/lib/use-reset-on-route";

export type AiConnectorManagerRow = AiConnectorView & {
  /** The module setting points at this connector as primary or fallback. */
  referenced?: boolean;
  referencedAsPrimary?: boolean;
};

function statusVariant(status: AiConnectorStatus): BadgeVariant {
  if (status === "active") return "success";
  if (status === "no_balance") return "warning";
  return "destructive";
}

function statusLabel(status: AiConnectorStatus, messages: TranslationMap): string {
  if (status === "active") return t("Active", messages);
  if (status === "no_balance") return t("No balance", messages);
  return t("Error", messages);
}

function SpendBar({
  connector,
  locale,
  messages,
}: {
  connector: AiConnectorManagerRow;
  locale: Locale;
  messages: TranslationMap;
}) {
  const spent = connector.monthlySpentMicros ?? 0;
  const cap = connector.monthlyCapMicros;
  const percent =
    cap === null
      ? null
      : cap <= 0
        ? spent > 0
          ? 100
          : 0
        : Math.min(100, Math.max(0, Math.round((spent / cap) * 100)));

  return (
    <div className="mt-3 flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{t("Monthly spend", messages)}</span>
        <span className="font-mono tabular-nums">
          {formatMicros(spent, connector.billingCurrency, locale)}
          {cap !== null
            ? ` / ${formatMicros(cap, connector.billingCurrency, locale)}`
            : ` · ${t("No cap", messages)}`}
        </span>
      </div>
      {percent !== null ? (
        <div
          role="progressbar"
          aria-label={t("Monthly spend against the cap", messages)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-2 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className={percent >= 100 ? "h-full bg-destructive" : "h-full bg-accent"}
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

function TestLine({
  result,
  messages,
}: {
  result: { ok: boolean; error: string | null } | undefined;
  messages: TranslationMap;
}) {
  if (!result) return null;
  if (result.ok) {
    return (
      <p role="status" className="mt-2 text-xs font-semibold text-success">
        {t("Test succeeded.", messages)}
      </p>
    );
  }
  return (
    <p role="status" className="mt-2 text-xs font-semibold text-destructive">
      {t("Test failed: {error}", messages, { error: result.error ?? "error" })}
    </p>
  );
}

function statusChangedText(
  connector: AiConnectorManagerRow,
  locale: Locale,
  timeZone: string,
  messages: TranslationMap,
): string {
  if (connector.status === "active" || !connector.statusChangedAt) return "";
  const date = formatDate(connector.statusChangedAt, { locale, timeZone });
  return ` · ${t("Since {date}", messages, { date })}`;
}

function lastTestText(
  connector: AiConnectorManagerRow,
  locale: Locale,
  timeZone: string,
  messages: TranslationMap,
): string {
  if (connector.lastTestAt === null) return t("Never tested", messages);
  const date = formatDate(connector.lastTestAt, { locale, timeZone });
  const outcome = connector.lastTestOk
    ? t("Last test OK", messages)
    : t("Last test failed", messages);
  const error = connector.lastTestError ? ` (${connector.lastTestError})` : "";
  return `${outcome} · ${date}${error}`;
}

function ArchiveConfirm({
  connector,
  archiving,
  onCancel,
  onConfirm,
  messages,
}: {
  connector: AiConnectorManagerRow;
  archiving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  messages: TranslationMap;
}) {
  const copy = connector.referenced
    ? t(
        "A module still uses this connector. After archiving it will stop being offered; its spend history is kept.",
        messages,
      )
    : t(
        "The connector will stop being offered to modules. It is never deleted; its spend history is kept.",
        messages,
      );
  return (
    <div
      role="alertdialog"
      aria-label={t("Archive connector", messages)}
      className="mt-3 rounded-card border border-destructive/40 bg-background p-3 text-xs"
    >
      <p className="font-semibold">{t("Archive this connector?", messages)}</p>
      <p className="mt-1 text-muted-foreground">{copy}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="secondary" className="min-h-11" onClick={onCancel}>
          {t("Cancel", messages)}
        </Button>
        <Button variant="destructive" className="min-h-11" disabled={archiving} onClick={onConfirm}>
          {archiving ? t("Archiving…", messages) : t("Archive", messages)}
        </Button>
      </div>
    </div>
  );
}

function ActiveConnectorCard({
  connector,
  locale,
  timeZone,
  messages,
  testing,
  testResult,
  archiveOpen,
  archiving,
  onTest,
  onEdit,
  onAskArchive,
  onCancelArchive,
  onConfirmArchive,
}: {
  connector: AiConnectorManagerRow;
  locale: Locale;
  timeZone: string;
  messages: TranslationMap;
  testing: boolean;
  testResult: { ok: boolean; error: string | null } | undefined;
  archiveOpen: boolean;
  archiving: boolean;
  onTest: () => void;
  onEdit: () => void;
  onAskArchive: () => void;
  onCancelArchive: () => void;
  onConfirmArchive: () => void;
}) {
  const statusChanged = statusChangedText(connector, locale, timeZone, messages);
  const lastTest = lastTestText(connector, locale, timeZone, messages);

  return (
    <li className="rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <AiProviderLogo provider={connector.provider} className="mt-0.5 h-7 w-7 shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{connector.name}</span>
              <span className="text-xs text-muted-foreground">
                {aiProviderLabel(connector.provider)}
              </span>
              <Badge variant={statusVariant(connector.status)}>
                {statusLabel(connector.status, messages)}
                {statusChanged}
              </Badge>
              <Badge
                variant={connector.keyStatus === "ok" ? "success" : "destructive"}
              >
                {connector.keyStatus === "ok"
                  ? t("Key OK", messages)
                  : t("Key unreadable", messages)}
              </Badge>
              {connector.referenced ? (
                <Badge variant="outline">{t("In use", messages)}</Badge>
              ) : null}
            </div>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {connector.model} · {`····${connector.apiKeyLast4}`}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{lastTest}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AiConnectGuideButton provider={connector.provider} messages={messages} />
          <Button
            variant="secondary"
            className="min-h-11"
            disabled={testing}
            onClick={onTest}
          >
            {testing ? t("Testing…", messages) : t("Test", messages)}
          </Button>
          <Button
            variant="secondary"
            className="min-h-11"
            onClick={onEdit}
          >
            {t("Edit", messages)}
          </Button>
          <Button
            variant="destructive"
            className="min-h-11"
            onClick={onAskArchive}
          >
            {t("Archive", messages)}
          </Button>
        </div>
      </div>

      <SpendBar connector={connector} locale={locale} messages={messages} />
      <TestLine result={testResult} messages={messages} />

      {archiveOpen ? (
        <ArchiveConfirm
          connector={connector}
          archiving={archiving}
          onCancel={onCancelArchive}
          onConfirm={onConfirmArchive}
          messages={messages}
        />
      ) : null}
    </li>
  );
}

function ArchivedConnectorCard({
  connector,
  locale,
  timeZone,
  messages,
  restoring,
  onRestore,
}: {
  connector: AiConnectorManagerRow;
  locale: Locale;
  timeZone: string;
  messages: TranslationMap;
  restoring: boolean;
  onRestore: () => void;
}) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-card border border-border bg-surface p-4">
      <div className="flex min-w-0 items-start gap-3">
        <AiProviderLogo provider={connector.provider} className="mt-0.5 h-6 w-6 shrink-0 opacity-70" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{connector.name}</span>
            <span className="text-xs text-muted-foreground">
              {aiProviderLabel(connector.provider)}
            </span>
            <Badge variant="neutral">{t("Archived", messages)}</Badge>
          </div>
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            {connector.model} · {`····${connector.apiKeyLast4}`}
          </p>
          {connector.archivedAt ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {t("Archived on {date}", messages, {
                date: formatDate(connector.archivedAt, { locale, timeZone }),
              })}
            </p>
          ) : null}
        </div>
      </div>
      <Button
        variant="secondary"
        className="min-h-11"
        disabled={restoring}
        onClick={onRestore}
      >
        {restoring ? t("Restoring…", messages) : t("Restore", messages)}
      </Button>
    </li>
  );
}

/**
 * Settings → AI manager: active connectors with Probar/Editar/Archivar, the
 * connector form and the archived list with restore. The server owns the data;
 * every successful mutation refreshes it, and the key is only ever seen masked.
 */
export function AiConnectorsManager({
  connectors,
  locale,
  timeZone,
  messages,
}: {
  connectors: AiConnectorManagerRow[];
  locale: Locale;
  timeZone: string;
  messages: TranslationMap;
}) {
  const router = useRouter();
  const [formMode, setFormMode] = useState<
    null | { kind: "create" } | { kind: "edit"; connector: AiConnectorManagerRow }
  >(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; error: string | null }>
  >({});
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const active = connectors.filter((connector) => connector.archivedAt === null);
  const archived = connectors.filter((connector) => connector.archivedAt !== null);

  useResetOnRouteChange(connectors, () => {
    setFormMode(null);
    setArchiveId(null);
    setActionError(null);
  });

  async function handleTest(id: string) {
    setTestingId(id);
    setTestResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    const result = await testAiConnector(id);
    setTestingId(null);
    if (!result.ok) {
      setTestResults((prev) => ({
        ...prev,
        [id]: { ok: false, error: result.code ?? "error" },
      }));
      return;
    }
    setTestResults((prev) => ({
      ...prev,
      [id]: { ok: result.test.ok, error: result.test.error },
    }));
    router.refresh();
  }

  async function handleArchive(id: string) {
    setArchivingId(id);
    setActionError(null);
    const result = await archiveAiConnector(id);
    setArchivingId(null);
    if (!result.ok) {
      setActionError(
        result.code === "conflict" &&
          result.details?.reason === "connector_is_primary_without_fallback"
          ? t(
              "This is the primary connector and has no fallback, so it cannot be archived.",
              messages,
            )
          : t("We couldn't archive the connector.", messages),
      );
      return;
    }
    setArchiveId(null);
    setNotice(
      result.inUse
        ? t(
            "Connector archived. The module still references it; choose another connector in the module settings.",
            messages,
          )
        : t("Connector archived. Its spend history is kept.", messages),
    );
    router.refresh();
  }

  async function handleRestore(id: string) {
    setRestoringId(id);
    setActionError(null);
    const result = await restoreAiConnector(id);
    setRestoringId(null);
    if (!result.ok) {
      setActionError(t("We couldn't restore the connector.", messages));
      return;
    }
    setNotice(t("Connector restored.", messages));
    router.refresh();
  }

  return (
    <section className="flex flex-col gap-4">
      {formMode ? (
        <ConnectorForm
          mode={formMode.kind}
          connector={formMode.kind === "edit" ? formMode.connector : undefined}
          messages={messages}
          onCancel={() => setFormMode(null)}
          onSaved={() => {
            setFormMode(null);
            setNotice(t("Connector saved.", messages));
            router.refresh();
          }}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t("Active connectors", messages)}</h2>
        {!formMode ? (
          <Button
            variant="primary"
            className="min-h-11"
            onClick={() => {
              setNotice(null);
              setFormMode({ kind: "create" });
            }}
          >
            {t("New connector", messages)}
          </Button>
        ) : null}
      </div>

      {notice ? (
        <p role="status" className="rounded-card border border-border bg-surface p-3 text-xs">
          {notice}
        </p>
      ) : null}
      {actionError ? (
        <p
          role="alert"
          className="rounded-card border border-destructive/40 p-3 text-xs font-semibold text-destructive"
        >
          {actionError}
        </p>
      ) : null}

      {active.length === 0 ? (
        <p className="rounded-card border border-border bg-surface p-4 text-sm text-muted-foreground">
          {t("No active connectors yet. Create one so modules can use AI.", messages)}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {active.map((connector) => (
            <ActiveConnectorCard
              key={connector.id}
              connector={connector}
              locale={locale}
              timeZone={timeZone}
              messages={messages}
              testing={testingId === connector.id}
              testResult={testResults[connector.id]}
              archiveOpen={archiveId === connector.id}
              archiving={archivingId === connector.id}
              onTest={() => void handleTest(connector.id)}
              onEdit={() => {
                setNotice(null);
                setFormMode({ kind: "edit", connector });
              }}
              onAskArchive={() => {
                setActionError(null);
                setArchiveId(connector.id);
              }}
              onCancelArchive={() => setArchiveId(null)}
              onConfirmArchive={() => void handleArchive(connector.id)}
            />
          ))}
        </ul>
      )}

      {archived.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">{t("Archived connectors", messages)}</h2>
          <p className="text-xs text-muted-foreground">
            {t(
              "Archived connectors are never offered to modules. Their spend history is kept; archiving is the delete.",
              messages,
            )}
          </p>
          <ul className="flex flex-col gap-2">
            {archived.map((connector) => (
              <ArchivedConnectorCard
                key={connector.id}
                connector={connector}
                locale={locale}
                timeZone={timeZone}
                messages={messages}
                restoring={restoringId === connector.id}
                onRestore={() => void handleRestore(connector.id)}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
