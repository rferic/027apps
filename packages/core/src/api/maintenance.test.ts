import { describe, expect, it } from 'vitest';
import { withDoor } from './door';
import { DomainError } from '../errors';
import type { Caller, DoorDeps, DoorOptions, LogEntry } from './types';
import type { RateLimitStorage } from './rate-limit-storage';

const session: Caller = { kind: 'session', userId: 'u1', role: 'super_admin' };
function storage(): RateLimitStorage { return { async increment() { return { count: 1 }; } }; }
function deps(on?: () => Promise<boolean>) {
  const logs: LogEntry[] = [];
  const d: DoorDeps & { logs: LogEntry[] } = { logs, rateLimitStorage: storage(), logger: (e) => logs.push(e) };
  if (on) d.maintenanceMode = on;
  return d;
}
function opts(o: Partial<DoorOptions> = {}): DoorOptions { return { scopes: [], auth: async () => session, ...o }; }
const json = (b: unknown) => ({ 'content-type': 'application/json' });
const req = (m: string, path: string, body?: unknown) =>
  new Request(`https://api.test${path}`, { method: m, headers: json(null), ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

async function run(m: string, path: string, body?: unknown, o: Partial<DoorOptions> = {}, on = true) {
  const calls: number[] = [];
  let handler = 0;
  const res = await withDoor(req(m, path, body), opts(o), deps(async () => { calls.push(1); return on; }), async () => { handler += 1; return { ok: true }; });
  return { res, calls, handler };
}

describe('maintenance guard (R10)', () => {
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    it(`blocks ${m} unconditionally`, async () => {
      const { res, handler } = await run(m, '/api/v1/resource', m === 'DELETE' ? undefined : { a: 1 });
      const b = await res.json() as any;
      expect(res.status).toBe(503);
      expect(b.error.code).toBe('maintenance');
      expect(b.error.message).toBe('Service under maintenance');
      expect(handler).toBe(0);
      expect(res.headers.get('x-request-id')).toBeTruthy();
    });
  }
  it('serves HEAD and GET', async () => {
    expect((await run('HEAD', '/api/v1/resource')).res.status).toBe(200);
    expect((await run('GET', '/api/v1/resource')).handler).toBe(1);
  });
  it('OPTIONS preflight never touches the setting', async () => {
    const { res, calls } = await run('OPTIONS', '/api/v1/resource', undefined, { cors: { allowlist: ['https://x.test'] } });
    expect(res.status).toBe(204);
    expect(calls).toEqual([]);
  });
  it('batch of only the flag passes; batch mixing other keys is blocked', async () => {
    const ok = await run('PATCH', '/api/v1/settings', { updates: [{ key: 'instance.maintenance_mode', value: false }] });
    expect(ok.res.status).toBe(200); expect(ok.handler).toBe(1);
    const bad = await run('PATCH', '/api/v1/settings', { updates: [{ key: 'instance.maintenance_mode', value: false }, { key: 'instance.name', value: 'x' }] });
    expect(bad.res.status).toBe(503); expect(bad.handler).toBe(0);
  });
  it('single key path passes, trailing slash and non-PATCH do not', async () => {
    expect((await run('PATCH', '/api/v1/settings/instance/maintenance_mode', { value: false })).handler).toBe(1);
    expect((await run('PATCH', '/api/v1/settings/instance/maintenance_mode/', { value: false })).res.status).toBe(503);
    expect((await run('POST', '/api/v1/settings/instance/maintenance_mode', { value: false })).res.status).toBe(503);
  });
  it('dot-segment tricks do not widen the exemptions', async () => {
    expect((await run('PATCH', '/api/v1/maintenance/../settings', { updates: [{ key: 'instance.name', value: 'x' }] })).res.status).toBe(503);
    expect((await run('PATCH', '/api/v1/maintenance/%2e%2e/settings', { updates: [{ key: 'instance.name', value: 'x' }] })).res.status).toBe(503);
    expect((await run('POST', '/api/v1/settings/../maintenance/x')).res.status).toBe(200); // normalizes to exempt
  });
  it('cron endpoints stay exempt for any method', async () => {
    expect((await run('POST', '/api/v1/maintenance/backup')).handler).toBe(1);
    expect((await run('DELETE', '/api/v1/maintenance/backup/run')).handler).toBe(1);
  });
  it('anonymous write never reads the setting', async () => {
    const calls: string[] = [];
    const d = deps(async () => { calls.push('db'); return true; });
    const res = await withDoor(req('POST', '/api/v1/resource', { a: 1 }), opts({ scopes: ['x:write'], auth: async () => { throw new DomainError('unauthorized'); } }), d, async () => ({ ok: true }));
    expect(res.status).toBe(401); expect(calls).toEqual([]);
  });
  it('reads the setting exactly once per unsafe request, and never for safe ones', async () => {
    const { calls } = await run('POST', '/api/v1/resource', { a: 1 });
    expect(calls).toHaveLength(1);
    const safe = await run('GET', '/api/v1/resource');
    expect(safe.calls).toHaveLength(0);
  });
  it('rate-limited write returns 429 before the setting read', async () => {
    const calls: number[] = [];
    const d = deps(async () => { calls.push(1); return true; });
    d.rateLimitStorage = { async increment() { return { count: 99 }; } };
    const res = await withDoor(req('POST', '/api/v1/resource', { a: 1 }), opts({ rateLimit: { identity: 'user', limit: 1 } }), d, async () => ({ ok: true }));
    expect(res.status).toBe(429); expect(calls).toEqual([]);
  });
});
