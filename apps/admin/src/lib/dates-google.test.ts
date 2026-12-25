import { describe, expect, it, vi } from "vitest";
import { createSettingsEncryption } from "@027apps/core/crypto.js";
import {
  createGoogleRuntime,
  googleRedirectUri,
  readGoogleOAuthConfig,
  readGoogleOAuthConfigResolution,
  resolveGoogleOrigin,
} from "./dates-google";

const encryption = createSettingsEncryption(Buffer.alloc(32, 3).toString("base64"));

function dbWith(rows: Record<string, unknown>[]) {
  return {
    query: vi.fn(async () => ({ rows })),
  };
}

describe("readGoogleOAuthConfig", () => {
  it("uses the deployment environment pair without reading stored settings", async () => {
    const db = dbWith([]);
    const config = await readGoogleOAuthConfig(db, encryption, {
      GOOGLE_CLIENT_ID: " env-client ",
      GOOGLE_CLIENT_SECRET: " env-secret ",
    });

    expect(config).toEqual({ clientId: "env-client", clientSecret: "env-secret" });
    expect(db.query).not.toHaveBeenCalled();
  });

  it("prefers env over stored settings when both are set", async () => {
    const secret = (await encryption.encrypt("stored-secret", "integrations.google_client_secret"))!;
    const db = dbWith([
      { key: "integrations.google_client_id", value: "stored-client", value_encrypted: null },
      { key: "integrations.google_client_secret", value: null, value_encrypted: secret },
    ]);
    const config = await readGoogleOAuthConfig(db, encryption, {
      GOOGLE_CLIENT_ID: "env-client",
      GOOGLE_CLIENT_SECRET: "env-secret",
    });

    expect(config).toEqual({ clientId: "env-client", clientSecret: "env-secret" });
    expect(db.query).not.toHaveBeenCalled();
  });

  it("falls back to the encrypted stored settings when env is absent", async () => {
    const secret = (await encryption.encrypt("secret-123", "integrations.google_client_secret"))!;
    const config = await readGoogleOAuthConfig(
      dbWith([
        { key: "integrations.google_client_id", value: "client-123", value_encrypted: null },
        { key: "integrations.google_client_secret", value: null, value_encrypted: secret },
      ]),
      encryption,
      {},
    );
    expect(config).toEqual({ clientId: "client-123", clientSecret: "secret-123" });
  });

  it("requires both stored values and a key that decrypts the secret", async () => {
    expect(
      await readGoogleOAuthConfig(
        dbWith([{ key: "integrations.google_client_id", value: "client-123", value_encrypted: null }]),
        encryption,
        {},
      ),
    ).toBeNull();
    const secret = (await encryption.encrypt("secret-123", "integrations.google_client_secret"))!;
    expect(
      await readGoogleOAuthConfig(
        dbWith([
          { key: "integrations.google_client_id", value: "client-123" },
          { key: "integrations.google_client_secret", value_encrypted: secret },
        ]),
        null,
        {},
      ),
    ).toBeNull();
    const otherKey = createSettingsEncryption(Buffer.alloc(32, 9).toString("base64"));
    expect(
      await readGoogleOAuthConfig(
        dbWith([
          { key: "integrations.google_client_id", value: "client-123" },
          { key: "integrations.google_client_secret", value_encrypted: secret },
        ]),
        otherKey,
        {},
      ),
    ).toBeNull();
  });
});

describe("readGoogleOAuthConfigResolution", () => {
  it("reports a partial env pair as not configured without falling back to stored settings", async () => {
    const secret = (await encryption.encrypt("stored-secret", "integrations.google_client_secret"))!;
    const db = dbWith([
      { key: "integrations.google_client_id", value: "stored-client", value_encrypted: null },
      { key: "integrations.google_client_secret", value: null, value_encrypted: secret },
    ]);
    const env = { GOOGLE_CLIENT_ID: "env-client" };

    const resolution = await readGoogleOAuthConfigResolution(db, encryption, env);

    expect(resolution).toEqual({
      configured: false,
      problem: "partial_env",
      missing: ["GOOGLE_CLIENT_SECRET"],
    });
    expect(JSON.stringify(resolution)).not.toContain("env-client");
    expect(db.query).not.toHaveBeenCalled();
    expect(await readGoogleOAuthConfig(db, encryption, env)).toBeNull();
  });

  it("reports partial stored settings clearly when env is absent", async () => {
    const resolution = await readGoogleOAuthConfigResolution(
      dbWith([
        { key: "integrations.google_client_id", value: "client-123", value_encrypted: null },
      ]),
      encryption,
      {},
    );

    expect(resolution).toEqual({
      configured: false,
      problem: "partial_settings",
      missing: ["integrations.google_client_secret"],
    });
  });

  it("returns the source of a configured client without exposing it in diagnostics", async () => {
    const resolution = await readGoogleOAuthConfigResolution(dbWith([]), encryption, {
      GOOGLE_CLIENT_ID: "env-client",
      GOOGLE_CLIENT_SECRET: "env-secret",
    });

    expect(resolution).toEqual({
      configured: true,
      config: { clientId: "env-client", clientSecret: "env-secret", source: "env" },
    });
  });
});

describe("createGoogleRuntime", () => {
  it("builds the runtime from environment configuration with no stored settings", async () => {
    const runtime = await createGoogleRuntime({
      db: dbWith([]),
      encryption,
      env: { GOOGLE_CLIENT_ID: "env-client", GOOGLE_CLIENT_SECRET: "env-secret" },
    });

    expect(runtime?.config).toEqual({ clientId: "env-client", clientSecret: "env-secret" });
    expect(runtime?.deps.clientId).toBe("env-client");
    expect(runtime?.deps.clientSecret).toBe("env-secret");
  });

  it("returns null when only one environment variable is set", async () => {
    const runtime = await createGoogleRuntime({
      db: dbWith([]),
      encryption,
      env: { GOOGLE_CLIENT_SECRET: "env-secret" },
    });
    expect(runtime).toBeNull();
  });
});

describe("redirect origin", () => {
  it("builds the callback URI from the instance public URL when set", async () => {
    const origin = await resolveGoogleOrigin(
      dbWith([{ value: "https://family.example.com/" }]),
      "http://localhost:3003",
    );
    expect(origin).toBe("https://family.example.com");
    expect(googleRedirectUri(origin)).toBe(
      "https://family.example.com/api/v1/dates/google/callback",
    );
  });

  it("falls back to the request origin for local development", async () => {
    const origin = await resolveGoogleOrigin(dbWith([]), "http://localhost:3003");
    expect(origin).toBe("http://localhost:3003");
    expect(googleRedirectUri(origin)).toBe(
      "http://localhost:3003/api/v1/dates/google/callback",
    );
  });
});
