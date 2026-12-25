import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const createServerClientMock = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) => createServerClientMock(...args),
}));

vi.mock("@/lib/instance-gate", () => ({ entryGate: vi.fn() }));
vi.mock("@/lib/instance-state", () => ({
  readInstanceState: vi.fn(),
  proxyDatabase: vi.fn(() => ({ query: vi.fn() })),
}));
vi.mock("@/lib/app/live-limit", () => ({ checkLiveIp: vi.fn() }));

import { config, proxy } from "./proxy";
import { entryGate } from "@/lib/instance-gate";
import { readInstanceState } from "@/lib/instance-state";
import { checkLiveIp } from "@/lib/app/live-limit";

afterEach(() => {
  vi.unstubAllEnvs();
  createServerClientMock.mockReset();
  vi.mocked(entryGate).mockReset();
  vi.mocked(readInstanceState).mockReset();
  vi.mocked(checkLiveIp).mockReset();
  vi.mocked(checkLiveIp).mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
});

describe("proxy public help", () => {
  it("keeps both CSP headers without creating a Supabase client", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(new NextRequest("http://localhost/help/firebase"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(response.headers.get("content-security-policy")).toContain("object-src 'none'");
    expect(response.headers.get("content-security-policy-report-only")).toContain("default-src");
    expect(createServerClientMock).not.toHaveBeenCalled();
  });
});

describe("proxy MCP endpoints", () => {
  it("never redirects /mcp to /login and never builds a Supabase client", async () => {
    // No Supabase env: reaching the session client would throw, so a 200 here
    // proves the edge answered before verifying any cookie.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(new NextRequest("http://localhost/mcp", { method: "POST" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("leaves a module MCP endpoint to its own Bearer key", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://localhost/mcp/notnow", {
        method: "POST",
        headers: { authorization: "Bearer 027_svc_fixture" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("runs the edge for /mcp and /mcp/<module>, and skips static assets", () => {
    // The proxy test above calls the function directly, so it cannot see a
    // matcher change. The matcher source is what Next compiles into the edge
    // filter: if /mcp stopped matching, the edge would never run and the
    // endpoint would lose its CSP and its pass-through contract silently.
    const { source } = config.matcher[0];
    const matches = (path: string) => new RegExp(`^${source}$`).test(path);

    expect(matches("/mcp")).toBe(true);
    expect(matches("/mcp/notnow")).toBe(true);
    expect(matches("/_next/static/chunks/main.js")).toBe(false);
  });

  it("keeps a lookalike path such as /mcpx on the page gate", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    await expect(proxy(new NextRequest("http://localhost/mcpx"))).rejects.toThrow(
      "Supabase env vars are not configured",
    );
  });
});

describe("proxy public invitation", () => {
  it("renders an invitation page without a Supabase client", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(new NextRequest("http://localhost/invite/027_inv_abc123"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("content-security-policy-report-only")).toContain(
      "frame-ancestors 'none'",
    );
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("keeps /invite with more than one segment on the private path", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    await expect(proxy(new NextRequest("http://localhost/invite/a/b"))).rejects.toThrow(
      "Supabase env vars are not configured",
    );
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("keeps a panel route on the private path", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    await expect(proxy(new NextRequest("http://localhost/members"))).rejects.toThrow(
      "Supabase env vars are not configured",
    );
  });
});

describe("proxy session cookies", () => {
  it("hardens the session cookie on the proxy client too", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    createServerClientMock.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: null } }),
        getSession: async () => ({ data: { session: null } }),
      },
    });

    const response = await proxy(new NextRequest("http://localhost:3003/members"));

    expect(response.headers.get("content-security-policy")).toContain("connect-src 'self'");
    expect(response.headers.get("content-security-policy-report-only")).toContain(
      "connect-src 'self' https://project.supabase.co",
    );
    expect(createServerClientMock).toHaveBeenCalledTimes(1);
    const [, , options] = createServerClientMock.mock.calls[0] as [string, string, {
      cookieOptions: Record<string, unknown>;
    }];
    expect(options.cookieOptions).toMatchObject({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
  });
});

