import Link from "next/link";
import { RunbookButton } from "@/components/runbook-button";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { BackupRun } from "@027apps/core/backups/types.js";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { formatDate } from "@/lib/format-date";
import { panelLocale } from "@/lib/panel-locale";
import { loadBackupOverview, type BackupOverview } from "@/lib/backups";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { requirePanel } from "@/lib/panel-guard";
import { isProductionDeployment } from "@/lib/production-only";
import { loadPanelTimeZone } from "@/lib/panel-settings";
import { restoreToTarget, runBackupNow, runDrill, verifyCredentials } from "./actions";

/**
 * The page reads the session and the backup history while rendering; it opts
 * out of the static shell, like the rest of the panel.
 */
export const instant = false;

const STATUS_VARIANT: Record<BackupRun["status"], BadgeVariant> = {
  success: "success",
  failed: "destructive",
  running: "warning",
};

function statusLabel(status: BackupRun["status"], messages: TranslationMap): string {
  if (status === "success") return t("Succeeded", messages);
  if (status === "failed") return t("Failed", messages);
  return t("Running", messages);
}

function triggerLabel(trigger: BackupRun["trigger"], messages: TranslationMap): string {
  switch (trigger) {
    case "schedule":
      return t("Scheduled", messages);
    case "manual":
      return t("Manual", messages);
    case "drill":
      return t("Drill", messages);
    case "restore":
      return t("Restore", messages);
  }
}

export function formatBytes(value: number | null): string {
  if (value === null) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}

