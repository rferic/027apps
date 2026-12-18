import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";

/**
 * Shared-account members (spec §4.10): invite by email, change role, remove,
 * leave and promote. Every write is audited in `member_events`, and every
 * operation on members passes through the same invariants:
 *
 * - only an `owner` adds, changes roles or removes;
 * - an `owner`/`member` may leave (a `viewer` only reads);
 * - an account always keeps one effective owner (`role = 'owner'`,
 *   `state = 'active'`, `user_id is not null`); demoting/removing/leaving the
 *   last one is `conflict` with `details.reason = 'last_owner'`.
 *
 * The service runs with the service-role connection after the door has checked
 * module active, grant, scope and membership. It re-checks account membership
 * and role itself: the route is not the only gate.
 */
export interface FinancesDeps {
  db: QueryClient;
  withTransaction?: <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;
  now?: () => Date;
}

export type MemberRole = "owner" | "member" | "viewer";
export type MemberState = "active" | "left" | "removed";
export type MemberEventAction = "added" | "role_changed" | "removed" | "left" | "owner_assigned";

export interface MemberView {
  id: string;
  account_id: string;
  user_id: string | null;
  role: MemberRole;
  state: MemberState;
  display_name: string;
  email: string | null;
  joined_at: string | null;
  left_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InviteMemberInput {
  email: string;
  role?: MemberRole;
}

/** Generic answer for POST members: identical whether or not the account exists. */
export const INVITE_RESPONSE_MESSAGE =
  "If that person has an account, they are now a member.";

const ROLES: readonly MemberRole[] = ["owner", "member", "viewer"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const toIso = (value: unknown): string | null =>
  value === null || value === undefined
    ? null
    : value instanceof Date
      ? value.toISOString()
      : String(value);

function parseRole(value: unknown, fallback?: MemberRole): MemberRole {
  if (value === undefined && fallback) return fallback;
  if (typeof value === "string" && (ROLES as readonly string[]).includes(value)) {
    return value as MemberRole;
  }
  throw new DomainError("validation_failed", "invalid member role");
}

function requireId(value: string, name: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  return value;
}

function nowOf(deps: FinancesDeps): Date {
  return deps.now?.() ?? new Date();
}

function run<T>(deps: FinancesDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

function toMemberView(row: Record<string, unknown>): MemberView {
  return {
    id: String(row.id),
    account_id: String(row.account_id),
    user_id: row.user_id === null || row.user_id === undefined ? null : String(row.user_id),
    role: String(row.role) as MemberRole,
    state: String(row.state) as MemberState,
    display_name: row.display_name === null || row.display_name === undefined ? "" : String(row.display_name),
    email: row.email === null || row.email === undefined ? null : String(row.email),
    joined_at: toIso(row.joined_at),
    left_at: toIso(row.left_at),
    created_at: toIso(row.created_at) ?? new Date(0).toISOString(),
    updated_at: toIso(row.updated_at) ?? new Date(0).toISOString(),
  };
}

/** Resolves an email to an active user's id, or null when no active profile matches. */
export async function findActiveUserIdByEmail(
  db: QueryClient,
  email: string,
): Promise<string | null> {
  const { rows } = await db.query(
    `select u.id
       from auth.users u
       join public.profiles p on p.id = u.id
      where lower(u.email) = lower($1)
        and p.deactivated_at is null
      limit 1`,
    [email],
  );
  return rows[0]?.id === undefined ? null : String(rows[0].id);
}

const MEMBER_SELECT = `
  select m.id, m.account_id, m.user_id, m.role, m.state,
         coalesce(p.display_name, '') as display_name,
         u.email,
         m.joined_at, m.left_at, m.created_at, m.updated_at
    from module_finances.members m
    left join public.profiles p on p.id = m.user_id
    left join auth.users u on u.id = m.user_id
`;

async function lockAccount(db: QueryClient, accountId: string): Promise<void> {
  await db.query("select pg_advisory_xact_lock(hashtext($1))", [`finances:account:${accountId}`]);
}

async function activeMembership(
  db: QueryClient,
  userId: string,
  accountId: string,
): Promise<{ id: string; role: MemberRole; user_id: string | null }> {
  const { rows } = await db.query(
    `select id, role, user_id
       from module_finances.members
      where account_id = $1 and user_id = $2 and state = 'active'`,
    [accountId, userId],
  );
  if (!rows[0]) throw new DomainError("not_found");
  return {
    id: String(rows[0].id),
    role: String(rows[0].role) as MemberRole,
    user_id: rows[0].user_id === null || rows[0].user_id === undefined ? null : String(rows[0].user_id),
  };
}

async function effectiveOwners(
  db: QueryClient,
  accountId: string,
  excludeMemberId?: string,
): Promise<number> {
  const { rows } = await db.query(
    `select count(*)::int as total
       from module_finances.members
      where account_id = $1
        and role = 'owner'
        and state = 'active'
        and user_id is not null
        and ($2::uuid is null or id <> $2::uuid)`,
    [accountId, excludeMemberId ?? null],
  );
  return Number(rows[0]?.total ?? 0);
}

async function audit(
  db: QueryClient,
  input: {
    account_id: string;
    member_id: string | null;
    action: MemberEventAction;
    actor_id: string | null;
    detail?: Record<string, string> | null;
  },
): Promise<void> {
  await db.query(
    `insert into module_finances.member_events
       (account_id, member_id, action, actor_id, detail)
     values ($1, $2, $3, $4, $5::jsonb)`,
    [
      input.account_id,
      input.member_id,
      input.action,
      input.actor_id,
      input.detail ? JSON.stringify(input.detail) : null,
    ],
  );
}

/**
 * Members of an account the caller belongs to (any active role). The panel
 * may read the members of any account (`allowNonMember`) so an admin can find
 * and assign an owner to an orphaned account.
 */
export async function listMembers(
  deps: FinancesDeps,
  userId: string,
  rawAccountId: string,
  options: { allowNonMember?: boolean } = {},
): Promise<MemberView[]> {
  const accountId = requireId(rawAccountId, "account id");
  if (!options.allowNonMember) await activeMembership(deps.db, userId, accountId);
  const { rows } = await deps.db.query(
    `${MEMBER_SELECT}
      where m.account_id = $1 and m.state = 'active'
      order by case m.role when 'owner' then 0 when 'member' then 1 else 2 end,
               m.created_at asc, m.id asc`,
    [accountId],
  );
  return rows.map(toMemberView);
}

/**
 * Adds a registered person to the account by email (owner only). A missing
 * account is not an error and produces no row: the response is the same
 * generic message whether or not the email exists, so the endpoint cannot be
 * used to probe the instance's accounts.
 */
export async function inviteMember(
  deps: FinancesDeps,
  actorId: string,
  rawAccountId: string,
  input: InviteMemberInput,
): Promise<{ message: string }> {
  const accountId = requireId(rawAccountId, "account id");
  const role = parseRole(input.role, "member");
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email)) throw new DomainError("validation_failed", "invalid email");
  return run(deps, async (db) => {
    const actor = await activeMembership(db, actorId, accountId);
    if (actor.role !== "owner") throw new DomainError("forbidden");
    await lockAccount(db, accountId);

    const targetUserId = await findActiveUserIdByEmail(db, email);
    if (!targetUserId) return { message: INVITE_RESPONSE_MESSAGE };

    const { rows: existing } = await db.query(
      `select id, role, state
         from module_finances.members
        where account_id = $1 and user_id = $2`,
      [accountId, targetUserId],
    );
    const now = nowOf(deps).toISOString();
    if (!existing[0]) {
      const { rows: created } = await db.query(
        `insert into module_finances.members
           (account_id, user_id, role, state, joined_at, created_at, updated_at)
         values ($1, $2, $3, 'active', $4, $4, $4)
         returning id`,
        [accountId, targetUserId, role, now],
      );
      await audit(db, {
        account_id: accountId,
        member_id: String(created[0]?.id),
        action: "added",
        actor_id: actorId,
        detail: { role_after: role },
      });
      return { message: INVITE_RESPONSE_MESSAGE };
    }

    const existingRow = existing[0];
    if (existingRow.state !== "active") {
      await db.query(
        `update module_finances.members
            set role = $3, state = 'active', joined_at = $4, left_at = null, updated_at = $4
          where id = $1 and account_id = $2`,
        [String(existingRow.id), accountId, role, now],
      );
      await audit(db, {
        account_id: accountId,
        member_id: String(existingRow.id),
        action: "added",
        actor_id: actorId,
        detail: { role_after: role },
      });
      return { message: INVITE_RESPONSE_MESSAGE };
    }
    const previousRole = String(existingRow.role) as MemberRole;
    if (previousRole !== role) {
      if (previousRole === "owner" && role !== "owner") {
        const others = await effectiveOwners(db, accountId, String(existingRow.id));
        if (others === 0) {
          throw new DomainError("conflict", "the last owner cannot be demoted", {
            reason: "last_owner",
          });
        }
      }
      await db.query(
        `update module_finances.members set role = $3, updated_at = $4
          where id = $1 and account_id = $2`,
        [String(existingRow.id), accountId, role, now],
      );
      await audit(db, {
        account_id: accountId,
        member_id: String(existingRow.id),
        action: "role_changed",
        actor_id: actorId,
        detail: { role_before: previousRole, role_after: role },
      });
    }
    return { message: INVITE_RESPONSE_MESSAGE };
  });
}

/** Owner changes another active member's role. The last effective owner cannot be demoted. */
export async function changeMemberRole(
  deps: FinancesDeps,
  actorId: string,
  rawAccountId: string,
  rawMemberId: string,
  rawRole: string,
): Promise<MemberView> {
  const accountId = requireId(rawAccountId, "account id");
  const memberId = requireId(rawMemberId, "member id");
  const role = parseRole(rawRole);
  return run(deps, async (db) => {
    const actor = await activeMembership(db, actorId, accountId);
    if (actor.role !== "owner") throw new DomainError("forbidden");
    await lockAccount(db, accountId);

    const { rows: targetRows } = await db.query(
      `select id, user_id, role, state
         from module_finances.members
        where id = $1 and account_id = $2 and state = 'active'`,
      [memberId, accountId],
    );
    if (!targetRows[0]) throw new DomainError("not_found");
    const target = targetRows[0];
    const before = String(target.role) as MemberRole;
    if (before === role) {
      const { rows } = await db.query(`${MEMBER_SELECT} where m.id = $1 and m.account_id = $2`, [
        memberId,
        accountId,
      ]);
      return toMemberView(rows[0]!);
    }
    const targetUserId = target.user_id === null || target.user_id === undefined ? null : String(target.user_id);
    if (before === "owner" && role !== "owner" && targetUserId !== null) {
      const others = await effectiveOwners(db, accountId, memberId);
      if (others === 0) {
        throw new DomainError("conflict", "the last owner cannot be demoted", {
          reason: "last_owner",
        });
      }
    }
    const now = nowOf(deps).toISOString();
    await db.query(
      `update module_finances.members set role = $3, updated_at = $4
        where id = $1 and account_id = $2`,
      [memberId, accountId, role, now],
    );
    await audit(db, {
      account_id: accountId,
      member_id: memberId,
      action: "role_changed",
      actor_id: actorId,
      detail: { role_before: before, role_after: role },
    });
    const { rows } = await db.query(`${MEMBER_SELECT} where m.id = $1 and m.account_id = $2`, [
      memberId,
      accountId,
    ]);
    return toMemberView(rows[0]!);
  });
}

/** Owner removes an active member. The last effective owner cannot be removed. */
export async function removeMember(
  deps: FinancesDeps,
  actorId: string,
  rawAccountId: string,
  rawMemberId: string,
): Promise<void> {
  const accountId = requireId(rawAccountId, "account id");
  const memberId = requireId(rawMemberId, "member id");
  await run(deps, async (db) => {
    const actor = await activeMembership(db, actorId, accountId);
    if (actor.role !== "owner") throw new DomainError("forbidden");
    await lockAccount(db, accountId);

    const { rows: targetRows } = await db.query(
      `select id, user_id, role
         from module_finances.members
        where id = $1 and account_id = $2 and state = 'active'`,
      [memberId, accountId],
    );
    if (!targetRows[0]) throw new DomainError("not_found");
    const target = targetRows[0];
    const targetUserId = target.user_id === null || target.user_id === undefined ? null : String(target.user_id);
    if (target.role === "owner" && targetUserId !== null) {
      const others = await effectiveOwners(db, accountId, memberId);
      if (others === 0) {
        throw new DomainError("conflict", "the last owner cannot be removed", {
          reason: "last_owner",
        });
      }
    }
    if (targetUserId === actorId) {
      throw new DomainError("conflict", "use leave to exit your own account", {
        reason: "cannot_remove_self",
      });
    }
    const now = nowOf(deps).toISOString();
    await db.query(
      `update module_finances.members
          set state = 'removed', left_at = $3, updated_at = $3
        where id = $1 and account_id = $2`,
      [memberId, accountId, now],
    );
    await audit(db, {
      account_id: accountId,
      member_id: memberId,
      action: "removed",
      actor_id: actorId,
    });
  });
}

/** An owner/member leaves; the last effective owner must transfer first. */
export async function leaveAccount(
  deps: FinancesDeps,
  userId: string,
  rawAccountId: string,
): Promise<void> {
  const accountId = requireId(rawAccountId, "account id");
  await run(deps, async (db) => {
    const actor = await activeMembership(db, userId, accountId);
    if (actor.role === "viewer") throw new DomainError("forbidden");
    await lockAccount(db, accountId);
    if (actor.role === "owner" && actor.user_id !== null) {
      const others = await effectiveOwners(db, accountId, actor.id);
      if (others === 0) {
        throw new DomainError("conflict", "the last owner must transfer before leaving", {
          reason: "last_owner",
        });
      }
    }
    const now = nowOf(deps).toISOString();
    await db.query(
      `update module_finances.members
          set state = 'left', left_at = $3, updated_at = $3
        where id = $1 and account_id = $2`,
      [actor.id, accountId, now],
    );
    await audit(db, {
      account_id: accountId,
      member_id: actor.id,
      action: "left",
      actor_id: userId,
    });
  });
}
