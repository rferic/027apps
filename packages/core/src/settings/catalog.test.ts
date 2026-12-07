import { describe, expect, it } from 'vitest';
import { CATALOG_DEFAULTS, SETTINGS_CATALOG, SETTINGS_CATEGORIES, getSettingMeta } from './catalog';

describe('catalog shape', () => {
  it('registers the 7 categories', () => {
    expect(SETTINGS_CATEGORIES).toHaveLength(7);
    expect(SETTINGS_CATEGORIES.map((category) => category.categoryKey)).toContain('invitations');
    expect(SETTINGS_CATEGORIES.map((category) => category.categoryKey)).toContain('backups');
  });

  it('registers the 30 canonical keys', () => {
    expect(SETTINGS_CATALOG).toHaveLength(30);
  });

  it('keeps live updates off by default: every instance decides whether it pays for it', () => {
    expect(CATALOG_DEFAULTS['app.live_updates']).toBe(false);
  });

  it('keeps the live updates switch for a super_admin: turning it on bills the instance', () => {
    expect(getSettingMeta('app.live_updates')?.superAdminOnly).toBe(true);
  });

  it('defaults the member link to 48 hours', () => {
    expect(CATALOG_DEFAULTS['invitations.member_ttl_hours']).toBe(48);
  });

  it('defaults backups to hourly and the standard retention', () => {
    expect(CATALOG_DEFAULTS['backups.enabled']).toBe(true);
    expect(CATALOG_DEFAULTS['backups.every']).toBe('hourly');
    expect(CATALOG_DEFAULTS['backups.hour']).toBe(3);
    expect(CATALOG_DEFAULTS['backups.retention']).toBe('standard');
    expect(CATALOG_DEFAULTS['instance.maintenance_mode']).toBe(false);
  });

  it('requires keep_last only when retention is last-n', () => {
    const meta = getSettingMeta('backups.retention');
    expect(meta?.validateCoherence).toBeTypeOf('function');
    expect(() =>
      meta!.validateCoherence!({ 'backups.retention': 'last-n', 'backups.keep_last': 5 }),
    ).not.toThrow();
    expect(() => meta!.validateCoherence!({ 'backups.retention': 'last-n' })).toThrow(
      /keep_last/,
    );
    expect(() => meta!.validateCoherence!({ 'backups.retention': 'standard' })).not.toThrow();
  });

  it('seeds the club levels as an admin invitee starts at level 1', () => {
    expect(CATALOG_DEFAULTS['invitations.levels']).toEqual([
      { level: 1, quota: 5 },
      { level: 2, quota: 2 },
      { level: 3, quota: 1 },
    ]);
  });
});

describe('invitations.levels schema validation', () => {
  const levelsSetting = SETTINGS_CATALOG.find((s) => s.key === 'invitations.levels');
  if (!levelsSetting) {
    throw new Error('invitations.levels setting not found in catalog');
  }

  const schema = levelsSetting.schema;

  describe('accepts', () => {
    it('the seeded three levels', () => {
      expect(
        schema.safeParse([
          { level: 1, quota: 5 },
          { level: 2, quota: 2 },
          { level: 3, quota: 1 },
        ]).success,
      ).toBe(true);
    });

    it('an empty array (only administrators invite)', () => {
      expect(schema.safeParse([]).success).toBe(true);
    });

    it('a level with quota 0', () => {
      expect(schema.safeParse([{ level: 1, quota: 0 }]).success).toBe(true);
    });
  });

  describe('rejects', () => {
    it('a gap in the sequence', () => {
      expect(
        schema.safeParse([
          { level: 1, quota: 5 },
          { level: 3, quota: 1 },
        ]).success,
      ).toBe(false);
    });

    it('a repeated level', () => {
      expect(
        schema.safeParse([
          { level: 1, quota: 5 },
          { level: 1, quota: 2 },
        ]).success,
      ).toBe(false);
    });

    it('an unknown key', () => {
      expect(schema.safeParse([{ level: 1, quota: 5, name: 'x' }]).success).toBe(false);
    });

    it('a quota above 100 or below 0', () => {
      expect(schema.safeParse([{ level: 1, quota: 101 }]).success).toBe(false);
      expect(schema.safeParse([{ level: 1, quota: -1 }]).success).toBe(false);
    });

    it('more than 20 levels', () => {
      const rows = Array.from({ length: 21 }, (_, index) => ({
        level: index + 1,
        quota: 1,
      }));
      expect(schema.safeParse(rows).success).toBe(false);
    });
  });
});

