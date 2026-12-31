import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { decideBuild } from "./vercel-ignore-build.mjs";

const scriptPath = fileURLToPath(new URL("./vercel-ignore-build.mjs", import.meta.url));

const preview = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feature/something" };

describe("decideBuild", () => {
  it("always builds production, main and staging", () => {
    expect(decideBuild({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "feature/x" }, ["apps/android/a.kt"]).build).toBe(true);
    expect(decideBuild({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "main" }, ["docs/readme.md"]).build).toBe(true);
    expect(decideBuild({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "staging" }, ["docs/readme.md"]).build).toBe(true);
  });

  it("builds when the diff touches anything the web app depends on", () => {
    for (const file of [
      "apps/admin/src/app/page.tsx",
      "apps/admin/vercel.json",
      "apps/admin/next.config.ts",
      "apps/admin/package.json",
      "packages/core/index.ts",
      "packages/todo/package.json",
      "supabase/migrations/0001.sql",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "package.json",
      "vercel.json",
    ]) {
      expect(decideBuild(preview, [file]).build, file).toBe(true);
    }
  });

  it("skips changes that only touch non-web paths", () => {
    for (const files of [
      ["apps/android/app/build.gradle.kts"],
      ["docs/flows/cicd.md"],
      ["odd/notes.txt"],
      [".github/workflows/ci.yml"],
      ["README.md"],
      ["apps/android/app/src/Main.kt", "docs/notes.md", ".github/dependabot.yml"],
    ]) {
      expect(decideBuild(preview, files).build, files.join(",")).toBe(false);
    }
  });

  it("builds an unknown path instead of guessing", () => {
    expect(decideBuild(preview, ["scripts/something.mjs"]).build).toBe(true);
    expect(decideBuild(preview, ["apps/android/app/src/Main.kt", "scripts/something.mjs"]).build).toBe(true);
  });

  it("builds when no changed files are available", () => {
    expect(decideBuild(preview, []).build).toBe(true);
  });

  describe("dependabot", () => {
    const dependabot = { ...preview, VERCEL_GIT_COMMIT_AUTHOR_LOGIN: "dependabot[bot]" };

    it("skips gradle, actions and tooling-only bumps", () => {
      expect(decideBuild(dependabot, ["apps/android/app/build.gradle.kts"]).build).toBe(false);
      expect(decideBuild(dependabot, [".github/workflows/ci.yml"]).build).toBe(false);
      expect(decideBuild(dependabot, ["apps/android/gradle/libs.versions.toml", "docs/x.md"]).build).toBe(false);
    });

    it("builds when it touches the admin package, lockfile or admin source", () => {
      expect(decideBuild(dependabot, ["apps/admin/package.json"]).build).toBe(true);
      expect(decideBuild(dependabot, ["pnpm-lock.yaml"]).build).toBe(true);
      expect(decideBuild(dependabot, ["apps/admin/src/app/page.tsx"]).build).toBe(true);
      expect(decideBuild(dependabot, ["apps/android/app/build.gradle.kts", "pnpm-lock.yaml"]).build).toBe(true);
    });

    it("still builds on production and protected refs", () => {
      expect(decideBuild({ ...dependabot, VERCEL_ENV: "production" }, ["apps/android/app/build.gradle.kts"]).build).toBe(true);
      expect(decideBuild({ ...dependabot, VERCEL_GIT_COMMIT_REF: "staging" }, ["apps/android/app/build.gradle.kts"]).build).toBe(true);
    });
  });
});

const tempDirs = [];

const git = (cwd, ...args) =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

const write = (root, file, content) => {
  const full = join(root, file);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
};

const initRepo = () => {
  const root = mkdtempSync(join(tmpdir(), "vercel-ignore-build-"));
  tempDirs.push(root);
  git(root, "init", "-b", "feature/test");
  write(root, "apps/admin/src/page.tsx", "export default 1;\n");
  git(root, "add", ".");
  git(root, "commit", "-m", "initial");
  const base = git(root, "rev-parse", "HEAD");
  mkdirSync(join(root, "apps/admin"), { recursive: true });
  return { root, base, cwd: join(root, "apps/admin") };
};

const runScript = (cwd, env) =>
  spawnSync(process.execPath, [scriptPath], {
    cwd,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env },
    encoding: "utf8",
  });

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe("vercel-ignore-build CLI", () => {
  it("skips an android-only change on a preview branch", () => {
    const { root, cwd } = initRepo();
    write(root, "apps/android/app/build.gradle.kts", "// bump\n");
    git(root, "add", ".");
    git(root, "commit", "-m", "chore: bump gradle");

    const result = runScript(cwd, preview);

    expect(result.status, result.stdout + result.stderr).toBe(0);
  });

  it("builds a change in apps/admin/src", () => {
    const { root, cwd } = initRepo();
    write(root, "apps/admin/src/page.tsx", "export default 2;\n");
    git(root, "add", ".");
    git(root, "commit", "-m", "feat: change page");

    const result = runScript(cwd, preview);

    expect(result.status, result.stdout + result.stderr).toBe(1);
  });

  it("skips a dependabot gradle PR", () => {
    const { root, cwd } = initRepo();
    write(root, "apps/android/app/build.gradle.kts", "// bump\n");
    git(root, "add", ".");
    git(root, "commit", "-m", "chore(deps): bump gradle");

    const result = runScript(cwd, { ...preview, VERCEL_GIT_COMMIT_AUTHOR_LOGIN: "dependabot[bot]" });

    expect(result.status, result.stdout + result.stderr).toBe(0);
  });

  it("builds on main and staging even when only android changes", () => {
    const { root, cwd } = initRepo();
    write(root, "apps/android/app/build.gradle.kts", "// bump\n");
    git(root, "add", ".");
    git(root, "commit", "-m", "chore: bump gradle");

    expect(runScript(cwd, { ...preview, VERCEL_GIT_COMMIT_REF: "main" }).status).toBe(1);
    expect(runScript(cwd, { ...preview, VERCEL_ENV: "production" }).status).toBe(1);
  });

  it("builds when no diff can be calculated", () => {
    const { cwd } = initRepo();

    const result = runScript(cwd, preview);

    expect(result.status, result.stdout + result.stderr).toBe(1);
  });

  it("uses VERCEL_GIT_PREVIOUS_SHA when it exists in the clone", () => {
    const { root, cwd, base } = initRepo();
    write(root, "apps/android/app/build.gradle.kts", "// bump\n");
    git(root, "add", ".");
    git(root, "commit", "-m", "chore: bump gradle");

    const result = runScript(cwd, { ...preview, VERCEL_GIT_PREVIOUS_SHA: base });

    expect(result.status, result.stdout + result.stderr).toBe(0);
  });

  it("uses the merge-base with origin/staging when available", () => {
    const { root, cwd } = initRepo();
    git(root, "update-ref", "refs/remotes/origin/staging", "HEAD");
    write(root, "docs/notes.md", "# notes\n");
    git(root, "add", ".");
    git(root, "commit", "-m", "docs: notes");

    const result = runScript(cwd, preview);

    expect(result.status, result.stdout + result.stderr).toBe(0);
  });
});
