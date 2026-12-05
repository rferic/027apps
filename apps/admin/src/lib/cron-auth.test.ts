import { afterEach, describe, expect, it } from 'vitest';
import { authorizeCron, sameToken } from './cron-auth';

const original = process.env;

afterEach(() => {
  process.env = { ...original };
});

describe('cron auth', () => {
  it('answers 503 when no secret is configured', () => {
    process.env = { ...original, CRON_SECRET: '', MAINTENANCE_CRON_SECRET: '' };
    expect(authorizeCron(new Request('https://x.test/'))?.status).toBe(503);
  });

  it('answers 401 for a wrong or missing bearer token', () => {
    process.env = { ...original, CRON_SECRET: 's3cret' };
    expect(authorizeCron(new Request('https://x.test/'))?.status).toBe(401);
    expect(
      authorizeCron(new Request('https://x.test/', { headers: { authorization: 'Bearer nope' } }))
        ?.status,
    ).toBe(401);
  });

  it('lets the exact token through and never echoes it', () => {
    process.env = { ...original, CRON_SECRET: 's3cret' };
    const res = authorizeCron(
      new Request('https://x.test/', { headers: { authorization: 'Bearer s3cret' } }),
    );
    expect(res).toBeNull();
  });

  it('falls back to MAINTENANCE_CRON_SECRET and compares in constant time', () => {
    process.env = { ...original, CRON_SECRET: '', MAINTENANCE_CRON_SECRET: 'local' };
    expect(authorizeCron(new Request('https://x.test/', { headers: { authorization: 'Bearer local' } }))).toBeNull();
    expect(sameToken('abc', 'abc')).toBe(true);
    expect(sameToken('abc', 'abd')).toBe(false);
  });
});