describe("proxy API session", () => {
  function browserClient() {
    const getUser = vi.fn(async () => ({ data: { user: { id: "u1" } } }));
    const getSession = vi.fn(async () => ({
      data: { session: { access_token: "access-token" } },
    }));
    createServerClientMock.mockReturnValue({ auth: { getUser, getSession } });
    return { getUser, getSession };
  }

  it("forwards the access token without verifying the JWT twice", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const { getUser, getSession } = browserClient();

    const response = await proxy(new NextRequest("http://localhost/api/v1/instance"));

    // The door verifies the JWT with `getUser`; the proxy only forwards it.
    expect(getSession).toHaveBeenCalledTimes(1);
    expect(getUser).not.toHaveBeenCalled();
    expect(response.headers.get("x-middleware-request-authorization")).toBe(
      "Bearer access-token",
    );
  });

  it("leaves the panel verification to the layout and only refreshes the cookie", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const { getUser, getSession } = browserClient();

    await proxy(new NextRequest("http://localhost/members"));

    // The panel layout verifies the session; the proxy only keeps the cookie fresh.
    expect(getUser).not.toHaveBeenCalled();
    expect(getSession).toHaveBeenCalledTimes(1);
  });

  it("verifies the session on the gated entry pages", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    vi.mocked(readInstanceState).mockResolvedValue({ installed: true, setupIncomplete: false });
    const { getUser, getSession } = browserClient();

    await proxy(new NextRequest("http://localhost/login"));

    // The entry gate decides with `hasSession`, so this page needs the check.
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(getSession).not.toHaveBeenCalled();
  });

  it("returns a retryable 503 without clearing cookies on a network failure", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    createServerClientMock.mockReturnValue({
      auth: {
        getUser: vi.fn(async () => {
          throw new TypeError("fetch failed");
        }),
        getSession: vi.fn(async () => ({ data: { session: null } })),
      },
    });

    const response = await proxy(new NextRequest("http://localhost/login"));

    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("30");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(entryGate).not.toHaveBeenCalled();
  });

  it("keeps the session classification when the refresh token is invalid", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    vi.mocked(readInstanceState).mockResolvedValue({ installed: true, setupIncomplete: false });
    createServerClientMock.mockReturnValue({
      auth: {
        getUser: vi.fn(async () => {
          throw { code: "invalid_grant", status: 400 };
        }),
        getSession: vi.fn(async () => ({ data: { session: null } })),
      },
    });

    await proxy(new NextRequest("http://localhost/login"));

    expect(entryGate).toHaveBeenCalledWith(
      "/login",
      expect.objectContaining({ hasSession: false }),
    );
  });

  it("sends no Authorization header when the cookie has no session", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    createServerClientMock.mockReturnValue({
      auth: {
        getUser: vi.fn(async () => ({ data: { user: null } })),
        getSession: vi.fn(async () => ({ data: { session: null } })),
      },
    });

    const response = await proxy(new NextRequest("http://localhost/api/v1/instance"));

    expect(response.headers.get("x-middleware-request-authorization")).toBeNull();
  });
});

