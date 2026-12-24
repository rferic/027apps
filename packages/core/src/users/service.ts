import { DomainError } from "../errors";
import { effectiveScopes } from "../auth/guard";
import { enqueueEvent } from "../realtime/service";
import type { Caller } from "../api/types";
import type { QueryClient } from "../api/rate-limit-storage";

/**
 * Users and roles (docs/superpowers/specs/2026-10-26-core-api.md §3.2).
 *
 * Invariants live here, not in the route: the root (the first super_admin
 * created by /setup) cannot be demoted or deactivated, the instance never
 * loses its last active super_admin, and an admin can never change a
 * super_admin *role*. Profile fields of a super_admin remain editable by an
 * admin, as the spec requires (`is_admin()` on PATCH).
 *
 * Role changes and deactivations run in one transaction with an advisory lock:
 * two concurrent requests cannot both pass the "last super_admin" check.
 * Conflict messages are diagnostic only; the API envelope emits the canonical
 * message for the error code, never this text.
 */
export type Role = "super_admin" | "admin" | "user";
export type UserState = "active" | "deactivated";
/** `all` is an explicit opt-out; omitting the filter defaults to active. */
export type UserStateFilter = UserState | "all";

export interface UsersDeps {
  db: QueryClient;
  /** Runs the invariants + write in one transaction (injected by the app). */
  withTransaction?: <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;
  /**
   * Drops the user's Auth sessions after a deactivation commits. The profile
   * check already blocks the API, so this is best effort cleanup and a signal
   * for the mobile apps; a failure never reverts the deactivation.
   */
  onDeactivated?: (userId: string) => Promise<void>;
  /**
   * Module-owned cleanup that runs inside the purge transaction, before
   * `auth.users` is deleted. It deletes rows a module cannot clean with an
   * `on delete` action (Google credentials, OAuth states, sensitive module
   * records), while the user id still resolves (F-04). A failure rolls the
   * purge back rather than silently retaining third-party credentials.
   */
  prePurge?: (db: QueryClient, userId: string) => Promise<void>;
}

export type UserCategory = { id: string; name: string };

export type UserView = {
  id: string;
  display_name: string;
  locale: string;
  timezone: string;
  theme: "system" | "light" | "dark";
  role: Role;
  /** Club level of a member; null for an administrator. */
  invitation_level: number | null;
  created_at: string;
  deactivated_at: string | null;
  /** Categories the profile belongs to, ordered by name. */
  categories: UserCategory[];
};

export interface UserListFilters {
  q?: string;
  role?: Role;
  /**
   * `active` (the default when omitted), `deactivated`, or `all` for no
   * state filter. A list never shows deactivated profiles by accident.
   */
  state?: UserStateFilter;
  /** Only profiles that belong to this category (already validated as a uuid). */
  category?: string;
  /** Only the direct invitees of this profile: the panel's tree per member. */
  invited_by?: string;
  limit: number;
  offset: number;
}

export interface UserList {
  users: UserView[];
  /** Profiles matching every filter (including `state`), across every page. */
  total: number;
  /**
   * Active (not deactivated) profiles matching `q` + `role`, across every
   * page. It deliberately ignores `state`: the dashboard keeps "how many are
   * active among the current search" even when the list shows deactivated
   * profiles.
   */
  active_total: number;
}

/** A module the profile may use, as the API key form needs it: key + display name. */
export type UserModule = { key: string; name: string };

export interface UserPatch {
  theme?: "system" | "light" | "dark";
  display_name?: string;
  locale?: string;
  timezone?: string;
  role?: Role;
  /** Club level; a member always has one and an administrator never does. */
  invitation_level?: number | null;
}

const ROLE_LOCK = "select pg_advisory_xact_lock(hashtext('core_users_roles'))";

const toIso = (value: unknown): string | null =>
  value instanceof Date ? value.toISOString() : typeof value === "string" ? value : null;

/**
 * `json_agg` arrives already parsed from the driver, but a text representation
 * is tolerated as well. Anything malformed is dropped instead of failing the
 * whole read; the order is guaranteed here so every caller sees the same list.
 */
