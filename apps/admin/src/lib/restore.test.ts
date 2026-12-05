import { afterEach, describe, expect, it } from "vitest";
import {
  decryptTargetUrl,
  encryptTargetUrl,
  isProtectedTarget,
  isSameDatabase,
  normalizeTargetUrl,
  RESTORE_TARGET_SLOT,
  supabaseProjectRef,
} from "./restore";

const original = process.env;
afterEach(() => {
  process.env = { ...original };
});

describe("restore targets", () => {
  it("normalises host, port and database and ignores credentials", () => {
    expect(
      normalizeTargetUrl("postgresql://user:pass@db.example.com:6543/postgres?sslmode=require"),
    ).toBe("db.example.com:6543/postgres");
    expect(normalizeTargetUrl("postgres://x:y@DB.Example.com/postgres")).toBe(
      "db.example.com:5432/postgres",
    );
  });

  it("rejects anything that is not a Postgres URL with a database", () => {
    expect(normalizeTargetUrl("https://example.com/db")).toBeNull();
    expect(normalizeTargetUrl("postgresql://db.example.com")).toBeNull();
    expect(normalizeTargetUrl("not a url")).toBeNull();
  });

  it("detects the production database even with different credentials", () => {
    const production = "postgresql://postgres:one@db.example.com:5432/postgres";
    expect(
      isSameDatabase(production, "postgres://other:two@db.example.com/postgres"),
    ).toBe(true);
    expect(
      isSameDatabase(production, "postgresql://postgres:one@staging.example.com/postgres"),
    ).toBe(false);
    // A trailing root dot must not make production look like another database.
    expect(
      isSameDatabase(production, "postgresql://postgres:one@db.example.com.:5432/postgres"),
    ).toBe(true);
  });

  it("round-trips through the crypto port and fails closed with a wrong slot", async () => {
    process.env = {
      ...original,
      SETTINGS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    };
    const encrypted = await encryptTargetUrl("postgresql://u:p@target.example.com:5432/app");
    expect(encrypted).toMatch(/^v1:/);
    expect(encrypted).not.toContain("target.example.com");
    await expect(decryptTargetUrl(encrypted!)).resolves.toBe(
      "postgresql://u:p@target.example.com:5432/app",
    );
    // A ciphertext from another slot must not decrypt here.
    const { createSettingsEncryption } = await import("@027apps/core/crypto.js");
    const other = createSettingsEncryption(process.env.SETTINGS_ENCRYPTION_KEY!);
    const foreign = await other.encrypt("secret", "some.other.slot");
    await expect(decryptTargetUrl(foreign!)).resolves.toBeNull();
    expect(RESTORE_TARGET_SLOT).toBe("backup_restore.target_url");
  });

  it("returns null instead of throwing when the master key is missing", async () => {
    process.env = { ...original, SETTINGS_ENCRYPTION_KEY: "" };
    await expect(encryptTargetUrl("postgresql://u:p@h:5432/d")).resolves.toBeNull();
  });

  it("reads the Supabase ref from every alias of the same project", () => {
    const ref = "pmsxqwcvsvtiipgfgwdt";
    expect(supabaseProjectRef(`postgresql://postgres:x@db.${ref}.supabase.co:5432/postgres`)).toBe(ref);
    expect(
      supabaseProjectRef(`postgresql://postgres.${ref}:x@aws-0-eu-west-2.pooler.supabase.com:5432/postgres`),
    ).toBe(ref);
    expect(
      supabaseProjectRef(`postgresql://postgres.${ref}:x@aws-0-eu-west-2.pooler.supabase.com:6543/postgres`),
    ).toBe(ref);
    expect(supabaseProjectRef(`https://${ref}.supabase.co`)).toBe(ref);
    expect(supabaseProjectRef("postgresql://u:p@other.example.com:5432/db")).toBeNull();
  });

  it("rejects production through its pooler alias, and fails closed without a production URL", () => {
    const ref = "pmsxqwcvsvtiipgfgwdt";
    const production = `postgresql://postgres:x@db.${ref}.supabase.co:5432/postgres`;
    const pooler = `postgresql://postgres.${ref}:y@aws-0-eu-west-2.pooler.supabase.com:6543/postgres`;
    const target = "postgresql://postgres:z@db.newproject.supabase.co:5432/postgres";
    expect(isProtectedTarget(pooler, [ref], production)).toBe(true);
    expect(isProtectedTarget(target, [ref], production)).toBe(false);
    expect(isProtectedTarget(target, [ref], null)).toBe(true);
  });
});