describe("proxy app session", () => {
  it("redirects an anonymous visitor to /login at the edge", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    createServerClientMock.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: null } }),
        getSession: async () => ({ data: { session: null } }),
      },
    });

    const response = await proxy(new NextRequest("http://localhost/app/modules"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/login?redirect=%2Fapp%2Fmodules",
    );
  });

  it("keeps the destination and its query on the anonymous app redirect", async () => {
    // Without it a member signs in and lands on /panel (or PanelForbidden),
    // never back on the app page that asked for the session.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    createServerClientMock.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: null } }),
        getSession: async () => ({ data: { session: null } }),
      },
    });

    const response = await proxy(new NextRequest("http://localhost/app/owe-no?new=expense"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/login?redirect=%2Fapp%2Fowe-no%3Fnew%3Dexpense",
    );
  });

  it("sends an anonymous iPhone from /app to login with the destination", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    createServerClientMock.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: null } }),
        getSession: async () => ({ data: { session: null } }),
      },
    });

    const response = await proxy(
      new NextRequest("http://localhost/app", { headers: { "user-agent": IPHONE_UA } }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login?redirect=%2Fapp");
  });

  it("verifies the session for /app instead of trusting the cookie", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const getUser = vi.fn(async () => ({ data: { user: { id: "u1" } } }));
    const getSession = vi.fn(async () => ({ data: { session: null } }));
    createServerClientMock.mockReturnValue({ auth: { getUser, getSession } });

    const response = await proxy(new NextRequest("http://localhost/app"));

    expect(response.status).toBe(200);
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(getSession).not.toHaveBeenCalled();
  });

  it("keeps the offline shell public so it can be precached without a session", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(new NextRequest("http://localhost/app/offline"));

    expect(response.status).toBe(200);
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("lets a route handler below /app answer for itself instead of redirecting", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const getUser = vi.fn(async () => ({ data: { user: null } }));
    const getSession = vi.fn(async () => ({ data: { session: null } }));
    createServerClientMock.mockReturnValue({ auth: { getUser, getSession } });

    const response = await proxy(new NextRequest("http://localhost/app/api/stream"));

    // The live channel's own route decides: 401 without a session, never a 307.
    expect(response.status).toBe(200);
    expect(getSession).toHaveBeenCalledTimes(1);
    expect(getUser).not.toHaveBeenCalled();
  });
});

describe("proxy OAuth consent", () => {
  function client(user: { id: string } | null) {
    const getUser = vi.fn(async () => ({ data: { user } }));
    const getSession = vi.fn(async () => ({ data: { session: null } }));
    createServerClientMock.mockReturnValue({ auth: { getUser, getSession } });
    return { getUser, getSession };
  }

  it("answers a real 307 to /login for an anonymous visitor and keeps the authorization", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const { getUser } = client(null);

    const response = await proxy(
      new NextRequest("http://localhost:3003/oauth/consent?authorization_id=abc123"),
    );

    // The page can no longer stream a shell and answer 200 with the
    // NEXT_REDIRECT error: the edge answers before it renders.
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3003/login?redirect=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc123",
    );
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
  });

  it("lets a signed-in user reach the consent screen", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const { getUser } = client({ id: "u1" });

    const response = await proxy(
      new NextRequest("http://localhost:3003/oauth/consent?authorization_id=abc123"),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(getUser).toHaveBeenCalledTimes(1);
  });
});

const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe("proxy Android app route", () => {
  it("sends an Android request on /app to the signed APK, never back to /", async () => {
    // No Supabase env: reaching the session client would throw, so a 307 also
    // proves the edge answered before verifying anything.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://localhost/app", { headers: { "user-agent": ANDROID_UA } }),
    );

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/download/android");
    expect(new URL(response.headers.get("location")!).pathname).not.toBe("/");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("sends every page below /app to the same APK, not to the landing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://localhost/app/owe-no/11111111-1111-4111-8111-111111111111", {
        headers: { "user-agent": ANDROID_UA },
      }),
    );

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/download/android");
  });

  it("does not need a session for Android: the app is the destination", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://localhost/app", {
        headers: { "user-agent": ANDROID_UA, cookie: "sb-project-auth-token=token" },
      }),
    );

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/download/android");
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("keeps the PWA static entry points out of the redirect", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    for (const path of ["/app/sw.js", "/app/manifest.webmanifest", "/app/offline"]) {
      const response = await proxy(
        new NextRequest(`http://localhost${path}`, { headers: { "user-agent": ANDROID_UA } }),
      );

      expect(response.status, path).toBe(200);
      expect(response.headers.get("location"), path).toBeNull();
    }
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("lets the live channel answer for itself, without a page user agent", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const getUser = vi.fn(async () => ({ data: { user: null } }));
    const getSession = vi.fn(async () => ({ data: { session: null } }));
    createServerClientMock.mockReturnValue({ auth: { getUser, getSession } });

    const response = await proxy(
      new NextRequest("http://localhost/app/api/stream", {
        headers: { "user-agent": ANDROID_UA },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(getSession).toHaveBeenCalledTimes(1);
    expect(getUser).not.toHaveBeenCalled();
  });

  it("serves the client to iOS and to the desktop", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    createServerClientMock.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: { id: "u1" } } }),
        getSession: async () => ({ data: { session: null } }),
      },
    });

    for (const userAgent of [IPHONE_UA, DESKTOP_UA]) {
      const response = await proxy(
        new NextRequest("http://localhost/app", { headers: { "user-agent": userAgent } }),
      );

      expect(response.status, userAgent).toBe(200);
      expect(response.headers.get("location"), userAgent).toBeNull();
    }
  });
});

