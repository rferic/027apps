import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MESSAGES,
  DomainError,
  httpStatusFor,
  toEnvelope,
  type DomainErrorCode,
} from './errors';

const CODES: DomainErrorCode[] = [
  'validation_failed',
  'unauthorized',
  'insufficient_scope',
  'forbidden',
  'not_found',
  'conflict',
  'rate_limited',
  'maintenance',
  'already_setup',
  'invitation_expired',
  'invitation_used',
  'invitation_not_expired',
  'invitation_not_renewable',
  'invitation_quota_exhausted',
  'invitation_quota_available',
  'invitation_inviter_inactive',
  'request_pending',
  'request_resolved',
  'join_code_used',
  'existing_account_signin_required',
  'currency_not_enabled',
  'locale_not_available',
  'cors_origin_not_allowed',
  'payload_too_large',
  'currency_is_default',
  'owner_cannot_leave',
  'owner_protected',
  'occurrence_not_found',
  'occurrence_open',
  'occurrence_closed',
  'snooze_limit_reached',
  'routine_paused',
  'source_managed',
  'expiry_not_advanced',
  'category_not_found',
  'invalid_renewal_transition',
  'document_archived',
  'alerts_require_expiry',
  'event_link_unavailable',
  'event_link_no_access',
  'event_link_invalid_input',
  'event_link_source_mismatch',
  'event_link_sync_failed',
  'internal',
];

describe('DEFAULT_MESSAGES', () => {
  it('has one English message per code', () => {
    expect(Object.keys(DEFAULT_MESSAGES).sort()).toEqual([...CODES].sort());
    for (const code of CODES) expect(DEFAULT_MESSAGES[code]).toMatch(/\S/);
  });
});

describe('DomainError', () => {
  it('carries the code and defaults the message to the catalogue', () => {
    const err = new DomainError('not_found');
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('DomainError');
    expect(err.code).toBe('not_found');
    expect(err.message).toBe(DEFAULT_MESSAGES.not_found);
    expect(err.details).toBeUndefined();
  });

  it('keeps custom details', () => {
    const details = { field: 'email', rule: 'email' };
    const err = new DomainError('validation_failed', undefined, details);
    expect(err.details).toEqual(details);
  });
});

describe('httpStatusFor', () => {
  it('maps each code to its HTTP status', () => {
    expect(httpStatusFor('validation_failed')).toBe(400);
    expect(httpStatusFor('unauthorized')).toBe(401);
    expect(httpStatusFor('insufficient_scope')).toBe(403);
    expect(httpStatusFor('forbidden')).toBe(403);
    expect(httpStatusFor('not_found')).toBe(404);
    expect(httpStatusFor('conflict')).toBe(409);
    expect(httpStatusFor('already_setup')).toBe(409);
    expect(httpStatusFor('rate_limited')).toBe(429);
    expect(httpStatusFor('currency_not_enabled')).toBe(400);
    expect(httpStatusFor('locale_not_available')).toBe(400);
    expect(httpStatusFor('cors_origin_not_allowed')).toBe(403);
    expect(httpStatusFor('payload_too_large')).toBe(413);
    expect(httpStatusFor('currency_is_default')).toBe(409);
    expect(httpStatusFor('owner_cannot_leave')).toBe(409);
    expect(httpStatusFor('owner_protected')).toBe(409);
    expect(httpStatusFor('occurrence_not_found')).toBe(404);
    expect(httpStatusFor('occurrence_open')).toBe(409);
    expect(httpStatusFor('occurrence_closed')).toBe(409);
    expect(httpStatusFor('snooze_limit_reached')).toBe(409);
    expect(httpStatusFor('routine_paused')).toBe(409);
    expect(httpStatusFor('source_managed')).toBe(409);
    expect(httpStatusFor('expiry_not_advanced')).toBe(400);
    expect(httpStatusFor('category_not_found')).toBe(400);
    expect(httpStatusFor('invalid_renewal_transition')).toBe(409);
    expect(httpStatusFor('document_archived')).toBe(409);
    expect(httpStatusFor('alerts_require_expiry')).toBe(400);
    expect(httpStatusFor('event_link_unavailable')).toBe(503);
    expect(httpStatusFor('event_link_no_access')).toBe(403);
    expect(httpStatusFor('event_link_invalid_input')).toBe(400);
    expect(httpStatusFor('event_link_source_mismatch')).toBe(400);
    expect(httpStatusFor('event_link_sync_failed')).toBe(409);
    expect(httpStatusFor('internal')).toBe(500);
  });
});

describe('toEnvelope', () => {
  it('produces the ADR 0007 envelope for every domain code', () => {
    for (const code of CODES) {
      const envelope = toEnvelope(new DomainError(code), 'rid-123');
      expect(Object.keys(envelope)).toEqual(['error']);
      expect(envelope.error.code).toBe(code);
      expect(envelope.error.message).toBe(DEFAULT_MESSAGES[code]);
      expect(envelope.error.request_id).toBe('rid-123');
      expect(envelope.error).not.toHaveProperty('details');
    }
  });

  it('forwards validation details', () => {
    const details = { formErrors: [], fieldErrors: { email: ['must be a valid email'] } };
    const envelope = toEnvelope(new DomainError('validation_failed', undefined, details), 'rid');
    expect(envelope.error.details).toEqual(details);
  });

  it('never leaks stack, SQL or internal paths from a DomainError message', () => {
    const err = new DomainError('internal', 'SELECT * FROM users; at /src/db.ts:42');
    err.stack = 'Error: boom\n    at /src/secret.ts:1:1';
    const envelope = toEnvelope(err, 'rid');
    const serialized = JSON.stringify(envelope);
    expect(envelope.error.message).toBe(DEFAULT_MESSAGES.internal);
    expect(serialized).not.toContain('SELECT');
    expect(serialized).not.toContain('/src/');
    expect(serialized).not.toContain('secret');
    expect(serialized).not.toContain('stack');
  });

  it('ignores extra enumerable properties attached to the error', () => {
    const err = new DomainError('not_found');
    (err as unknown as Record<string, unknown>).sql = 'SELECT 1';
    (err as unknown as Record<string, unknown>).path = '/internal/db.ts';
    const envelope = toEnvelope(err, 'rid');
    expect(JSON.stringify(envelope)).not.toContain('SELECT');
    expect(JSON.stringify(envelope)).not.toContain('/internal/');
  });

  it('maps unknown errors to internal without internals', () => {
    const envelope = toEnvelope(new Error('SQLSTATE 23505 at /src/db.ts'), 'rid');
    expect(envelope.error.code).toBe('internal');
    expect(envelope.error.message).toBe(DEFAULT_MESSAGES.internal);
    expect(JSON.stringify(envelope)).not.toContain('SQLSTATE');
    expect(JSON.stringify(envelope)).not.toContain('/src/');
  });

  it('maps non-Error throws to internal', () => {
    const envelope = toEnvelope('boom', 'rid');
    expect(envelope.error.code).toBe('internal');
    expect(envelope.error.message).toBe(DEFAULT_MESSAGES.internal);
  });
});