describe('public_url schema validation', () => {
  const publicUrlSetting = SETTINGS_CATALOG.find((s) => s.key === 'instance.public_url');
  if (!publicUrlSetting) {
    throw new Error('instance.public_url setting not found in catalog');
  }

  const schema = publicUrlSetting.schema;

  describe('accepts', () => {
    it('https://panel.example.com', () => {
      expect(schema.parse('https://panel.example.com')).toBe('https://panel.example.com');
    });

    it('https://027apps.local', () => {
      expect(schema.parse('https://027apps.local')).toBe('https://027apps.local');
    });

    it('http://027apps.local', () => {
      expect(schema.parse('http://027apps.local')).toBe('http://027apps.local');
    });

    it('http://localhost:3003', () => {
      expect(schema.parse('http://localhost:3003')).toBe('http://localhost:3003');
    });

    it('http://127.0.0.1:3003', () => {
      expect(schema.parse('http://127.0.0.1:3003')).toBe('http://127.0.0.1:3003');
    });

    it('http://192.168.1.50:3003', () => {
      expect(schema.parse('http://192.168.1.50:3003')).toBe('http://192.168.1.50:3003');
    });

    it('http://10.0.0.5:3003', () => {
      expect(schema.parse('http://10.0.0.5:3003')).toBe('http://10.0.0.5:3003');
    });

    it('http://[::1]:3003', () => {
      expect(schema.parse('http://[::1]:3003')).toBe('http://[::1]:3003');
    });

    it('http://app.localhost', () => {
      expect(schema.parse('http://app.localhost')).toBe('http://app.localhost');
    });

    it('http://panel.test', () => {
      expect(schema.parse('http://panel.test')).toBe('http://panel.test');
    });

    it('https://panel.example.com:443', () => {
      expect(schema.parse('https://panel.example.com:443')).toBe('https://panel.example.com:443');
    });

    it('http://localhost:80', () => {
      expect(schema.parse('http://localhost:80')).toBe('http://localhost:80');
    });

    it('http://172.16.0.1', () => {
      expect(schema.parse('http://172.16.0.1')).toBe('http://172.16.0.1');
    });

    it('http://172.31.255.254', () => {
      expect(schema.parse('http://172.31.255.254')).toBe('http://172.31.255.254');
    });
  });

  describe('rejects', () => {
    it('http://panel.example.com (host público con http)', () => {
      const result = schema.safeParse('http://panel.example.com');
      expect(result.success).toBe(false);
    });

    it('http://localhost:3003/ (barra final)', () => {
      const result = schema.safeParse('http://localhost:3003/');
      expect(result.success).toBe(false);
    });

    it('https://panel.example.com/panel (path)', () => {
      const result = schema.safeParse('https://panel.example.com/panel');
      expect(result.success).toBe(false);
    });

    it('ftp://panel.example.com', () => {
      const result = schema.safeParse('ftp://panel.example.com');
      expect(result.success).toBe(false);
    });

    it('http://no-es-una-url', () => {
      const result = schema.safeParse('http://no-es-una-url');
      expect(result.success).toBe(false);
    });

    it('http://172.15.0.1 ( fuera de rango 172.16-31)', () => {
      const result = schema.safeParse('http://172.15.0.1');
      expect(result.success).toBe(false);
    });

    it('http://172.32.0.1 (fuera de rango 172.16-31)', () => {
      const result = schema.safeParse('http://172.32.0.1');
      expect(result.success).toBe(false);
    });

    it('http://localhost:3003/path (con path)', () => {
      const result = schema.safeParse('http://localhost:3003/path');
      expect(result.success).toBe(false);
    });

    it('http://localhost:3003?x=1 (con query)', () => {
      const result = schema.safeParse('http://localhost:3003?x=1');
      expect(result.success).toBe(false);
    });

    it('http://user:pass@localhost:3003 (con userinfo)', () => {
      const result = schema.safeParse('http://user:pass@localhost:3003');
      expect(result.success).toBe(false);
    });

    it('http://[::1]:3003/ (barra final en IPv6)', () => {
      const result = schema.safeParse('http://[::1]:3003/');
      expect(result.success).toBe(false);
    });

    it('https://panel.example.com:8443/ (path con puerto no por defecto)', () => {
      const result = schema.safeParse('https://panel.example.com:8443/');
      expect(result.success).toBe(false);
    });

    it('http://.local (hostname empieza con .)', () => {
      const result = schema.safeParse('http://.local');
      expect(result.success).toBe(false);
    });

    it('http://foo..local (hostname contiene ..)', () => {
      const result = schema.safeParse('http://foo..local');
      expect(result.success).toBe(false);
    });

    it('http://0x7f.0.0.1 (notación IP no canónica)', () => {
      const result = schema.safeParse('http://0x7f.0.0.1');
      expect(result.success).toBe(false);
    });

    it('http://2130706433 (integer IP)', () => {
      const result = schema.safeParse('http://2130706433');
      expect(result.success).toBe(false);
    });
  });

  describe('error message mentions https', () => {
    it('includes "https" in error message for invalid http public host', () => {
      const result = schema.safeParse('http://panel.example.com');
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].message).toMatch(/https/i);
    });
  });
});

