import { DomainError } from "@027apps/core/errors.js";
import {
  createPostgresIdempotencyStore,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "@027apps/core/api/idempotency.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { FinancesDeps } from "./members.js";
import { ruleFromRow } from "./rule-row";
import { normalizeConcept, type Rule } from "./rules";

/**
 * Rule administration for the panel (spec §10.1): list the account's learned
 * and manual rules, edit a rule's pattern or category, silence/reactivate it
 * and delete manual rules only. Changing a rule never rewrites an already
 * confirmed movement; the next extraction/confirmation uses the new values.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RuleUpdateInput {
  pattern?: string;
  category_key?: string;
  active?: boolean;
}

export interface RuleAdminDeps extends FinancesDeps {
  idempotencyStore?: IdempotencyStore;
}

function requireId(value: string, name: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  return value;
}

function run<T>(deps: FinancesDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

function nowIso(deps: FinancesDeps): string {
  return (deps.now?.() ?? new Date()).toISOString();
}

async function assertMembership(
  db: QueryClient,
  userId: string,
  accountId: string,
): Promise<void> {
  const { rows } = await db.query(
    `select 1 from module_finances.members
      where account_id = $1 and user_id = $2 and state = 'active'`,
    [accountId, userId],
  );
  if (!rows[0]) throw new DomainError("not_found");
}

const RULE_SELECT = `
  select r.id, r.account_id, r.bank_account_id, r.origin, r.pattern, r.match,
         r.amount_minor, r.category_key, r.nature, r.recurring, r.cost_type,
         r.beneficiary, r.reimbursable, r.envelope_id, r.active, r.precedence,
         r.normalization_version, r.hits, r.last_hit_at, r.learned_from,
         r.created_by, r.created_at, r.updated_at
    from module_finances.rules r
`;

/** Rules visible to the caller through active membership, optionally per account. */
export async function listRules(
  deps: FinancesDeps,
  userId: string,
  options: { accountId?: string | null } = {},
): Promise<Rule[]> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = options.accountId ? requireId(options.accountId, "account id") : null;
  if (accountId) await assertMembership(deps.db, normalizedUser, accountId);
  const { rows } = await deps.db.query(
    `${RULE_SELECT}
      join module_finances.members m
        on m.account_id = r.account_id
       and m.user_id = $1
       and m.state = 'active'
      where ($2::uuid is null or r.account_id = $2)
      order by r.pattern asc, r.updated_at desc, r.id asc`,
    [normalizedUser, accountId],
  );
  return rows.map(ruleFromRow);
}

async function loadRuleForActor(
  db: QueryClient,
  ruleId: string,
  actorId: string,
  lock: boolean,
): Promise<{ rule: Rule; role: string }> {
  const { rows } = await db.query(
    `select r.id, r.account_id, r.bank_account_id, r.origin, r.pattern, r.match,
            r.amount_minor, r.category_key, r.nature, r.recurring, r.cost_type,
            r.beneficiary, r.reimbursable, r.envelope_id, r.active, r.precedence,
            r.normalization_version, r.hits, r.last_hit_at, r.learned_from,
            r.created_by, r.created_at, r.updated_at, m.role
       from module_finances.rules r
       join module_finances.members m
         on m.account_id = r.account_id
        and m.user_id = $2
        and m.state = 'active'
      where r.id = $1
      ${lock ? "for update of r" : ""}`,
    [ruleId, actorId],
  );
  if (!rows[0]) throw new DomainError("not_found");
  const role = String(rows[0].role);
  return { rule: ruleFromRow(rows[0]), role };
}

async function validateRuleClassification(
  db: QueryClient,
  next: { category_key: string; nature: string; reimbursable: string },
  categoryChanged: boolean,
): Promise<void> {
  if (categoryChanged) {
    const { rows } = await db.query(
      "select key from module_finances.categories where key = $1 limit 1",
      [next.category_key],
    );
    if (!rows[0]) {
      throw new DomainError("validation_failed", "The category is not in the closed catalogue", {
        reason: "invalid_category",
        category_key: next.category_key,
      });
    }
  }
  if (next.category_key === "internal.transfer" && next.nature !== "transfer") {
    throw new DomainError("validation_failed", "An internal transfer must have the transfer nature", {
      reason: "invalid_nature_for_category",
    });
  }
  if (
    (next.reimbursable === "yes" || next.reimbursable === "pending") &&
    !next.category_key.startsWith("trabajo.")
  ) {
    throw new DomainError("validation_failed", "Reimbursable or pending only applies to work categories", {
      reason: "reimbursable_requires_work_category",
    });
  }
}