describe("proxy landing entry", () => {
  it("serves the landing to iOS with a session, never sending it to /app", async () => {
    // `/` is the public site: the owner is always signed in on this host and
    // must still see the landing. `/app` is opened from the hero instead.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://localhost/", {
        headers: { "user-agent": IPHONE_UA, cookie: "sb-project-auth-token=token" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("leaves the landing to iOS without a session", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://localhost/", {
        headers: { "user-agent": IPHONE_UA, cookie: "027_locale=en" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("serves the landing to the desktop with a session", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://localhost/", {
        headers: { "user-agent": DESKTOP_UA, cookie: "sb-project-auth-token=token" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("leaves the desktop on the landing without a session", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://localhost/", {
        headers: { "user-agent": DESKTOP_UA, cookie: "027_locale=en" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("keeps Android on its own entry at /, never sending it to /app", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://localhost/", {
        headers: { "user-agent": ANDROID_UA, cookie: "sb-project-auth-token=token" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });
});

describe("proxy live channel limit", () => {
  it("answers 429 from the edge before starting the stream function", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.mocked(checkLiveIp).mockResolvedValue({ allowed: false, retryAfterSeconds: 30 });

    const response = await proxy(
      new NextRequest(
        "http://localhost/app/api/stream?screen=owe-no&id=11111111-1111-4111-8111-111111111111",
        { headers: { "x-real-ip": "203.0.113.7" } },
      ),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("30");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(checkLiveIp).toHaveBeenCalledWith(expect.anything(), "203.0.113.7");
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("prefers x-vercel-forwarded-for on Vercel over spoofed client headers", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("VERCEL", "1");
    vi.mocked(checkLiveIp).mockResolvedValue({ allowed: false, retryAfterSeconds: 30 });

    const response = await proxy(
      new NextRequest(
        "http://localhost/app/api/stream?screen=owe-no&id=11111111-1111-4111-8111-111111111111",
        {
          headers: {
            "x-vercel-forwarded-for": "198.51.100.9, 10.0.0.1",
            "x-real-ip": "203.0.113.7",
            "x-forwarded-for": "192.0.2.5",
          },
        },
      ),
    );

    expect(response.status).toBe(429);
    expect(checkLiveIp).toHaveBeenCalledWith(expect.anything(), "198.51.100.9");
  });
});

describe("proxy cross-origin mutations", () => {
  it("rejects a cookie-authenticated API mutation from another origin before touching the session", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await proxy(
      new NextRequest("http://panel.example.com/api/v1/users/u1", {
        method: "PATCH",
        headers: {
          cookie: "sb-project-ref-auth-token=token",
          origin: "https://evil.example",
        },
      }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: { code: "forbidden", message: "Cross-origin request rejected" },
    });
    expect(createServerClientMock).not.toHaveBeenCalled();
  });
});
