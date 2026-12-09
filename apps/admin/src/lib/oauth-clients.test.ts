import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { oauthClientNames } from "./oauth-clients";

const URL = "http://127.0.0.1:54321";
const KEY = "service-key";

function response(body: unknown, ok = true): Response {
  return {
    ok,
    async json() {
      return body;
    },
  } as Response;
}

let previousUrl: string | undefined;
let previousKey: string | undefined;

beforeEach(() => {
  previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = KEY;
});

afterEach(() => {
  if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
  if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
});

describe("oauthClientNames", () => {
  it("maps the registered clients id to a name with the service key", async () => {
    const fetcher = vi.fn(async () =>
      response({
        clients: [
          { client_id: "client-1", client_name: "Claude" },
          { client_id: "client-2", client_name: "  " },
          { client_id: 7, client_name: "Broken" },
        ],
      }),
    );

    await expect(oauthClientNames(fetcher)).resolves.toEqual(new Map([["client-1", "Claude"]]));
    expect(fetcher).toHaveBeenCalledWith(`${URL}/auth/v1/admin/oauth/clients`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
      cache: "no-store",
    });
  });

  it("is an empty map without configuration, on a refusal or on a broken body", async () => {
    const refuse = vi.fn(async () => response({}, false));
    const broken = vi.fn(async () => response({ clients: "nope" }));
    const throws = vi.fn(async () => {
      throw new Error("network");
    });

    await expect(oauthClientNames(refuse)).resolves.toEqual(new Map());
    await expect(oauthClientNames(broken)).resolves.toEqual(new Map());
    await expect(oauthClientNames(throws)).resolves.toEqual(new Map());

    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    await expect(oauthClientNames()).resolves.toEqual(new Map());
  });
});
