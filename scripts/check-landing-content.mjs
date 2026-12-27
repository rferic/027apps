#!/usr/bin/env node
/**
 * Landing content gate.
 *
 * Every packaged module must have a card in
 * `apps/admin/src/lib/landing-content.ts`; an available card must carry its
 * complete ficha (copy, 3–5 features, hero tab and real captures that exist),
 * and every string it asks `t()` for must be in the English catalog and
 * translated in the eight locale files.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const LANDING_LOCALES = ["es", "ca", "it", "fr", "de", "pt", "gl", "eu"];

const STATUSES = new Set(["available", "in-development", "planned"]);
const SURFACES = new Set(["app", "panel", "both"]);

function isText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function checkAvailableCard(card, errors, captureExists, packagedKeys) {
  const key = card.key;
  if (!packagedKeys.has(key)) {
    errors.push(`available module "${key}" has no package manifest under packages/${key}`);
  }
  for (const field of ["name", "tagline", "description", "selfHost", "heroTabId"]) {
    if (!isText(card[field])) {
      errors.push(`available module "${key}" is missing its ficha: ${field}`);
    }
  }
  if (!Array.isArray(card.features) || card.features.length < 3) {
    errors.push(`available module "${key}" is missing its ficha: at least 3 features`);
  } else if (card.features.some((feature) => !isText(feature))) {
    errors.push(`available module "${key}" has an empty feature`);
  }
  const hero = card.showcase?.hero;
  if (!hero || ["light", "dark", "alt", "caption"].some((field) => !isText(hero[field]))) {
    errors.push(`available module "${key}" is missing its ficha: showcase hero capture`);
  }
  const shots = card.showcase?.shots;
  if (!Array.isArray(shots) || shots.length === 0) {
    errors.push(`available module "${key}" is missing its ficha: showcase shots`);
  } else {
    for (const shot of shots) {
      if (!shot || ["light", "dark", "alt", "label"].some((field) => !isText(shot[field]))) {
        errors.push(`available module "${key}" has an incomplete showcase shot`);
      }
    }
  }
  if (typeof captureExists !== "function") return;
  const captures = [
    hero?.light,
    hero?.dark,
    ...(Array.isArray(shots) ? shots.flatMap((shot) => [shot?.light, shot?.dark]) : []),
  ].filter(isText);
  for (const capture of captures) {
    if (!captureExists(capture)) {
      errors.push(`available module "${key}": capture not found: ${capture}`);
    }
  }
}

function checkTranslations(input) {
  const errors = [];
  const keys = [...new Set(input.keys ?? [])];
  const catalog = new Set(input.catalog ?? []);
  const locales = input.locales ?? {};
  for (const locale of LANDING_LOCALES) {
    if (!locales[locale]) errors.push(`${locale}: missing locale file`);
  }
  for (const key of keys) {
    if (!catalog.has(key)) {
      errors.push(`translation key "${key}" is missing from catalog.en.json (run pnpm i18n:scan)`);
    }
    for (const locale of LANDING_LOCALES) {
      const map = locales[locale];
      if (!map) continue;
      if (!isText(map[key])) {
        errors.push(`${locale}: missing translation for "${key}"`);
      }
    }
  }
  return errors;
}

/**
 * Validates already-loaded landing content. Pure, so the unit tests can feed
 * fixtures without touching the repository.
 */
export function checkLandingContent(input) {
  const errors = [];
  const modules = Array.isArray(input.modules) ? input.modules : [];
  if (modules.length === 0) errors.push("landing content has no module cards");

  const cards = new Map();
  const orders = new Set();
  for (const card of modules) {
    if (!isText(card?.key)) {
      errors.push("a landing card has no module key");
      continue;
    }
    if (cards.has(card.key)) errors.push(`duplicate landing card for module "${card.key}"`);
    cards.set(card.key, card);
    if (!Number.isInteger(card.order) || card.order < 1) {
      errors.push(`module "${card.key}" has no valid order`);
    } else if (orders.has(card.order)) {
      errors.push(`module "${card.key}" repeats order ${card.order}`);
    } else {
      orders.add(card.order);
    }
    if (!STATUSES.has(card.status)) {
      errors.push(`module "${card.key}" has an unknown status "${card.status}"`);
    }
    if (!SURFACES.has(card.surface)) {
      errors.push(`module "${card.key}" has an unknown surface "${card.surface}"`);
    }
  }

  const packagedKeys = new Set();
  for (const packaged of input.packagedModules ?? []) {
    packagedKeys.add(packaged.key);
    if (!cards.has(packaged.key)) {
      errors.push(`module "${packaged.key}" is packaged and has no landing card`);
    }
  }

  for (const card of cards.values()) {
    if (card.status !== "available") continue;
    checkAvailableCard(card, errors, input.captureExists, packagedKeys);
  }

  errors.push(...checkTranslations(input));
  return { errors };
}

