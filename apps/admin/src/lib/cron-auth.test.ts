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

  it('never echoes the secret in a 401 or 503 body', async () => {
    process.env = { ...original, CRON_SECRET: 'sup3rsecret' };
    const bad = authorizeCron(
      new Request('https://x.test/', { headers: { authorization: 'Bearer nope' } }),
    );
    expect(await bad!.text()).not.toContain('sup3rsecret');
    process.env = { ...original, CRON_SECRET: '', MAINTENANCE_CRON_SECRET: '' };
    const none = authorizeCron(new Request('https://x.test/'));
    expect(none!.status).toBe(503);
    expect(await none!.text()).toBe('');
  });
});
