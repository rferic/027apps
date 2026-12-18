/**
 * Server-side loader for the Platform → AI usage view. The page is already
 * admin-guarded; the reader only selects metadata from `ai_usage` joined to the
 * connector name and provider, never key material.
 */

import { getInfra } from "@/lib/api/door";
import {
  createPostgresAiUsageReportReader,
  readAiUsageReport,
  type AiUsageReport,
} from "@027apps/core/ai/usage-report.js";
import type { AiUsageOutcome } from "@027apps/core/ai/usage.js";
import { AI_USAGE_PAGE_SIZE, type AiUsagePageFilters } from "@/lib/ai-usage-format";

export type { AiUsageReport, AiUsagePageFilters };

export interface AiUsageLoadInput extends AiUsagePageFilters {
  outcome?: AiUsageOutcome;
  page?: number;
}

export type AiUsageResult =
  | { ok: true; report: AiUsageReport }
  | { ok: false; code?: string; requestId?: string };

function parsePage(value: number | undefined): number {
  if (!Number.isFinite(value) || (value ?? 1) < 1) return 1;
  return Math.floor(value ?? 1);
}

function dayBounds(filters: AiUsagePageFilters): { from?: Date; to?: Date } {
  return {
    ...(filters.from ? { from: new Date(`${filters.from}T00:00:00.000Z`) } : {}),
    ...(filters.to ? { to: new Date(`${filters.to}T23:59:59.999Z`) } : {}),
  };
}

export async function loadAiUsageReport(
  filters: AiUsageLoadInput = {},
): Promise<AiUsageResult> {
  try {
    const { settingsDeps } = await getInfra();
    const reader = createPostgresAiUsageReportReader(settingsDeps.db);
    const page = parsePage(filters.page);
    const report = await readAiUsageReport(reader, {
      ...dayBounds(filters),
      ...(filters.moduleKey ? { moduleKey: filters.moduleKey } : {}),
      ...(filters.connectorId ? { connectorId: filters.connectorId } : {}),
      ...(filters.outcome ? { outcome: filters.outcome } : {}),
      limit: AI_USAGE_PAGE_SIZE,
      offset: (page - 1) * AI_USAGE_PAGE_SIZE,
    });
    return { ok: true, report };
  } catch {
    return { ok: false, code: "internal" };
  }
}