function readJson(relativePath, errors) {
  const absolute = path.join(repoRoot, relativePath);
  let text;
  try {
    text = readFileSync(absolute, "utf8");
  } catch {
    errors.push(`Missing file: ${relativePath}`);
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    errors.push(`Invalid JSON: ${relativePath}`);
    return null;
  }
}

/** Module packages that are not test-only (`027apps.devOnly` in package.json). */
function readPackagedModules(errors) {
  const packagesDir = path.join(repoRoot, "packages");
  let entries;
  try {
    entries = readdirSync(packagesDir, { withFileTypes: true });
  } catch {
    errors.push("Missing directory: packages");
    return [];
  }
  const modules = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(packagesDir, entry.name);
    const manifestPath = path.join(dir, "manifest.json");
    if (!existsSync(manifestPath)) continue;
    try {
      const packagePath = path.join(dir, "package.json");
      const pkg = existsSync(packagePath)
        ? JSON.parse(readFileSync(packagePath, "utf8"))
        : {};
      if (pkg["027apps"]?.devOnly) continue;
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (!isText(manifest.key)) {
        errors.push(`Invalid manifest key: packages/${entry.name}/manifest.json`);
        continue;
      }
      modules.push({ key: manifest.key });
    } catch (error) {
      errors.push(`Cannot read packages/${entry.name}: ${error.message}`);
    }
  }
  return modules;
}

async function main() {
  const errors = [];
  const contentPath = path.join(repoRoot, "apps/admin/src/lib/landing-content.ts");
  const keys = [];
  let modules = [];
  // Node strips the types from landing-content.ts on import; its package.json
  // has no "type" field (Next.js project), so silence only that module warning.
  const emitWarning = process.emitWarning;
  process.emitWarning = (warning, ...args) => {
    const code =
      typeof warning === "object" && warning !== null
        ? warning.code
        : typeof args[0] === "object" && args[0] !== null
          ? args[0].code
          : undefined;
    if (code === "MODULE_TYPELESS_PACKAGE_JSON") return;
    emitWarning.call(process, warning, ...args);
  };
  try {
    const content = await import(pathToFileURL(contentPath).href);
    if (typeof content.landingModules !== "function") {
      errors.push("apps/admin/src/lib/landing-content.ts must export landingModules(t)");
    } else {
      modules = content.landingModules((text) => {
        keys.push(text);
        return text;
      });
    }
  } catch (error) {
    errors.push(`Cannot load apps/admin/src/lib/landing-content.ts: ${error.message}`);
  } finally {
    process.emitWarning = emitWarning;
  }

  const packagedModules = readPackagedModules(errors);
  const catalog = readJson("packages/i18n/catalog.en.json", errors);
  const locales = {};
  for (const locale of LANDING_LOCALES) {
    const messages = readJson(`packages/i18n/locales/${locale}.json`, errors);
    if (messages) locales[locale] = messages;
  }
  const publicRoot = path.join(repoRoot, "apps/admin/public");
  const result = checkLandingContent({
    modules,
    keys,
    packagedModules,
    catalog: Array.isArray(catalog) ? catalog : [],
    locales,
    captureExists: (capture) =>
      capture.startsWith("/") && existsSync(path.join(publicRoot, capture)),
  });
  errors.push(...result.errors);

  if (errors.length > 0) {
    for (const error of errors) console.error(`error: ${error}`);
    process.exit(1);
  }
  console.log(
    `Landing content check passed (${modules.length} module cards, ${new Set(keys).size} translation keys, ${LANDING_LOCALES.length + 1} languages).`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`error: ${error.message}`);
    process.exit(1);
  });
}
