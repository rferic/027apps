#!/usr/bin/env node
/**
 * Fails when the Android app's current versionName has no entry in
 * Changelog.kt (the release in progress must carry its notes in every shipped
 * locale, mirroring ChangelogTest).
 *
 * Usage: node scripts/check-android-changelog.mjs [--root <dir>]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let root = path.resolve(scriptDir, "..");
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--root" && args[i + 1]) {
    root = path.resolve(args[i + 1]);
    i += 1;
  }
}

const errors = [];
const gradlePath = path.join(root, "apps/android/app/build.gradle.kts");
const changelogPath = path.join(
  root,
  "apps/android/app/src/main/java/com/rferic/zero27apps/Changelog.kt",
);

let versionName = null;
let versionCode = null;
if (!fs.existsSync(gradlePath)) {
  errors.push("missing apps/android/app/build.gradle.kts");
} else {
  const gradle = fs.readFileSync(gradlePath, "utf8");
  versionName = gradle.match(/versionName\s*=\s*"([^"]+)"/)?.[1] ?? null;
  versionCode = Number(gradle.match(/versionCode\s*=\s*(\d+)/)?.[1] ?? NaN);
  if (!versionName) errors.push("versionName not found in build.gradle.kts");
  if (!Number.isInteger(versionCode)) errors.push("versionCode not found in build.gradle.kts");
}

if (!fs.existsSync(changelogPath)) {
  errors.push("missing Changelog.kt");
} else if (versionName) {
  const changelog = fs.readFileSync(changelogPath, "utf8");
  const entryPattern = new RegExp(`ChangelogEntry\\(\\s*version\\s*=\\s*"${versionName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`);
  const match = changelog.match(entryPattern);
  if (!match) {
    errors.push(`Changelog.kt has no ChangelogEntry with version = "${versionName}"`);
  } else {
    const start = match.index ?? 0;
    const nextEntry = changelog.indexOf("ChangelogEntry(", start + 1);
    const block = changelog.slice(start, nextEntry === -1 ? changelog.length : nextEntry);
    const shipped = changelog.match(/shippedLocales[\s\S]*?listOf\(([^)]*)\)/)?.[1] ?? "";
    const locales = [...shipped.matchAll(/"([a-z]{2})"/g)].map((item) => item[1]);
    for (const locale of locales) {
      if (!new RegExp(`"${locale}"\\s+to\\s+listOf\\(`).test(block)) {
        errors.push(`Changelog entry ${versionName} is missing locale "${locale}"`);
      }
    }
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`);
  console.error("Android version/changelog check failed (see AGENTS.md and docs/flows/release.md).");
  process.exit(1);
}
console.log(`Android version/changelog check passed (${versionName}, versionCode ${versionCode}).`);