function toCategories(value: unknown): UserCategory[] {
  let entries: unknown = value;
  if (typeof entries === "string") {
    try {
      entries = JSON.parse(entries);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(entries)) return [];
  const categories: UserCategory[] = [];
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.name !== "string") continue;
    categories.push({ id: row.id, name: row.name });
  }
  return categories.sort((a, b) => a.name.localeCompare(b.name));
}

/** Stored value or the safe default; the CHECK constraint keeps it valid. */
function themeOf(value: unknown): UserView["theme"] {
  return value === "light" || value === "dark" ? value : "system";
}

function toView(row: Record<string, unknown>): UserView {
  return {
    id: String(row.id),
    display_name: String(row.display_name),
    locale: String(row.locale),
    timezone: String(row.timezone),
    theme: themeOf(row.theme),
    role: row.role as Role,
    invitation_level:
      row.invite_level === null || row.invite_level === undefined
        ? null
        : Number(row.invite_level),
    created_at: toIso(row.created_at) ?? new Date(0).toISOString(),
    deactivated_at: toIso(row.deactivated_at),
    categories: toCategories(row.categories),
  };
}

/** Escape `%`, `_` and `\` so `q` is a literal ILIKE pattern. */
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, "\\$&")}%`;
}

/** One profile plus its categories, aggregated in the same query (no N+1). */
async function getUserFrom(db: QueryClient, id: string): Promise<UserView> {
  const { rows } = await db.query(
    `select p.id, p.display_name, p.locale, p.timezone, p.theme, p.role, p.invite_level,
            p.created_at, p.deactivated_at,
            coalesce(
              json_agg(json_build_object('id', c.id, 'name', c.name) order by c.name asc)
                filter (where c.id is not null),
              '[]'::json
            ) as categories
       from public.profiles p
       left join public.user_category_members m on m.user_id = p.id
       left join public.user_categories c on c.id = m.user_category_id
      where p.id = $1
      group by p.id`,
    [id],
  );
  if (!rows[0]) throw new DomainError("not_found");
  return toView(rows[0]);
}

/** The root is the first (oldest active) super_admin created by /setup. */
async function rootUserId(db: QueryClient): Promise<string | null> {
  const { rows } = await db.query(
    "select id from public.profiles where role = 'super_admin' and deactivated_at is null order by created_at asc, id asc limit 1",
  );
  return rows[0] ? String(rows[0].id) : null;
}

/**
 * The root regardless of its state: purge accepts deactivated profiles, so the
 * active-only definition would let a deactivated root be deleted.
 */
async function rootUserIdAnyState(db: QueryClient): Promise<string | null> {
  const { rows } = await db.query(
    "select id from public.profiles where role = 'super_admin' order by created_at asc, id asc limit 1",
  );
  return rows[0] ? String(rows[0].id) : null;
}

async function activeSuperAdmins(db: QueryClient): Promise<number> {
  const { rows } = await db.query(
    "select count(*)::int as n from public.profiles where role = 'super_admin' and deactivated_at is null",
  );
  return Number(rows[0]?.n ?? 0);
}

/**
 * Only a super_admin may search by email. A delegated (or service) caller with
 * `users:read` must not be able to confirm whether an address belongs to the
 * instance, so for everyone else `q` matches the display name only.
 */
function callerIsSuperAdmin(caller: Caller): boolean {
  if (caller.kind === "session") return caller.role === "super_admin";
  if (caller.kind === "service") return caller.roleCap === "super_admin";
  return false;
}

export async function listUsers(
  deps: UsersDeps,
  caller: Caller,
  filters: UserListFilters,
): Promise<UserList> {
  const pattern = filters.q ? likePattern(filters.q) : null;
  // `null` means "no state filter"; a boolean lets both queries share the SQL.
  // Omitting the filter is the safe default: active profiles only.
  const state = filters.state ?? "active";
  const active = state === "all" ? null : state === "active";
  const category = filters.category ?? null;
  const invitedBy = filters.invited_by ?? null;
  const emailSearch = callerIsSuperAdmin(caller);
  // Categories reach the page in the same query: one row per profile, never a
  // read per user. The `exists` subquery keeps the membership filter separate
  // from the join that feeds the aggregate.
  const { rows } = await deps.db.query(
    `select p.id, p.display_name, p.locale, p.timezone, p.theme, p.role, p.invite_level,
            p.created_at, p.deactivated_at,
            coalesce(
              json_agg(json_build_object('id', c.id, 'name', c.name) order by c.name asc)
                filter (where c.id is not null),
              '[]'::json
            ) as categories
       from public.profiles p
       join auth.users u on u.id = p.id
       left join public.user_category_members m on m.user_id = p.id
       left join public.user_categories c on c.id = m.user_category_id
      where ($1::text is null or p.display_name ilike $1 escape '\\'
              or ($7::boolean and u.email ilike $1 escape '\\'))
        and ($2::text is null or p.role = $2)
        and ($3::boolean is null or (p.deactivated_at is null) = $3)
        and ($4::uuid is null or exists (
              select 1 from public.user_category_members cm
               where cm.user_id = p.id and cm.user_category_id = $4))
        and ($8::uuid is null or p.invited_by = $8)
      group by p.id
      order by p.created_at asc, p.id asc
      limit $5 offset $6`,
    [pattern, filters.role ?? null, active, category, filters.limit, filters.offset, emailSearch, invitedBy],
  );
  const { rows: countRows } = await deps.db.query(
    `select count(*) filter (where ($3::boolean is null or (p.deactivated_at is null) = $3))::int as n,
            count(*) filter (where p.deactivated_at is null)::int as active_total
       from public.profiles p
       join auth.users u on u.id = p.id
      where ($1::text is null or p.display_name ilike $1 escape '\\'
              or ($5::boolean and u.email ilike $1 escape '\\'))
        and ($2::text is null or p.role = $2)
        and ($4::uuid is null or exists (
              select 1 from public.user_category_members cm
               where cm.user_id = p.id and cm.user_category_id = $4))
        and ($6::uuid is null or p.invited_by = $6)`,
    [pattern, filters.role ?? null, active, category, emailSearch, invitedBy],
  );
  return {
    users: rows.map(toView),
    total: Number(countRows[0]?.n ?? 0),
    active_total: Number(countRows[0]?.active_total ?? 0),
  };
}

export async function getUser(deps: UsersDeps, id: string): Promise<UserView> {
  return getUserFrom(deps.db, id);
}

/**
 * Profiles a caller may read: admins and instance keys see any profile, while
 * a delegated key (a machine credential for its owner) only sees its own.
 * `null` means "no restriction"; the SQL treats it as such.
 */
function callerProfileId(caller: Caller): string | null {
  if (caller.kind === "session") {
    return caller.role === "admin" || caller.role === "super_admin" ? null : caller.userId;
  }
  if (caller.kind === "service") return null;
  if (caller.kind === "delegated") return caller.userId;
  return null;
}

/**
 * GET /api/v1/users/{id}/modules — live module grants of a profile.
 *
 * One read: the profile drives the join, so a missing (or hidden) profile and
 * a profile without grants are distinguishable without a second query. Only
 * grants that are alive and point at an installed/active module count; a
 * profile with none answers an empty list, never 404.
 */
export async function listUserModules(
  deps: UsersDeps,
  caller: Caller,
  id: string,
): Promise<UserModule[]> {
  const ownId = callerProfileId(caller);
  const { rows } = await deps.db.query(
    `select m.key, m.name
       from public.profiles p
       left join public.user_modules u
         on u.user_id = p.id and u.revoked_at is null
       left join public.module_registry m
         on m.key = u.module_key and m.state in ('active', 'installed')
      where p.id = $1
        and ($2::uuid is null or p.id = $2)
      order by m.name asc`,
    [id, ownId],
  );
  if (rows.length === 0) throw new DomainError("not_found");
  const modules: UserModule[] = [];
  for (const row of rows) {
    if (typeof row.key !== "string" || typeof row.name !== "string") continue;
    modules.push({ key: row.key, name: row.name });
  }
  return modules;
}

/**
 * A level belongs to a member: a `user` always has one and an `admin`/
 * `super_admin` never does (R6). Checked on the resulting profile, so a role
 * change and a level change are validated together.
 */
function assertInvitationLevel(role: Role, level: number | null): void {
  if (role !== "user") {
    if (level !== null) {
      throw new DomainError("validation_failed", "Only a member can have an invitation level");
    }
    return;
  }
  if (level === null) {
    throw new DomainError("validation_failed", "A member needs an invitation level");
  }
  if (!Number.isInteger(level) || level < 1 || level > 20) {
    throw new DomainError("validation_failed", "invitation_level must be an integer between 1 and 20");
  }
}

async function assertRoleChangeAllowed(
  db: QueryClient,
  caller: Caller,
  current: UserView,
  nextRole: Role,
): Promise<void> {
  if (caller.kind !== "session") throw new DomainError("insufficient_scope");
  if (nextRole === current.role) return;

  // Admins manage admins/users but never change a super_admin role.
  if (caller.role === "admin") {
    if (current.role === "super_admin" || nextRole === "super_admin") {
      throw new DomainError("insufficient_scope");
    }
    return;
  }
  if (caller.role !== "super_admin") throw new DomainError("insufficient_scope");

  if ((await rootUserId(db)) === current.id) {
    throw new DomainError("conflict", "The root user cannot be demoted");
  }
  if (current.role === "super_admin" && (await activeSuperAdmins(db)) <= 1) {
    throw new DomainError("conflict", "The instance needs at least one active super_admin");
  }
}

/** One transaction with a role advisory lock (falls back to the client). */
async function withRoleLock<T>(
  deps: UsersDeps,
  fn: (db: QueryClient) => Promise<T>,
): Promise<T> {
  if (!deps.withTransaction) return fn(deps.db);
  return deps.withTransaction(async (db) => {
    await db.query("BEGIN");
    try {
      await db.query(ROLE_LOCK);
      const result = await fn(db);
      await db.query("COMMIT");
      return result;
    } catch (err) {
      await db.query("ROLLBACK").catch(() => undefined);
      throw err;
    }
  });
}

export async function updateUser(
  deps: UsersDeps,
  caller: Caller,
  id: string,
  patch: UserPatch,
): Promise<UserView> {
  if (caller.kind === 'anon') throw new DomainError('unauthorized');

  // A session or delegated key may edit its own profile (theme, language,
  // name, timezone); editing anyone else, or changing a role, still needs the
  // administration scope. The route authorizes authentication only so this
  // check can tell "self" from "someone else" without a second query.
  const scopes = effectiveScopes(caller);
  const canManageUsers = scopes.includes('users:write');
  const canEditSelf =
    (caller.kind === 'session' || caller.kind === 'delegated') &&
    caller.userId === id &&
    scopes.includes('profile:write');
  if (!canEditSelf && !canManageUsers) throw new DomainError('insufficient_scope');
  if (patch.role !== undefined && !canManageUsers) throw new DomainError('insufficient_scope');
  if (patch.invitation_level !== undefined && !canManageUsers) {
    throw new DomainError('insufficient_scope');
  }

  return withRoleLock(deps, async (db) => {
    const current = await getUserFrom(db, id);
    // Nobody edits their own privileges: an admin must not promote or demote
    // themselves through the users API, even when the root checks would pass.
    if (caller.kind === "session" && caller.userId === id && patch.role !== undefined) {
      throw new DomainError("conflict", "You cannot change your own role");
    }
    if (patch.role !== undefined) await assertRoleChangeAllowed(db, caller, current, patch.role);
    // A role change keeps the level invariant instead of failing the call the
    // panel already makes: promoting to an administrator clears the level and
    // demoting a user with no level starts it at 1. An explicit level always
    // wins, but an explicit one that contradicts the resulting role is a 400.
    // An unrelated edit (theme, name) never touches the level, so a profile that
    // predates the club tables keeps working.
    const writesLevel = patch.role !== undefined || patch.invitation_level !== undefined;
    let nextLevel = current.invitation_level;
    if (patch.invitation_level !== undefined) {
      nextLevel = patch.invitation_level;
      assertInvitationLevel(patch.role ?? current.role, nextLevel);
    } else if (patch.role !== undefined) {
      nextLevel = patch.role === "user" ? (current.invitation_level ?? 1) : null;
      assertInvitationLevel(patch.role, nextLevel);
    }

    await db.query(
      `update public.profiles
          set display_name = coalesce($2, display_name),
              locale = coalesce($3, locale),
              timezone = coalesce($4, timezone),
              theme = coalesce($5, theme),
              role = coalesce($6, role),
              invite_level = case when $7::boolean then $8::integer else invite_level end,
              updated_at = now()
        where id = $1`,
      [
        id,
        patch.display_name ?? null,
        patch.locale ?? null,
        patch.timezone ?? null,
        patch.theme ?? null,
        patch.role ?? null,
        writesLevel,
        nextLevel,
      ],
    );
    return getUserFrom(db, id);
  });
}

export async function deactivateUser(
  deps: UsersDeps,
  caller: Caller,
  id: string,
): Promise<UserView> {
  if (caller.kind !== "session" || caller.role !== "super_admin") {
    throw new DomainError("insufficient_scope");
  }
  const view = await withRoleLock(deps, async (db) => {
    const current = await getUserFrom(db, id);
    // Before the root check: self-deactivation is forbidden for everyone,
    // including the root, so the API never answers "the root…" to its own
    // account (the diagnostic would be misleading and the action still wrong).
    if (caller.kind === "session" && caller.userId === id) {
      throw new DomainError("conflict", "You cannot deactivate your own account");
    }
    if ((await rootUserId(db)) === current.id) {
      throw new DomainError("conflict", "The root user cannot be deactivated");
    }
    if (current.role === "super_admin" && (await activeSuperAdmins(db)) <= 1) {
      throw new DomainError("conflict", "The instance needs at least one active super_admin");
    }
    await db.query(
      "update public.profiles set deactivated_at = coalesce(deactivated_at, now()), updated_at = now() where id = $1",
      [id],
    );
    // Deactivation revokes machine access immediately: live credential checks
    // reject revoked keys, and devices stop receiving pushes.
    await db.query(
      "update public.api_keys set revoked_at = coalesce(revoked_at, now()) where user_id = $1 and revoked_at is null",
      [id],
    );
    await db.query(
      "update public.devices set revoked_at = coalesce(revoked_at, now()) where user_id = $1 and revoked_at is null",
      [id],
    );
    // A deactivated member cannot invite: their pending links and live QR codes
    // die inside the same transaction. Their invitees keep their accounts and
    // levels, and their grants are left alone (spec §7.6).
    await db.query(
      `update public.invitations set revoked_at = now()
        where created_by = $1 and used_at is null and revoked_at is null`,
      [id],
    );
    await db.query(
      "update public.join_codes set used_at = now() where inviter_id = $1 and used_at is null",
      [id],
    );
    const view = await getUserFrom(db, id);
    await enqueueEvent(db, {
      type: "user.deactivated",
      target: "admins",
      resource: view,
      payload: { reason: null },
    });
    return view;
  });

  // After the commit: the profile check is already the enforcement; this drops
  // the refresh sessions so the app stops retrying. A failure is logged by the
  // adapter and never reverts the deactivation.
  await deps.onDeactivated?.(id).catch(() => undefined);
  return view;
}

/**
 * POST /api/v1/users/{id}/restore — undo a soft deactivation (super_admin).
 *
 * Reactivation cannot break an invariant (the root is always safe and no
 * "last super_admin" rule can be violated by adding access back), so there is
 * no advisory lock and no conflict path beyond 404. An already active profile
 * is a 200 without a write: retrying the request is safe.
 *
 * Revoked credentials stay revoked on purpose: restoring access never
 * resurrects api keys or devices that were revoked at deactivation.
 */
export async function restoreUser(
  deps: UsersDeps,
  caller: Caller,
  id: string,
): Promise<UserView> {
  if (caller.kind !== "session" || caller.role !== "super_admin") {
    throw new DomainError("insufficient_scope");
  }
  const current = await getUserFrom(deps.db, id);
  if (current.deactivated_at === null) return current;
  await deps.db.query(
    "update public.profiles set deactivated_at = null, updated_at = now() where id = $1",
    [id],
  );
  return getUserFrom(deps.db, id);
}

/**
 * DELETE /api/v1/users/{id}/purge — physical deletion (super_admin, irreversible).
 *
 * Only a deactivated profile can be purged: the explicit prior deactivation is
 * what keeps this apart from a single accidental click. The root and the last
 * active super_admin can never be purged, and nobody purges their own account.
 *
 * One transaction with the same role advisory lock as deactivation: the
 * references that would block `delete from auth.users` are nulled first, so the
 * profile, its devices and its own keys fall by cascade. The attribution of
 * history (settings, translations, invitations, categories and module grants)
 * survives without an actor; that is the audit trail this operation discards.
 */
export async function purgeUser(
  deps: UsersDeps,
  caller: Caller,
  id: string,
): Promise<void> {
  if (caller.kind !== "session" || caller.role !== "super_admin") {
    throw new DomainError("insufficient_scope");
  }
  await withRoleLock(deps, async (db) => {
    const current = await getUserFrom(db, id);
    // Self first: the diagnostic never says "the root…" to the root itself.
    if (caller.kind === "session" && caller.userId === id) {
      throw new DomainError("conflict", "You cannot delete your own account");
    }
    if ((await rootUserIdAnyState(db)) === current.id) {
      throw new DomainError("conflict", "The root user cannot be deleted");
    }
    if (current.role === "super_admin" && (await activeSuperAdmins(db)) <= 1) {
      throw new DomainError("conflict", "The instance needs at least one active super_admin");
    }
    if (current.deactivated_at === null) {
      throw new DomainError("conflict", "Deactivate the member before deleting it");
    }

    // Before the attribution is nulled: pending invitations are revoked and
    // live QR codes are consumed. Their invitees stay behind with
    // `invited_by = null` when the profile row disappears (spec §7.6).
    await db.query(
      `update public.invitations set revoked_at = now()
        where created_by = $1 and used_at is null and revoked_at is null`,
      [id],
    );
    await db.query(
      "update public.join_codes set used_at = now() where inviter_id = $1 and used_at is null",
      [id],
    );

    // Null every actor reference that has no ON DELETE action. A single
    // transaction keeps the database from being left half-purged on failure.
    await db.query(
      "update public.settings set updated_by = null, updated_by_key = null where updated_by = $1",
      [id],
    );
    await db.query("update public.api_keys set created_by = null where created_by = $1", [id]);
    await db.query("update public.invitations set created_by = null where created_by = $1", [id]);
    await db.query("update public.translations set updated_by = null where updated_by = $1", [id]);
    await db.query("update public.user_categories set created_by = null where created_by = $1", [id]);
    await db.query("update public.user_modules set granted_by = null where granted_by = $1", [id]);
    await db.query(
      "update public.user_category_modules set assigned_by = null where assigned_by = $1",
      [id],
    );

    // The profile's own delegated keys also fall by cascade; any history that
    // points at those keys (a delegated admin key acted as the author) would
    // otherwise block the delete after the profile is gone.
    const ownKeys = "select id from public.api_keys where user_id = $1";
    await db.query(
      `update public.settings set updated_by_key = null where updated_by_key in (${ownKeys})`,
      [id],
    );
    await db.query(
      `update public.user_categories set created_by_key = null where created_by_key in (${ownKeys})`,
      [id],
    );
    await db.query(
      `update public.invitations set created_by_key = null where created_by_key in (${ownKeys})`,
      [id],
    );
    await db.query(
      `update public.user_modules set granted_by_key = null where granted_by_key in (${ownKeys})`,
      [id],
    );
    await db.query(
      `update public.user_category_modules set assigned_by_key = null where assigned_by_key in (${ownKeys})`,
      [id],
    );

    // A module owns records Core cannot clean through `on delete` (Google
    // credentials, OAuth states, sensitive rows): run its pre-purge hook inside
    // this transaction, while the user id still resolves, before `auth.users`
    // is deleted (F-04). A failure rolls the purge back instead of leaving
    // third-party credentials behind.
    await deps.prePurge?.(db, id);

    // `profiles`, `devices` and the user's own (delegated) keys cascade.
    await db.query("delete from auth.users where id = $1", [id]);
  });
}
