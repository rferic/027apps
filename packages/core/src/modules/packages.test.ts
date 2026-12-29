import { readFileSync, readdirSync, existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertSafeModuleSql, manifestDigest, sha256, validateManifest } from "./manifest";
import { discoverModulePackages } from "./packages";

/**
 * Every package in the workspace must be installable as shipped: the manifest
 * validates, the digests match the SQL on disk and the docs by capability name
 * every scope, setting, event and channel. The installer repeats these checks,
 * so a broken package fails here before it reaches an instance.
 */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../../packages");

function packages(): Array<{ key: string; dir: string }> {
  return readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ key: entry.name, dir: join(ROOT, entry.name) }))
    .filter((entry) => existsSync(join(entry.dir, "manifest.json")));
}

describe("module packages", () => {
  it("finds the packages this repository ships", () => {
    const keys = packages().map((entry) => entry.key);
    expect(keys).toContain("fixture");
    expect(keys).toContain("owe-no");
    expect(keys).toContain("finances");
  });

  for (const { key, dir } of packages()) {
    it(`${key} validates, matches its SQL digests and documents every capability`, () => {
      const manifest = validateManifest(
        JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")),
      );
      expect(manifest.key).toBe(key);

      for (const migration of manifest.migrations) {
        const up = readFileSync(join(dir, migration.up), "utf8");
        const down = readFileSync(join(dir, migration.down), "utf8");
        expect(sha256(up)).toBe(migration.digest);
        expect(sha256(down)).toBe(migration.down_digest);
        expect(() => assertSafeModuleSql(up, key)).not.toThrow();
        expect(() => assertSafeModuleSql(down, key)).not.toThrow();
      }

      const read = (path: string) => readFileSync(join(dir, path), "utf8");
      expect(read(manifest.docs.readme).trim().length).toBeGreaterThan(0);
      if (manifest.docs.api) {
        const api = read(manifest.docs.api);
        for (const scope of manifest.scopes) expect(api).toContain(scope);
      }
      if (manifest.docs.settings) {
        const settings = read(manifest.docs.settings);
        for (const group of manifest.settings) {
          for (const setting of group.settings) expect(settings).toContain(setting.key);
        }
      }
      if (manifest.docs.events) {
        const events = read(manifest.docs.events);
        for (const event of manifest.events) expect(events).toContain(event.type);
        for (const channel of manifest.channels) expect(events).toContain(channel.pattern);
      }

      // A module that declares locales ships a flat map for each of them.
      for (const locale of manifest.i18n) {
        const path = join(dir, "locales", `${locale}.json`);
        expect(existsSync(path), `${key} has no locales/${locale}.json`).toBe(true);
        const copy = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
        for (const value of Object.values(copy)) expect(typeof value).toBe("string");
      }
    });
  }
});

/** A manifest that passes the Core schema; the tests override single fields. */
const DISCOVERY_MANIFEST = {
  key: "inventory",
  name: "Inventory",
  branding: {
    description: "Stock control for the household",
    icon: "assets/icon.svg",
    color: "teal",
  },
  version: "1.0.0",
  contract: 1,
  is_public: false,
  i18n: ["en"],
  docs: { readme: "README.md" },
};

