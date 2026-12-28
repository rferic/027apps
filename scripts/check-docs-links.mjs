#!/usr/bin/env node
/**
 * Documentation drift gate for the active docs (flows, conventions, specs,
 * ADRs, AI docs and the root contract files).
 *
 * Checks:
 *   1. Relative markdown links resolve to existing files.
 *   2. Backticked repository paths resolve to existing files or directories.
 *   3. CI job references (`job \`x\`` / `jobs \`a\`, \`b\``) exist in
 *      .github/workflows/*.yml.
 *   4. `pnpm <scope:script>` references exist in the root package.json.
 *
 * Historical archives (docs/superpowers, docs/tasks/sprint-*, old change logs)
 * are out of scope: they describe past states and are not kept up to date.
 *
 * Usage: node scripts/check-docs-links.mjs [--root <dir>]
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

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

function activeDocs() {
  const files = [
    "AGENTS.md",
    "CLAUDE.md",
    "README.md",
    "SECURITY.md",
    "apps/admin/AGENTS.md",
    "docs/infrastructure.md",
    "docs/mcp.md",
    "docs/self-hosting.md",
    "docs/guia-debugging.md",
    "docs/api/README.md",
    "docs/superpowers/README.md",
    "docs/tasks/README.md",
    "docs/tasks/_template.md",
  ]
    .map((relative) => path.join(root, relative))
    .filter((absolute) => fs.existsSync(absolute));
  for (const dir of [
    "docs/flows",
    "docs/conventions",
    "docs/adr",
    "docs/ai",
    "docs/specs",
  ]) {
    files.push(...walk(path.join(root, dir)));
  }
  return [...new Set(files)].sort();
}

function workflowJobs() {
  const dir = path.join(root, ".github/workflows");
  const jobs = new Set();
  if (!fs.existsSync(dir)) return jobs;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".yml") && !name.endsWith(".yaml")) continue;
    const lines = fs.readFileSync(path.join(dir, name), "utf8").split("\n");
    let inJobs = false;
    for (const line of lines) {
      if (/^jobs:\s*$/.test(line)) {
        inJobs = true;
        continue;
      }
      if (inJobs) {
        if (/^\S/.test(line) && line.trim() !== "" && !line.startsWith("#")) inJobs = false;
        const match = line.match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
        if (match) jobs.add(match[1]);
      }
    }
  }
  return jobs;
}

function rootScripts() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    return new Set(Object.keys(pkg.scripts ?? {}));
  } catch {
    return new Set();
  }
}

const PATH_PREFIXES = [
  "docs/",
  "scripts/",
  "apps/",
  "packages/",
  "supabase/",
  ".github/",
  ".opencode/",
  ".claude/",
  ".agents/",
  ".githooks/",
  "odd/",
];
const FILE_EXT = /\.(md|mjs|js|ts|tsx|json|sh|yml|yaml|kt|kts|sql|css|py|plist|toml|xml|svg)$/;
// Example paths inside package docs, GitHub Action identifiers and other
// tokens that look like repository paths but are not files in this tree.
const ALLOWED_NON_FILES = new Set([
  "supabase/setup-cli",
  "packages/recipes/docs/mcp.md",
  "docs/api.md",
  "docs/settings.md",
  "docs/events.md",
  "docs/mcp.md",
  "docs/README.md",
]);
const RUNTIME_PATHS = [
  /(^|\/)\.env(\.|$)/,
  /(^|\/)\.next(\/|$)/,
  /^node_modules\//,
  /^coverage\//,
  /^private\//,
  /^\.local\//,
  /^\.codegraph\//,
  /^apps\/admin\/playwright-report(\/|$)/,
  /^apps\/admin\/test-results(\/|$)/,
  /^apps\/android\/\.gradle(\/|$)/,
  /^apps\/android\/local\.properties$/,
  /^apps\/android\/app\/build(\/|$)/,
  /^apps\/android\/keystore\/.+\.(jks|keystore)$/,
  /^apps\/admin\/tsconfig\.tsbuildinfo$/,
];

const jobs = workflowJobs();
const scripts = rootScripts();
const docs = activeDocs();
const errors = [];

function isPlaceholder(token) {
  return /[<>{}$|*\s]/.test(token) || token.includes("...") || token.includes("://");
}

for (const file of docs) {
  const relative = path.relative(root, file);
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split("\n");

  lines.forEach((line, index) => {
    const lineNo = index + 1;
    // 1. Markdown links.
    for (const match of line.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const raw = match[1];
      if (/^(https?:|mailto:|#)/i.test(raw)) continue;
      if (isPlaceholder(raw)) continue;
      const target = decodeURIComponent(raw.split("#")[0]);
      if (!target) continue;
      const resolved = target.startsWith("/")
        ? path.join(root, target.slice(1))
        : path.resolve(path.dirname(file), target);
      if (!fs.existsSync(resolved)) {
        errors.push(`${relative}:${lineNo}: broken link -> ${raw}`);
      }
    }

    // 2. Backticked repository paths.
    for (const match of line.matchAll(/`([^`\n]+)`/g)) {
      const token = match[1].trim();
      if (isPlaceholder(token)) continue;
      if (token.includes("#")) continue;
      if (ALLOWED_NON_FILES.has(token)) continue;
      if (!PATH_PREFIXES.some((prefix) => token.startsWith(prefix))) continue;
      const cleaned = token.replace(/\/$/, "");
      if (RUNTIME_PATHS.some((pattern) => pattern.test(cleaned) || pattern.test(token))) continue;
      if (!fs.existsSync(path.join(root, cleaned))) {
        errors.push(`${relative}:${lineNo}: missing path \`${token}\``);
      }
    }

    // 3. CI job references.
    for (const match of line.matchAll(/\bjobs?\s+((?:`[a-z0-9][a-z0-9_-]*`(?:\s*(?:,|y|and|e|, y)\s*)?)+)/gi)) {
      for (const token of match[1].matchAll(/`([a-z0-9][a-z0-9_-]*)`/g)) {
        if (!jobs.has(token[1])) {
          errors.push(`${relative}:${lineNo}: unknown CI job \`${token[1]}\` (known: ${[...jobs].sort().join(", ")})`);
        }
      }
    }

    // 4. pnpm scoped script references.
    for (const match of line.matchAll(/\bpnpm\s+(?:run\s+)?([a-z][a-z0-9-]*:[a-z0-9:_-]+)/g)) {
      if (!scripts.has(match[1])) {
        errors.push(`${relative}:${lineNo}: unknown package.json script "${match[1]}"`);
      }
    }
  });
}

if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`);
  console.error(`\n${errors.length} documentation problem(s) in ${docs.length} files.`);
  process.exit(1);
}

console.log(
  `Docs check passed (${docs.length} files, ${jobs.size} jobs, ${scripts.size} root scripts).`,
);
