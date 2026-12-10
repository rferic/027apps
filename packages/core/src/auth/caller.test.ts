import { describe, expect, it, vi } from 'vitest';
import { SignJWT } from 'jose';
import { DomainError } from '../errors';
import { resolveCaller, type ApiKeyTokenPort, type ProfilesPort } from './caller';

const JWT_SECRET = new TextEncoder().encode('caller-test-secret-with-enough-entropy');

/** A Supabase-shaped JWT; `client_id` is what only an OAuth client token carries. */
async function jwt(claims: Record<string, unknown> = {}): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('u1')
    .sign(JWT_SECRET);
}

function sessionFor(user = { id: 'u1', email: 'a@test.local' }) {
  return { getUser: vi.fn(async () => ({ data: { user }, error: null })) };
}

const profiles: ProfilesPort = {
  getRole: vi.fn(async () => 'user' as const),
  isActive: vi.fn(async () => true),
};

function apiKeys(resolution: Awaited<ReturnType<ApiKeyTokenPort['resolve']>>): ApiKeyTokenPort {
  return { resolve: vi.fn(async () => resolution) };
}

const unusedSupabase = {
  getUser: vi.fn(async () => ({ data: { user: null }, error: { message: 'unused' } })),
};

function request(token: string): Request {
  return new Request('http://local/api/v1/me', {
    headers: { authorization: `Bearer ${token}` },
  });
}

describe('resolveCaller — machine tokens', () => {
  it('resolves a service key to a service caller with its role cap', async () => {
    const port = apiKeys({
      id: 'k1',
      kind: 'service',
      scopes: ['users:read'],
      roleCap: 'admin',
      userId: null,
    });
    const caller = await resolveCaller(request('027_svc_abc'), {
      supabase: unusedSupabase,
      profiles,
      apiKeys: port,
    });

    expect(port.resolve).toHaveBeenCalledWith('027_svc_abc');
    expect(caller).toEqual({
      kind: 'service',
      keyId: 'k1',
      scopes: ['users:read'],
      roleCap: 'admin',
    });
  });

  it('resolves a delegated key as a plain user even when the owner is an admin', async () => {
    const port = apiKeys({
      id: 'k2',
      kind: 'delegated',
      scopes: ['profile:read'],
      roleCap: null,
      userId: 'u1',
    });
    const caller = await resolveCaller(request('027_usr_abc'), {
      supabase: unusedSupabase,
      profiles: {
        getRole: vi.fn(async () => 'admin' as const),
        isActive: vi.fn(async () => true),
      },
      apiKeys: port,
    });

    expect(caller).toEqual({
      kind: 'delegated',
      keyId: 'k2',
      scopes: ['profile:read'],
      roleCap: 'user',
      userId: 'u1',
    });
  });

  it('rejects a revoked, expired or unknown key as 401', async () => {
    await expect(
      resolveCaller(request('027_svc_abc'), {
        supabase: unusedSupabase,
        profiles,
        apiKeys: apiKeys(null),
      }),
    ).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('rejects a delegated key whose owner is deactivated', async () => {
    await expect(
      resolveCaller(request('027_usr_abc'), {
        supabase: unusedSupabase,
        profiles: {
          getRole: vi.fn(async () => 'user' as const),
          isActive: vi.fn(async () => false),
        },
        apiKeys: apiKeys({
          id: 'k3',
          kind: 'delegated',
          scopes: [],
          roleCap: null,
          userId: 'u2',
        }),
      }),
    ).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('fails closed when the machine-token port is not configured', async () => {
    await expect(
      resolveCaller(request('027_usr_abc'), { supabase: unusedSupabase, profiles }),
    ).rejects.toBeInstanceOf(DomainError);
  });
});

describe('resolveCaller — an OAuth client token is MCP-only', () => {
  it('refuses a client_id token with 403 forbidden, never as a session', async () => {
    const getRole = vi.fn(async () => 'user' as const);
    const isActive = vi.fn(async () => true);

    await expect(
      resolveCaller(request(await jwt({ client_id: 'client-1' })), {
        supabase: sessionFor(),
        profiles: { getRole, isActive },
      }),
    ).rejects.toMatchObject({
      code: 'forbidden',
      message: 'This credential is only valid on the MCP endpoint',
    });
    // Refused before the profile is even read: it never became a session.
    expect(getRole).not.toHaveBeenCalled();
    expect(isActive).not.toHaveBeenCalled();
  });

  it('still resolves a session JWT without client_id', async () => {
    const caller = await resolveCaller(request(await jwt()), {
      supabase: sessionFor(),
      profiles,
    });

    expect(caller).toEqual({ kind: 'session', userId: 'u1', role: 'user' });
  });

  it('still resolves an API key without treating it as a JWT', async () => {
    const supabase = {
      getUser: vi.fn(async () => {
        throw new Error('the session path must not run for an API key');
      }),
    };

    const caller = await resolveCaller(request('027_svc_abc'), {
      supabase,
      profiles,
      apiKeys: apiKeys({
        id: 'k1',
        kind: 'service',
        scopes: [],
        roleCap: 'admin',
        userId: null,
      }),
    });

    expect(caller).toMatchObject({ kind: 'service', keyId: 'k1' });
    expect(supabase.getUser).not.toHaveBeenCalled();
  });
});

describe('resolveCaller — a flaky auth service is not a revoked session', () => {
  const user = { id: 'u1', email: 'a@test.local' };

  function supabaseReturning(error: { message: string; status?: number } | null) {
    return {
      getUser: vi.fn(async () => ({ data: { user: error ? null : user }, error })),
    };
  }

  function supabaseThrowing() {
    return {
      getUser: vi.fn(async () => {
        throw new Error('socket hang up');
      }),
    };
  }

  it('answers internal on a 5xx from the auth service', async () => {
    await expect(
      resolveCaller(request('jwt'), {
        supabase: supabaseReturning({ message: 'upstream error', status: 503 }),
        profiles,
      }),
    ).rejects.toMatchObject({ code: 'internal' });
  });

  it('answers internal on a rate limit, never unauthorized', async () => {
    await expect(
      resolveCaller(request('jwt'), {
        supabase: supabaseReturning({ message: 'too many requests', status: 429 }),
        profiles,
      }),
    ).rejects.toMatchObject({ code: 'internal' });
  });

  it('answers internal when the auth service does not answer at all', async () => {
    await expect(
      resolveCaller(request('jwt'), {
        supabase: supabaseThrowing(),
        profiles,
      }),
    ).rejects.toMatchObject({ code: 'internal' });
  });

  it('still answers unauthorized when the token itself is rejected', async () => {
    await expect(
      resolveCaller(request('jwt'), {
        supabase: supabaseReturning({ message: 'invalid JWT', status: 403 }),
        profiles,
      }),
    ).rejects.toMatchObject({ code: 'unauthorized' });
  });
});