describe('cors_allowlist schema validation', () => {
  const corsSetting = SETTINGS_CATALOG.find((s) => s.key === 'security.cors_allowlist');
  if (!corsSetting) {
    throw new Error('security.cors_allowlist setting not found in catalog');
  }

  // The array schema validates every entry with the origin schema.
  const schema = corsSetting.schema;

  function accepts(origin: string): boolean {
    return schema.safeParse([origin]).success;
  }

  describe('accepts', () => {
    it('http://localhost:3003 (single-label host, the dev origin)', () => {
      expect(accepts('http://localhost:3003')).toBe(true);
    });

    it('http://localhost (no port)', () => {
      expect(accepts('http://localhost')).toBe(true);
    });

    it('http://127.0.0.1:3003', () => {
      expect(accepts('http://127.0.0.1:3003')).toBe(true);
    });

    it('http://192.168.1.108:3003', () => {
      expect(accepts('http://192.168.1.108:3003')).toBe(true);
    });

    it('https://panel.example.com', () => {
      expect(accepts('https://panel.example.com')).toBe(true);
    });

    it('http://[::1]:3003 (IPv6 origin)', () => {
      expect(accepts('http://[::1]:3003')).toBe(true);
    });
  });

  describe('rejects', () => {
    it('localhost:3003 (missing scheme)', () => {
      expect(accepts('localhost:3003')).toBe(false);
    });

    it('http://panel.example.com/ (trailing slash)', () => {
      expect(accepts('http://panel.example.com/')).toBe(false);
    });

    it('http://example.com/path', () => {
      expect(accepts('http://example.com/path')).toBe(false);
    });

    it('http://example.com* (wildcard)', () => {
      expect(accepts('http://example.com*')).toBe(false);
    });

    it('http://example.com?q=1 (query string)', () => {
      expect(accepts('http://example.com?q=1')).toBe(false);
    });

    it('not a url', () => {
      expect(accepts('not a url')).toBe(false);
    });

    it('empty string', () => {
      expect(accepts('')).toBe(false);
    });

    it('http:// (empty host)', () => {
      expect(accepts('http://')).toBe(false);
    });

    it('ftp://example.com (not http/https)', () => {
      expect(accepts('ftp://example.com')).toBe(false);
    });
  });
});