describe("discoverModulePackages", () => {
  let root: string;
  const originalEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "discover-packages-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    process.env.NODE_ENV = originalEnv;
  });

  async function writeManifest(directory: string, manifest: unknown): Promise<void> {
    await mkdir(join(root, directory), { recursive: true });
    await writeFile(join(root, directory, "manifest.json"), JSON.stringify(manifest), "utf8");
  }

  it("returns an empty list when the root does not exist", async () => {
    await expect(discoverModulePackages(join(root, "missing"))).resolves.toEqual([]);
  });

  it("returns an empty list when the root has no package directories", async () => {
    await expect(discoverModulePackages(root)).resolves.toEqual([]);
  });

  it("reads a valid package with its branding and digest", async () => {
    await writeManifest("inventory", DISCOVERY_MANIFEST);

    const packages = await discoverModulePackages(root);

    expect(packages).toEqual([
      {
        id: "inventory",
        key: "inventory",
        name: "Inventory",
        version: "1.0.0",
        description: "Stock control for the household",
        valid: true,
        branding: { color: "teal", icon: "assets/icon.svg" },
        digest: manifestDigest(validateManifest(DISCOVERY_MANIFEST)),
      },
    ]);
  });

  it("marks a manifest that fails the Core schema as invalid", async () => {
    await writeManifest("broken", { key: "broken", name: "Broken" });

    await expect(discoverModulePackages(root)).resolves.toEqual([
      {
        id: "broken",
        key: "broken",
        name: "Broken",
        version: "broken",
        description: "broken",
        valid: false,
        reason: "invalid_manifest",
        branding: { color: "emerald", icon: null },
      },
    ]);
  });

  it("marks a manifest that is not JSON as invalid", async () => {
    await mkdir(join(root, "unparsable"), { recursive: true });
    await writeFile(join(root, "unparsable", "manifest.json"), "{", "utf8");

    await expect(discoverModulePackages(root)).resolves.toEqual([
      {
        id: "unparsable",
        key: "unparsable",
        name: "unparsable",
        version: "unparsable",
        description: "unparsable",
        valid: false,
        reason: "invalid_manifest",
        branding: { color: "emerald", icon: null },
      },
    ]);
  });

  it("marks a package whose manifest key differs from its folder as not installable", async () => {
    await writeManifest("inventory", { ...DISCOVERY_MANIFEST, key: "stock" });

    await expect(discoverModulePackages(root)).resolves.toEqual([
      {
        id: "inventory",
        key: "stock",
        name: "Inventory",
        version: "1.0.0",
        description: "Stock control for the household",
        valid: false,
        reason: "key_mismatch",
        branding: { color: "emerald", icon: null },
      },
    ]);
  });

  it("omits a directory without a manifest", async () => {
    await mkdir(join(root, "not-a-package"), { recursive: true });

    await expect(discoverModulePackages(root)).resolves.toEqual([]);
  });

  it("ignores plain files next to the package directories", async () => {
    await writeFile(join(root, "README.md"), "not a package", "utf8");
    await writeManifest("inventory", DISCOVERY_MANIFEST);

    const packages = await discoverModulePackages(root);

    expect(packages).toHaveLength(1);
    expect(packages[0]?.key).toBe("inventory");
  });

  it("never exposes absolute server paths", async () => {
    await writeManifest("inventory", DISCOVERY_MANIFEST);

    const packages = await discoverModulePackages(root);

    expect(JSON.stringify(packages)).not.toContain(root);
  });

  it("sorts packages by folder name", async () => {
    await writeManifest("zebra", { ...DISCOVERY_MANIFEST, key: "zebra", name: "Zebra" });
    await writeManifest("alpha", { ...DISCOVERY_MANIFEST, key: "alpha", name: "Alpha" });

    const packages = await discoverModulePackages(root);

    expect(packages.map((entry) => entry.id)).toEqual(["alpha", "zebra"]);
  });

  it("excludes a devOnly package when NODE_ENV is production", async () => {
    await writeManifest("fixture", DISCOVERY_MANIFEST);
    await mkdir(join(root, "devonly"), { recursive: true });
    await writeManifest("devonly", { ...DISCOVERY_MANIFEST, key: "devonly", name: "DevOnly" });
    await writeFile(
      join(root, "devonly", "package.json"),
      JSON.stringify({ "027apps": { devOnly: true } }),
      "utf8",
    );
    process.env.NODE_ENV = "production";

    const packages = await discoverModulePackages(root);

    expect(packages.map((entry) => entry.id)).toEqual(["fixture"]);
  });
});
