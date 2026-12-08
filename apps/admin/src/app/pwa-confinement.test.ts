import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The PWA is confined to `/app` by construction: only the `/app` layout
 * declares the manifest metadata and mounts the registrar. This test guards
 * that boundary from the source tree, because neither `/` nor `/panel` render
 * a `<link rel="manifest">` and a future edit must not add one by accident.
 */
const APP_ROOT = fileURLToPath(new URL(".", import.meta.url));

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(full));
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name) || /\.test\.(ts|tsx)$/.test(entry.name)) continue;
    files.push(full);
  }
  return files;
}

const FILES = sourceFiles(APP_ROOT);
const LAYOUTS = FILES.filter((file) => file.endsWith("layout.tsx"));

/** The whole `src` tree: the install decision belongs to the client, not one folder. */
const SRC_ROOT = fileURLToPath(new URL("../", import.meta.url));
const SRC_FILES = sourceFiles(SRC_ROOT);

function filesMatching(predicate: (source: string) => boolean): string[] {
  return FILES.filter((file) => predicate(readFileSync(file, "utf8")))
    .map((file) => relative(APP_ROOT, file))
    .sort();
}

describe("PWA confinement", () => {
  it("declares the manifest metadata only in the /app layout", () => {
    expect(filesMatching((source) => source.includes("appMetadata("))).toEqual([
      "app/layout.tsx",
    ]);
  });

  it("mounts the service worker registrar only in the /app layout", () => {
    expect(filesMatching((source) => source.includes("PwaRegister"))).toEqual([
      "app/layout.tsx",
    ]);
  });

  it("declares no raw manifest metadata in any layout", () => {
    const withManifest = LAYOUTS.filter((file) =>
      /\bmanifest\s*:/.test(readFileSync(file, "utf8")),
    ).map((file) => relative(APP_ROOT, file));

    expect(withManifest).toEqual([]);
  });

  it("never emits the manifest or the registrar from / or /panel", () => {
    const layouts = [
      join(APP_ROOT, "layout.tsx"),
      join(APP_ROOT, "(panel)", "layout.tsx"),
    ];

    for (const file of layouts) {
      const source = readFileSync(file, "utf8");
      expect(source).not.toMatch(/\bmanifest\b/);
      expect(source).not.toContain("appMetadata");
      expect(source).not.toContain("PwaRegister");
      expect(source).not.toContain("serviceWorker");
    }
  });

  it("offers no Chromium install path: the PWA is iOS and Safari has no prompt", () => {
    // Prose may name the event to explain why it is absent; capturing it is
    // what this forbids, so only the string literal and the entry markers count.
    const offenders = SRC_FILES.filter((file) =>
      /["']beforeinstallprompt["']|installPromptCaptureScript|installEntryMode|data-pwa-install-entry/.test(
        readFileSync(file, "utf8"),
      ),
    ).map((file) => relative(SRC_ROOT, file));

    expect(offenders).toEqual([]);
  });
});