async function saveRuleUpdate(
  deps: RuleAdminDeps,
  actorId: string,
  ruleId: string,
  input: RuleUpdateInput,
): Promise<Rule> {
  return run(deps, async (db) => {
    const { rule, role } = await loadRuleForActor(db, ruleId, actorId, true);
    if (role === "viewer") throw new DomainError("forbidden");

    const patch: Partial<RuleUpdateInput> = {};
    if (input.pattern !== undefined) {
      if (typeof input.pattern !== "string" || input.pattern.trim() === "") {
        throw new DomainError("validation_failed", "pattern must be 1..160 characters");
      }
      const normalized = normalizeConcept(input.pattern.trim());
      if (normalized.length < 1 || normalized.length > 160) {
        throw new DomainError("validation_failed", "pattern must be 1..160 characters");
      }
      patch.pattern = normalized;
    }
    if (input.category_key !== undefined) {
      if (typeof input.category_key !== "string" || input.category_key.trim() === "") {
        throw new DomainError("validation_failed", "invalid category_key");
      }
      patch.category_key = input.category_key.trim();
    }
    if (input.active !== undefined) {
      if (typeof input.active !== "boolean") {
        throw new DomainError("validation_failed", "active must be a boolean");
      }
      patch.active = input.active;
    }
    if (Object.keys(patch).length === 0) {
      throw new DomainError("validation_failed", "At least one rule field is required");
    }

    const nextPattern = patch.pattern ?? rule.pattern;
    const nextCategory = patch.category_key ?? rule.category_key;
    const nextActive = patch.active ?? rule.active;
    const categoryChanged =
      patch.category_key !== undefined && patch.category_key !== rule.category_key;
    await validateRuleClassification(
      db,
      { category_key: nextCategory, nature: rule.nature, reimbursable: rule.reimbursable },
      categoryChanged,
    );

    if (
      nextPattern === rule.pattern &&
      nextCategory === rule.category_key &&
      nextActive === rule.active
    ) {
      return rule;
    }
    const updatedAt = nowIso(deps);
    const { rows } = await db.query(
      `update module_finances.rules
          set pattern = $2, category_key = $3, active = $4, updated_at = $5
        where id = $1 and account_id = $6
        returning id, account_id, bank_account_id, origin, pattern, match,
                  amount_minor, category_key, nature, recurring, cost_type,
                  beneficiary, reimbursable, envelope_id, active, precedence,
                  normalization_version, hits, last_hit_at, learned_from,
                  created_by, created_at, updated_at`,
      [ruleId, nextPattern, nextCategory, nextActive, updatedAt, rule.account_id],
    );
    if (!rows[0]) throw new DomainError("not_found");
    return ruleFromRow(rows[0]);
  });
}

/** Edits a rule's pattern/category or silences/reactivates it. */
export async function updateRule(
  deps: RuleAdminDeps,
  actorId: string,
  rawRuleId: string,
  input: RuleUpdateInput,
  options: { idempotencyKey?: string | null } = {},
): Promise<Rule> {
  const normalizedActor = requireId(actorId, "user id");
  const ruleId = requireId(rawRuleId, "rule id");
  const patch: RuleUpdateInput = {};
  if (input.pattern !== undefined) patch.pattern = input.pattern;
  if (input.category_key !== undefined) patch.category_key = input.category_key;
  if (input.active !== undefined) patch.active = input.active;
  if (Object.keys(patch).length === 0) {
    throw new DomainError("validation_failed", "At least one rule field is required");
  }
  const idempotencyKey = parseIdempotencyKey(options.idempotencyKey);
  if (!idempotencyKey) {
    return saveRuleUpdate(deps, normalizedActor, ruleId, patch);
  }
  const store = deps.idempotencyStore ?? createPostgresIdempotencyStore(deps.db);
  return withIdempotency(
    store,
    {
      callerKind: "delegated",
      callerId: normalizedActor,
      endpoint: `finances/rules/${ruleId}`,
      key: idempotencyKey,
    },
    { rule_id: ruleId, ...patch },
    () => saveRuleUpdate(deps, normalizedActor, ruleId, patch),
  );
}

async function deleteRuleRun(
  deps: FinancesDeps,
  actorId: string,
  ruleId: string,
): Promise<{ deleted: true }> {
  return run(deps, async (db) => {
    const { rule, role } = await loadRuleForActor(db, ruleId, actorId, true);
    if (role === "viewer") throw new DomainError("forbidden");
    if (rule.origin !== "manual") {
      throw new DomainError("conflict", "Only manual rules can be deleted", {
        reason: "rule_not_manual",
      });
    }
    await db.query("delete from module_finances.rules where id = $1 and account_id = $2", [
      ruleId,
      rule.account_id,
    ]);
    return { deleted: true };
  });
}

/** Deletes a manual rule only; learned rules are kept for audit/history. */
export async function deleteRule(
  deps: RuleAdminDeps,
  actorId: string,
  rawRuleId: string,
  options: { idempotencyKey?: string | null } = {},
): Promise<void> {
  const normalizedActor = requireId(actorId, "user id");
  const ruleId = requireId(rawRuleId, "rule id");
  const idempotencyKey = parseIdempotencyKey(options.idempotencyKey);
  if (!idempotencyKey) {
    await deleteRuleRun(deps, normalizedActor, ruleId);
    return;
  }
  const store = deps.idempotencyStore ?? createPostgresIdempotencyStore(deps.db);
  await withIdempotency(
    store,
    {
      callerKind: "delegated",
      callerId: normalizedActor,
      endpoint: `finances/rules/${ruleId}`,
      key: idempotencyKey,
    },
    { rule_id: ruleId, delete: true },
    () => deleteRuleRun(deps, normalizedActor, ruleId),
  );
}