export function formatDuration(value: number | null): string {
  if (value === null) return "—";
  const seconds = Math.round(value / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export function BackupsTable({
  runs,
  locale,
  timeZone,
  messages,
}: {
  runs: BackupRun[];
  locale: Locale;
  timeZone: string;
  messages: TranslationMap;
}) {
  if (runs.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("No backups yet.", messages)}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">{t("When", messages)}</th>
            <th className="px-3 py-2 font-medium">{t("Trigger", messages)}</th>
            <th className="px-3 py-2 font-medium">{t("Status", messages)}</th>
            <th className="px-3 py-2 font-medium">{t("Schema", messages)}</th>
            <th className="px-3 py-2 font-medium">{t("Size", messages)}</th>
            <th className="px-3 py-2 font-medium">{t("Duration", messages)}</th>
            <th className="px-3 py-2 font-medium">{t("Snapshot", messages)}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => (
            <tr key={run.id} className="border-b border-border last:border-0">
              <td className="px-3 py-2">
                {formatDate(run.claimedAt.toISOString(), { locale, timeZone })}
              </td>
              <td className="px-3 py-2">{triggerLabel(run.trigger, messages)}</td>
              <td className="px-3 py-2">
                <Badge variant={STATUS_VARIANT[run.status]}>{statusLabel(run.status, messages)}</Badge>
                {run.error ? (
                  <span className="ml-2 text-xs text-muted-foreground">{run.error}</span>
                ) : null}
              </td>
              <td className="px-3 py-2 tabular-nums">{run.schemaVersion ?? "—"}</td>
              <td className="px-3 py-2 tabular-nums">{formatBytes(run.sizeBytes)}</td>
              <td className="px-3 py-2 tabular-nums">{formatDuration(run.durationMs)}</td>
              <td className="px-3 py-2 font-mono text-xs">
                {run.snapshotId ? run.snapshotId.slice(0, 12) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const NOTICE_KEYS: Record<string, string> = {
  started: "The backup run was queued.",
  busy: "A backup is already running.",
  verified: "The credentials were readable.",
  drill: "The drill was queued.",
  restore: "The restore was queued.",
};

const ERROR_KEYS: Record<string, string> = {
  not_configured: "GitHub dispatch is not configured.",
  invalid_snapshot: "Use the snapshot id or latest.",
  invalid_target: "The target must be a different Postgres database.",
  not_available: "Backup actions are only available in production.",
};

function PageNotice({
  notice,
  error,
  messages,
}: {
  notice?: string;
  error?: string;
  messages: TranslationMap;
}) {
  if (notice && NOTICE_KEYS[notice]) {
    return (
      <p className="rounded-card border border-border bg-surface p-3 text-sm">
        {t(NOTICE_KEYS[notice], messages)}
      </p>
    );
  }
  if (!error) return null;
  return (
    <p className="rounded-card border border-destructive/40 p-3 text-sm text-destructive">
      {t(ERROR_KEYS[error] ?? "The GitHub dispatch failed.", messages)}
    </p>
  );
}

function Summary({
  overview,
  locale,
  timeZone,
  messages,
}: {
  overview: BackupOverview;
  locale: Locale;
  timeZone: string;
  messages: TranslationMap;
}) {
  const lastBackup = overview.lastBackup
    ? formatDate(
        (overview.lastBackup.finishedAt ?? overview.lastBackup.claimedAt).toISOString(),
        { locale, timeZone },
      )
    : t("Never", messages);
  const drill =
    overview.drillAgeDays === null
      ? t("Never", messages)
      : `${overview.drillAgeDays} ${t("days", messages)}`;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-card border border-border bg-surface p-4">
        <p className="text-xs text-muted-foreground">{t("Last backup", messages)}</p>
        <p className="mt-1 text-sm font-semibold">{lastBackup}</p>
        {overview.lastBackup ? (
          <div className="mt-2">
            <RunbookButton
              runId={overview.lastBackup.id}
              label={t("Runbook", messages)}
              copied={t("Copied", messages)}
              failed={t("Copy failed", messages)}
            />
          </div>
        ) : null}
      </div>
      <div className="rounded-card border border-border bg-surface p-4">
        <p className="text-xs text-muted-foreground">{t("Last drill", messages)}</p>
        <p className="mt-1 flex items-center gap-2 text-sm font-semibold">
          {drill}
          {overview.drillStale ? (
            <Badge variant="destructive">{t("Stale", messages)}</Badge>
          ) : null}
        </p>
      </div>
      <div className="rounded-card border border-border bg-surface p-4">
        <p className="text-xs text-muted-foreground">{t("Maintenance mode", messages)}</p>
        <p className="mt-1 text-sm font-semibold">
          {overview.maintenance ? t("On", messages) : t("Off", messages)}
        </p>
      </div>
      <div className="rounded-card border border-border bg-surface p-4">
        <p className="text-xs text-muted-foreground">{t("Runs", messages)}</p>
        <p className="mt-1 text-sm font-semibold tabular-nums">{overview.runs.length}</p>
      </div>
    </div>
  );
}

function RestoreForm({ messages }: { messages: TranslationMap }) {
  return (
    <section className="space-y-3 rounded-card border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold">{t("Restore to target", messages)}</h2>
      <p className="text-xs text-muted-foreground">
        <Link href="/panel/settings/instance" className="text-accent underline">
          {t("Turn on maintenance mode first.", messages)}
        </Link>
      </p>
      <form action={restoreToTarget} className="grid gap-2 sm:flex sm:flex-wrap sm:items-end">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("Snapshot", messages)}
          <input
            name="snapshot"
            required
            className="min-h-11 w-full rounded-control border border-border bg-background px-3 text-sm text-foreground sm:w-44"
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted-foreground">
          {t("Target database URL", messages)}
          <input
            name="target_url"
            required
            type="password"
            autoComplete="off"
            className="min-h-11 w-full rounded-control border border-border bg-background px-3 text-sm text-foreground"
          />
        </label>
        <button
          type="submit"
          className="min-h-11 w-full rounded-control border border-border px-4 text-sm font-semibold sm:w-auto"
        >
          {t("Restore to target", messages)}
        </button>
      </form>
    </section>
  );
}

export function RestoreDiff({ run, messages }: { run: BackupRun; messages: TranslationMap }) {
  const source = run.sourceCounts ?? {};
  const target = run.targetCounts ?? {};
  const tables = [...new Set([...Object.keys(source), ...Object.keys(target)])].sort();
  if (tables.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold">{t("Restore to target", messages)}</h2>
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">{t("Table", messages)}</th>
              <th className="px-3 py-2 font-medium">{t("Source", messages)}</th>
              <th className="px-3 py-2 font-medium">{t("Target", messages)}</th>
              <th className="px-3 py-2 font-medium">{t("Difference", messages)}</th>
            </tr>
          </thead>
          <tbody>
            {tables.map((table) => {
              const from = source[table] ?? 0;
              const to = target[table] ?? 0;
              const delta = to - from;
              const ratio = Math.abs(delta) / Math.max(from, 1);
              return (
                <tr key={table} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 font-mono text-xs">{table}</td>
                  <td className="px-3 py-2 tabular-nums">{from}</td>
                  <td className="px-3 py-2 tabular-nums">{to}</td>
                  <td className={`px-3 py-2 tabular-nums ${ratio > 0.05 ? "text-destructive" : ""}`}>
                    {delta > 0 ? `+${delta}` : delta}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default async function BackupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requirePanel("admin");
  const locale = panelLocale(gate.user);
  const messages = await loadPanelMessages(locale);
  const timeZone = await loadPanelTimeZone();
  const overview = await loadBackupOverview();
  const params = await searchParams;
  const actionsEnabled = isProductionDeployment();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-semibold">{t("Backups", messages)}</h1>
        {actionsEnabled ? (
          <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
            <form action={runBackupNow}>
            <button
              type="submit"
              className="min-h-11 w-full rounded-control bg-primary px-4 text-sm font-semibold text-primary-foreground sm:w-auto"
            >
              {t("Back up now", messages)}
            </button>
          </form>
          <form action={runDrill} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              name="snapshot"
              defaultValue="latest"
              aria-label={t("Snapshot", messages)}
              className="min-h-11 w-full rounded-control border border-border bg-background px-3 text-sm sm:w-36"
            />
            <button
              type="submit"
              className="min-h-11 w-full rounded-control border border-border px-4 text-sm font-semibold sm:w-auto"
            >
              {t("Run restore drill", messages)}
            </button>
          </form>
            <form action={verifyCredentials}>
              <button
                type="submit"
                className="min-h-11 w-full rounded-control border border-border px-4 text-sm font-semibold sm:w-auto"
              >
                {t("Test credentials", messages)}
              </button>
            </form>
          </div>
        ) : (
          <p className="rounded-card border border-border bg-surface p-3 text-xs text-muted-foreground">
            {t("Backup actions are only available in production.", messages)}
          </p>
        )}
      </div>

      <PageNotice
        notice={typeof params.notice === "string" ? params.notice : undefined}
        error={typeof params.error === "string" ? params.error : undefined}
        messages={messages}
      />

      <Summary overview={overview} locale={locale} timeZone={timeZone} messages={messages} />

      {actionsEnabled ? <RestoreForm messages={messages} /> : null}
      {(() => {
        const restore = overview.runs.find(
          (run) => run.trigger === "restore" && run.targetCounts && run.sourceCounts,
        );
        return restore ? <RestoreDiff run={restore} messages={messages} /> : null;
      })()}

      <BackupsTable runs={overview.runs} locale={locale} timeZone={timeZone} messages={messages} />

      <p className="text-xs text-muted-foreground">
        {t("Without the panel, scripts/backup/backup.sh still works with the environment variables.", messages)}
      </p>
    </div>
  );
}
