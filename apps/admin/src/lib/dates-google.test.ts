import { describe, expect, it } from "vitest";
import { createSettingsEncryption } from "@027apps/core/crypto.js";
import {
  googleRedirectUri,
  readGoogleOAuthConfig,
  resolveGoogleOrigin,
} from "./dates-google";

const encryption = createSettingsEncryption(Buffer.alloc(32, 3).toString("base64"));

function dbWith(rows: Record<string, unknown>[]) {
  return {
    async query() {
      return { rows };
    },
  };
}

describe("readGoogleOAuthConfig", () => {
  it("requires both the client id and a decryptable client secret", async () => {
    const secret = (await encryption.encrypt("secret-123", "integrations.google_client_secret"))!;
    const config = await readGoogleOAuthConfig(
      dbWith([
        { key: "integrations.google_client_id", value: "client-123", value_encrypted: null },
        { key: "integrations.google_client_secret", value: null, value_encrypted: secret },
      ]),
      encryption,
    );
    expect(config).toEqual({ clientId: "client-123", clientSecret: "secret-123" });
  });

  it("returns null when a piece is missing or the key cannot decrypt it", async () => {
    expect(
      await readGoogleOAuthConfig(
        dbWith([{ key: "integrations.google_client_id", value: "client-123", value_encrypted: null }]),
        encryption,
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
      ),
    ).toBeNull();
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
  });
});
