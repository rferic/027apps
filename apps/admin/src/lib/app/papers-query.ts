import type { ExpiryStatus } from "@027apps/papers/expiry.js";
import type { PaperViewMode } from "@027apps/papers/preferences.js";
import type { DocumentState } from "@027apps/papers/renewals.js";

export type PaperSort = "expiry" | "category";

/** The PWA list's filter and order values, already validated. */
export interface PaperListQuery {
  q?: string;
  category_key?: string;
  group_key?: string;
  state?: DocumentState;
  expiry_status?: ExpiryStatus;
  view?: PaperViewMode;
  sort: PaperSort;
  include_archived: boolean;
}

const STATES: ReadonlySet<DocumentState> = new Set(["pending", "in_progress", "renewed"]);
const EXPIRY_STATUSES: ReadonlySet<ExpiryStatus> = new Set([
  "none",
  "expired",
  "due_7",
  "due_30",
  "due_60",
  "ok",
]);

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function textParam(
  value: string | string[] | undefined,
  max: number,
): string | undefined {
  const raw = firstValue(value)?.trim();
  if (!raw) return undefined;
  return raw.slice(0, max);
}

function viewParam(value: string | string[] | undefined): PaperViewMode {
  return firstValue(value) === "folders" ? "folders" : "all";
}

/** Turns `/app/papers` query parameters into a closed filter object. */
export function parsePaperListQuery(
  params: Record<string, string | string[] | undefined>,
): PaperListQuery {
  const categoryKey = textParam(params.category_key, 64);
  const groupKey = textParam(params.group_key, 64);
  const stateRaw = firstValue(params.state);
  const expiryRaw = firstValue(params.expiry_status);
  const q = textParam(params.q, 100);
  const archivedRaw = firstValue(params.include_archived);
  return {
    ...(q ? { q } : {}),
    ...(categoryKey ? { category_key: categoryKey } : {}),
    ...(groupKey ? { group_key: groupKey } : {}),
    ...(stateRaw && STATES.has(stateRaw as DocumentState)
      ? { state: stateRaw as DocumentState }
      : {}),
    ...(expiryRaw && EXPIRY_STATUSES.has(expiryRaw as ExpiryStatus)
      ? { expiry_status: expiryRaw as ExpiryStatus }
      : {}),
    view: viewParam(params.view),
    sort: firstValue(params.sort) === "category" ? "category" : "expiry",
    include_archived: archivedRaw === "1" || archivedRaw === "true",
  };
}
