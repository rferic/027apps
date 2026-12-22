import { describe, expect, it } from "vitest";
import {
  GOOGLE_CLIENT_ID_ENV,
  GOOGLE_CLIENT_ID_SETTING,
  GOOGLE_CLIENT_SECRET_ENV,
  GOOGLE_CLIENT_SECRET_SETTING,
  resolveGoogleOAuthConfig,
} from "./config";

describe("resolveGoogleOAuthConfig", () => {
  it("prefers the environment pair when both variables are set", () => {
    expect(
      resolveGoogleOAuthConfig({
        env: { GOOGLE_CLIENT_ID: " env-id ", GOOGLE_CLIENT_SECRET: " env-secret " },
        settings: { clientId: "stored-id", clientSecret: "stored-secret" },
      }),
    ).toEqual({
      configured: true,
      config: { clientId: "env-id", clientSecret: "env-secret", source: "env" },
    });
  });

  it("falls back to stored settings when the environment is absent", () => {
    expect(
      resolveGoogleOAuthConfig({
        env: {},
        settings: { clientId: "stored-id", clientSecret: "stored-secret" },
      }),
    ).toEqual({
      configured: true,
      config: { clientId: "stored-id", clientSecret: "stored-secret", source: "settings" },
    });
  });

  it("treats blank environment variables as absent", () => {
    expect(
      resolveGoogleOAuthConfig({
        env: { GOOGLE_CLIENT_ID: "   ", GOOGLE_CLIENT_SECRET: "" },
        settings: { clientId: "stored-id", clientSecret: "stored-secret" },
      }),
    ).toEqual({
      configured: true,
      config: { clientId: "stored-id", clientSecret: "stored-secret", source: "settings" },
    });
  });

  it("does not treat a partial environment pair as configured, even when settings are complete", () => {
    expect(
      resolveGoogleOAuthConfig({
        env: { GOOGLE_CLIENT_ID: "env-id" },
        settings: { clientId: "stored-id", clientSecret: "stored-secret" },
      }),
    ).toEqual({
      configured: false,
      problem: "partial_env",
      missing: [GOOGLE_CLIENT_SECRET_ENV],
    });

    expect(
      resolveGoogleOAuthConfig({
        env: { GOOGLE_CLIENT_SECRET: "env-secret" },
        settings: { clientId: "stored-id", clientSecret: "stored-secret" },
      }),
    ).toEqual({
      configured: false,
      problem: "partial_env",
      missing: [GOOGLE_CLIENT_ID_ENV],
    });
  });

  it("reports partial stored settings when the environment is absent", () => {
    expect(
      resolveGoogleOAuthConfig({
        env: {},
        settings: { clientId: "stored-id", clientSecret: "" },
      }),
    ).toEqual({
      configured: false,
      problem: "partial_settings",
      missing: [GOOGLE_CLIENT_SECRET_SETTING],
    });

    expect(
      resolveGoogleOAuthConfig({
        env: {},
        settings: { clientId: null, clientSecret: "stored-secret" },
      }),
    ).toEqual({
      configured: false,
      problem: "partial_settings",
      missing: [GOOGLE_CLIENT_ID_SETTING],
    });
  });

  it("reports missing when neither environment nor settings provide a pair", () => {
    expect(resolveGoogleOAuthConfig({ env: {}, settings: null })).toEqual({
      configured: false,
      problem: "missing",
      missing: [],
    });
    expect(
      resolveGoogleOAuthConfig({
        env: {},
        settings: { clientId: " ", clientSecret: " " },
      }),
    ).toEqual({
      configured: false,
      problem: "missing",
      missing: [],
    });
  });

  it("never echoes credential values in partial diagnostics", () => {
    const incompleteEnv = resolveGoogleOAuthConfig({
      env: { GOOGLE_CLIENT_ID: "env-id-value" },
      settings: null,
    });
    const incompleteSettings = resolveGoogleOAuthConfig({
      env: {},
      settings: { clientId: null, clientSecret: "stored-secret-value" },
    });
    expect(JSON.stringify(incompleteEnv)).not.toContain("env-id-value");
    expect(JSON.stringify(incompleteSettings)).not.toContain("stored-secret-value");
    expect(incompleteEnv).toEqual({
      configured: false,
      problem: "partial_env",
      missing: [GOOGLE_CLIENT_SECRET_ENV],
    });
    expect(incompleteSettings).toEqual({
      configured: false,
      problem: "partial_settings",
      missing: [GOOGLE_CLIENT_ID_SETTING],
    });
  });
});
