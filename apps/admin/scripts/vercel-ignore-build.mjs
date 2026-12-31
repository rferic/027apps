#!/usr/bin/env node
/**
 * Vercel `ignoreCommand` for the admin project.
 *
 * Exit 0 skips the build; exit 1 builds. Anything that cannot be classified
 * with certainty builds: a skipped preview costs seconds, a missing one costs
 * a broken review.
 */
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const WEB_ROOTS = ["apps/admin/", "packages/", "supabase/"];
const WEB_FILES = new Set([
  "package.json",
  "vercel.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
]);
const NON_WEB_ROOTS = ["apps/android/", "docs/", "odd/", ".github/"];
const DEPENDABOT_LOGIN = "dependabot[bot]";
const DEPENDABOT_FILES = new Set(["apps/admin/package.json", "pnpm-lock.yaml"]);
const DEPENDABOT_ROOTS = ["apps/admin/src/"];
const BASE_REFS = ["origin/staging", "origin/main", "staging", "main"];

const normalize = (file) => file.trim().replaceAll("\\", "/").replace(/^\.\//, "");

const isMarkdown = (file) => /\.mdx?$/i.test(file);

const isWebRelevant = (file) =>
  WEB_FILES.has(file) || WEB_ROOTS.some((root) => file.startsWith(root));

const isNonWebOnly = (file) =>
  isMarkdown(file) || NON_WEB_ROOTS.some((root) => file.startsWith(root));

const isDependabotRelevant = (file) =>
  DEPENDABOT_FILES.has(file) || DEPENDABOT_ROOTS.some((root) => file.startsWith(root));

/**
 * Pure decision: given the Vercel environment and the files changed by this
 * push, decide whether the preview build should run.
 *
 * @param {Record<string, string | undefined>} env
 * @param {string[]} changedFiles repo-root-relative paths
 * @returns {{ build: boolean, reason: string }}
 */
export function decideBuild(env = {}, changedFiles = []) {
  if (env.VERCEL_ENV === "production") {
    return { build: true, reason: "production deployments always build" };
  }

  const ref = env.VERCEL_GIT_COMMIT_REF ?? "";
  if (ref === "main" || ref === "staging") {
    return { build: true, reason: `protected branch ${ref} always builds` };
  }

  const files = changedFiles.map(normalize).filter(Boolean);
  if (files.length === 0) {
    return { build: true, reason: "no changed files available; building to be safe" };
  }

  if (env.VERCEL_GIT_COMMIT_AUTHOR_LOGIN === DEPENDABOT_LOGIN) {
    const relevant = files.find(isDependabotRelevant);
    return relevant
      ? { build: true, reason: `dependabot change touches ${relevant}` }
      : { build: false, reason: "dependabot change only touches tooling or non-web files" };
  }

  const webFile = files.find(isWebRelevant);
  if (webFile) {
    return { build: true, reason: `change touches ${webFile}` };
  }

  const unknown = files.find((file) => !isNonWebOnly(file));
  if (unknown) {
    return { build: true, reason: `unclassified change ${unknown}; building to be safe` };
  }

  return { build: false, reason: "changes only touch non-web paths" };
}

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function commitExists(rev) {
  try {
    git(["rev-parse", "--verify", "--quiet", `${rev}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

function diffFiles(from) {
  const output = git(["diff", "--name-only", "--no-renames", from, "HEAD"]);
  return output.split("\n").map(normalize).filter(Boolean);
}

function diffFromPreviousCommit(env) {
  const sha = env.VERCEL_GIT_PREVIOUS_SHA?.trim();
  if (!sha || !/^[0-9a-f]{7,64}$/i.test(sha) || !commitExists(sha)) {
    return null;
  }
  return diffFiles(sha);
}

function diffFromBaseBranch() {
  for (const ref of BASE_REFS) {
    if (!commitExists(ref)) continue;
    try {
      const mergeBase = git(["merge-base", "HEAD", ref]);
      if (mergeBase) return diffFiles(mergeBase);
    } catch {
      // Shallow or unrelated history: try the next base ref.
    }
  }
  return null;
}

function diffFromParent() {
  if (!commitExists("HEAD^")) return null;
  try {
    return diffFiles("HEAD^");
  } catch {
    return null;
  }
}

/**
 * Resolve the changed files from whichever git reference is available, or
 * null when the diff cannot be calculated (then decideBuild builds).
 */
export function resolveChangedFiles(env = process.env) {
  const strategies = [
    () => diffFromPreviousCommit(env),
    () => diffFromBaseBranch(),
    () => diffFromParent(),
  ];

  for (const strategy of strategies) {
    try {
      const files = strategy();
      if (files) return files;
    } catch {
      // Any git failure falls through to the next strategy and, ultimately, builds.
    }
  }

  return null;
}

function runCli() {
  const changedFiles = resolveChangedFiles(process.env) ?? [];
  const decision = decideBuild(process.env, changedFiles);
  console.log(`[vercel-ignore-build] ${decision.build ? "build" : "skip"}: ${decision.reason}`);
  process.exitCode = decision.build ? 1 : 0;
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  try {
    runCli();
  } catch (error) {
    console.error(`[vercel-ignore-build] build: unexpected error (${error.message}); building to be safe`);
    process.exitCode = 1;
  }
}
