#!/usr/bin/env node
/**
 * OpenAPI parity gate.
 *
 * 1. Regenerates the document in check mode (the registry is the source; the
 *    committed file must match it).
 * 2. Compares every `apps/admin/src/app/api/v1/**\/route.ts` method with the
 *    paths/methods in the generated document.
 *
 * This is what makes the "declared once" metadata honest: a route handler
 * without an operation, or an operation without a handler, fails CI.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiRoot = path.join(repoRoot, "apps/admin/src/app/api/v1");
const documentPath = path.join(repoRoot, "docs/api/openapi.json");
const HTTP_METHODS = new Set(["get", "post", "patch", "put", "delete", "head", "options"]);
const METHOD_EXPORTS = [
  // `export function GET`, `export async function GET`, `export const GET =`, ...
  /export\s+(?:(?:async\s+)?function|(?:const|let|var))\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g,
  // `export { GET }`, `export { GET as handler }`, ...
  /export\s*\{([^}]*)\}/g,
];
const METHOD_NAME = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile() && entry.name === "route.ts") files.push(full);
  }
  return files;
}

function routeKey(file) {
  const relative = path.relative(apiRoot, path.dirname(file));
  const segments = relative
    .split(path.sep)
    .filter(Boolean)
    .map((segment) => segment.replace(/^\[([^\]]+)\]$/, "{$1}"));
  return `/${segments.join("/")}`;
}

function exportedMethods(source) {
  const methods = new Set();
  for (const match of source.matchAll(METHOD_EXPORTS[0])) methods.add(match[1]);
  for (const match of source.matchAll(METHOD_EXPORTS[1])) {
    for (const entry of match[1].split(",")) {
      // `GET` or `GET as handler`: the exported name is what Next.js reads.
      const name = entry.trim().split(/\s+as\s+/)[0]?.trim();
      if (name && METHOD_NAME.test(name)) methods.add(name);
    }
  }
  return methods;
}

function routeOperations() {
  const operations = new Set();
  const emptyRoutes = [];
  for (const file of walk(apiRoot)) {
    const source = readFileSync(file, "utf8");
    const route = routeKey(file);
    const methods = exportedMethods(source);
    if (methods.size === 0) emptyRoutes.push(path.relative(repoRoot, file));
    for (const method of methods) operations.add(`${method} ${route}`);
  }
  return { operations, emptyRoutes };
}

function documentedOperations() {
  const document = JSON.parse(readFileSync(documentPath, "utf8"));
  const operations = new Map();
  for (const [route, pathItem] of Object.entries(document.paths ?? {})) {
    for (const [method, operation] of Object.entries(pathItem ?? {})) {
      if (HTTP_METHODS.has(method)) operations.set(`${method.toUpperCase()} ${route}`, operation ?? {});
    }
  }
  return operations;
}

/**
 * A deprecated alias has no route handler of its own: `next.config.ts` rewrites
 * it to the canonical path before the route tree is resolved. It is accepted
 * only when it is marked deprecated and `x-027-alias-of` names a documented
 * operation that does have a handler, so a stale or orphan alias fails here.
 */
function isHandlerlessAlias(key, documented, routes) {
  const operation = documented.get(key);
  if (!operation || operation.deprecated !== true) return false;
  const target = operation["x-027-alias-of"];
  if (typeof target !== "string") return false;
  const method = key.slice(0, key.indexOf(" "));
  const canonical = `${method} ${target}`;
  return routes.has(canonical) && documented.has(canonical);
}

function sorted(set) {
  return [...set].sort((a, b) => a.localeCompare(b));
}

const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const check = spawnSync(pnpm, ["--filter", "@027apps/core", "openapi:generate", "--check"], {
  cwd: repoRoot,
  stdio: "inherit",
});
if (check.status !== 0) {
  fail("openapi parity: the generated document is out of date");
}

const { operations: routes, emptyRoutes } = routeOperations();
const documented = documentedOperations();
const aliases = sorted(new Set([...documented.keys()].filter((key) => !routes.has(key))));
const missing = sorted(new Set([...routes].filter((key) => !documented.has(key))));
const extra = sorted(
  new Set(aliases.filter((key) => !isHandlerlessAlias(key, documented, routes))),
);

process.stdout.write(
  `openapi parity: ${routes.size} route operation(s), ${documented.size} documented operation(s), ` +
    `${aliases.length} deprecated alias(es)\n`,
);

if (emptyRoutes.length > 0) {
  process.stderr.write("Route handlers with no exported HTTP method:\n");
  for (const file of emptyRoutes) process.stderr.write(`  ${file}\n`);
}
if (missing.length > 0) {
  process.stderr.write("Missing from the OpenAPI registry (route handler exists, no operation):\n");
  for (const key of missing) process.stderr.write(`  ${key}\n`);
}
if (extra.length > 0) {
  process.stderr.write(
    "Declared in the OpenAPI registry with no route handler and no valid deprecated alias:\n",
  );
  for (const key of extra) process.stderr.write(`  ${key}\n`);
}

if (emptyRoutes.length > 0 || missing.length > 0 || extra.length > 0) process.exit(1);

process.stdout.write("openapi parity: every route and every operation match\n");
