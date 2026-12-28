import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { landingModules } from "./landing-content";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const publicRoot = join(repoRoot, "apps/admin/public");

/** Every module package that is not test-only (`027apps.devOnly`). */
function packagedModules(): string[] {
  const packagesDir = join(repoRoot, "packages");
  const keys: string[] = [];
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(packagesDir, entry.name);
    if (!existsSync(join(dir, "manifest.json"))) continue;
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
      "027apps"?: { devOnly?: boolean };
    };
    if (pkg["027apps"]?.devOnly) continue;
    keys.push((JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { key: string }).key);
  }
  return keys.sort();
}

function identity(text: string): string {
  return text;
}

describe("landing content module", () => {
  const modules = landingModules(identity);

  it("has a complete card for every packaged module, in order", () => {
    expect(modules.map((card) => card.key).sort()).toEqual(packagedModules());
    expect(modules.map((card) => card.order)).toEqual(
      Array.from({ length: modules.length }, (_, index) => index + 1),
    );
  });

  it("gives every card its ficha, and captures only when available", () => {
    for (const card of modules) {
      expect(card.name.length, card.key).toBeGreaterThan(0);
      expect(card.tagline.length, card.key).toBeGreaterThan(0);
      expect(card.description.length, card.key).toBeGreaterThan(0);
      expect(card.selfHost.length, card.key).toBeGreaterThan(0);
      expect(card.features.length, card.key).toBeGreaterThanOrEqual(3);
      expect(card.features.length, card.key).toBeLessThanOrEqual(5);
      expect(card.heroTabId.length, card.key).toBeGreaterThan(0);
      expect(["available", "in-development", "planned"], card.key).toContain(card.status);

      if (card.status === "available") {
        expect(card.showcase, card.key).toBeDefined();
        const captures = [
          card.showcase!.hero.light,
          card.showcase!.hero.dark,
          ...card.showcase!.shots.flatMap((shot) => [shot.light, shot.dark]),
        ];
        expect(card.showcase!.shots.length, card.key).toBeGreaterThan(0);
        for (const capture of captures) {
          expect(existsSync(join(publicRoot, capture)), `${card.key}: ${capture}`).toBe(true);
        }
      } else {
        // `in-development` and `planned` cards have no captures nor mockups.
        expect(card.showcase, card.key).toBeUndefined();
      }
    }
  });

  it("uses translation keys that exist in the catalog and in all eight locales", () => {
    const catalog = JSON.parse(
      readFileSync(join(repoRoot, "packages/i18n/catalog.en.json"), "utf8"),
    ) as string[];
    const keys = new Set<string>();
    landingModules((text) => {
      keys.add(text);
      return text;
    });

    for (const key of keys) {
      expect(catalog, `missing from catalog: ${key}`).toContain(key);
    }
    for (const locale of ["es", "ca", "gl", "eu", "pt", "fr", "it", "de"]) {
      const messages = JSON.parse(
        readFileSync(join(repoRoot, `packages/i18n/locales/${locale}.json`), "utf8"),
      ) as Record<string, string>;
      for (const key of keys) {
        expect(messages[key], `${locale}: missing "${key}"`).toBeTruthy();
      }
    }
  });
});
