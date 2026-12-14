import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { FinanzasDeps } from "./members";

/**
 * Confirmed import history (spec §11.1). Reads only: every query filters by
 * active shared-account membership, so a caller never sees an import from a
 * household they do not belong to. No statement file, raw extraction or row
 * detail is stored or returned here.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ImportView {
  id: string;
  account_id: string;
  bank_account_id: string;
  period_start: string;
  period_end: string;
  currency: string;
  movements_created: number;
  movements_skipped: number;
  movements_count: number;
  ai_connector_id: string | null;
  ai_model: string | null;
  ai_prompt_version: string | null;
  checksum_ok: boolean | null;
  checksum_ack_reason: "mismatch" | "unverifiable" | null;
  created_by: string | null;
  created_at: string;
}

function requireId(value: string, name: string, code: "validation_failed" | "not_found"): string {
  if (!UUID.test(value)) throw new DomainError(code, `invalid ${name}`);
  return value;
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value ?? "");
}

function toDateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function toImportView(row: Record<string, unknown>): ImportView {
  const checksumAck = nullableString(row.checksum_ack_reason);
  return {
    id: String(row.id),
    account_id: String(row.account_id),
    bank_account_id: String(row.bank_account_id),
    period_start: toDateOnly(row.period_start),
    period_end: toDateOnly(row.period_end),
    currency: String(row.currency).trim(),
    movements_created: Number(row.movements_created ?? 0),
    movements_skipped: Number(row.movements_skipped ?? 0),
    movements_count: Number(row.movements_count ?? 0),
    ai_connector_id: nullableString(row.ai_connector_id),
    ai_model: nullableString(row.ai_model),
    ai_prompt_version: nullableString(row.ai_prompt_version),
    checksum_ok:
      row.checksum_ok === null || row.checksum_ok === undefined ? null : Boolean(row.checksum_ok),
    checksum_ack_reason:
      checksumAck === "mismatch" || checksumAck === "unverifiable" ? checksumAck : null,
    created_by: nullableString(row.created_by),
    created_at: toIso(row.created_at),
  };
}

const IMPORT_SELECT = `
  select i.id, i.account_id, i.bank_account_id, i.period_start, i.period_end, i.currency,
         i.movements_created, i.movements_skipped,
         (select count(*)::int from module_finanzas.movements mv where mv.import_id = i.id)
           as movements_count,
         i.ai_connector_id, i.ai_model, i.ai_prompt_version, i.checksum_ok,
         i.checksum_ack_reason, i.created_by, i.created_at
    from module_finanzas.imports i
    join module_finanzas.members m
      on m.account_id = i.account_id
     and m.user_id = $1
     and m.state = 'active'
`;

async function assertMember(db: QueryClient, userId: string, accountId: string): Promise<void> {
  const { rows } = await db.query(
    `select 1
       from module_finanzas.members
      where account_id = $1 and user_id = $2 and state = 'active'`,
    [accountId, userId],
  );
  if (!rows[0]) throw new DomainError("not_found");
}

/** Imports the caller can see, newest first; optionally narrowed to one account. */
export async function listImports(
  deps: FinanzasDeps,
  userId: string,
  options: { accountId?: string | null } = {},
): Promise<ImportView[]> {
  const normalizedUser = requireId(userId, "user id", "validation_failed");
  const accountId = options.accountId
    ? requireId(options.accountId, "account id", "validation_failed")
    : null;
  if (accountId) await assertMember(deps.db, normalizedUser, accountId);
  const { rows } = accountId
    ? await deps.db.query(
        `${IMPORT_SELECT}
          where i.account_id = $2
          order by i.created_at desc, i.id desc`,
        [normalizedUser, accountId],
      )
    : await deps.db.query(
        `${IMPORT_SELECT}
          order by i.created_at desc, i.id desc`,
        [normalizedUser],
      );
  return rows.map(toImportView);
}

/** One import and its movement count; a hidden or unknown id is `not_found`. */
export async function getImport(
  deps: FinanzasDeps,
  userId: string,
  rawImportId: string,
): Promise<ImportView> {
  const normalizedUser = requireId(userId, "user id", "validation_failed");
  const importId = requireId(rawImportId, "import id", "not_found");
  const { rows } = await deps.db.query(
    `${IMPORT_SELECT}
      where i.id = $2
      limit 1`,
    [normalizedUser, importId],
  );
  if (!rows[0]) throw new DomainError("not_found");
  return toImportView(rows[0]);
}
