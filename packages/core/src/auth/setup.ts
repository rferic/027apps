/**
 * Setup: atomic creation of the first super_admin (ADR 0004 / core-api spec).
 *
 * The Auth user is created first; a database transaction then takes an
 * advisory lock, re-checks `requires_setup` (no ACTIVE super_admin) and
 * inserts the profile with `role='super_admin'`. If the transaction fails the
 * Auth user is deleted so no orphan is left. Re-running after a successful
 * setup → 409 `already_setup`, never leaking who was created. Counting only
 * active super_admins matches /instance's `requires_setup`: if the sole
 * super_admin is deactivated, setup is allowed again as a recovery path.
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../errors';

export interface SetupDeps {
  auth: {
    createUser(email: string, password: string): Promise<{ userId: string }>;
    deleteUser(userId: string): Promise<void>;
  };
  db: {
    query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  };
}

export interface SetupInput {
  email: string;
  password: string;
  displayName: string;
}

/**
 * Optional first-run bootstrap token (F-11): when `SETUP_BOOTSTRAP_TOKEN` is
 * configured, POST /setup/super-admin requires `x-setup-token` to match it.
 * Unset/blank keeps the open self-hosted first-run flow. Both values are hashed
 * before the constant-time comparison so length and prefix do not leak.
 */
export function setupBootstrapTokenMatches(
  provided: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  const configured = expected?.trim() ?? '';
  if (!configured) return true;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(provided ?? ''), digest(configured));
}

export async function createFirstSuperAdmin(
  deps: SetupDeps,
  input: SetupInput,
): Promise<{ userId: string; email: string }> {
  // Fast fail before touching Supabase Auth: once an active super_admin exists,
  // the closed endpoint must not create (and immediately delete) Auth users or
  // distinguish an existing email from a new one. The transaction below still
  // re-checks under the advisory lock, so a concurrent installer is safe.
  const installed = await deps.db.query(
    'SELECT id FROM public.profiles WHERE role = $1 AND deactivated_at IS NULL LIMIT 1',
    ['super_admin'],
  );
  if (installed.rows.length > 0) {
    throw new DomainError('already_setup');
  }

  const { userId } = await deps.auth.createUser(input.email, input.password);

  await deps.db.query('BEGIN');
  try {
    await deps.db.query("SELECT pg_advisory_xact_lock(hashtext('core_setup'))");

    const existing = await deps.db.query(
      'SELECT id FROM public.profiles WHERE role = $1 AND deactivated_at IS NULL LIMIT 1',
      ['super_admin'],
    );
    if (existing.rows.length > 0) {
      throw new DomainError('already_setup');
    }

    await deps.db.query(
      `INSERT INTO public.profiles (id, display_name, role)
       VALUES ($1, $2, 'super_admin')`,
      [userId, input.displayName],
    );

    await deps.db.query('COMMIT');
    return { userId, email: input.email };
  } catch (err) {
    await deps.db.query('ROLLBACK').catch(() => undefined);
    await deps.auth.deleteUser(userId).catch(() => undefined);
    throw err;
  }
}
