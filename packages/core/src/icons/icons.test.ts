import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FALLBACK_ICON, ICON_NAMES, ICONS, iconPath, isIconName } from "./index";

const REGISTRY_PATH = resolve(dirname(fileURLToPath(import.meta.url)), "registry.json");

const COMMAND_ARGS: Record<string, number> = {
  M: 2,
  m: 2,
  L: 2,
  l: 2,
  H: 1,
  h: 1,
  V: 1,
  v: 1,
  C: 6,
  c: 6,
  S: 4,
  s: 4,
  Q: 4,
  q: 4,
  T: 2,
  t: 2,
  A: 7,
  a: 7,
  Z: 0,
  z: 0,
};
const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/;

/** Parses SVG path data, rejecting unknown commands and incomplete argument groups. */
function assertValidPathData(path: string): void {
  expect(path.trim().startsWith("M") || path.trim().startsWith("m")).toBe(true);
  let index = 0;
  let command: string | null = null;
  let count = 0;
  while (index < path.length) {
    const char = path[index]!;
    if (/[\s,]/.test(char)) {
      index += 1;
      continue;
    }
    if (/[A-Za-z]/.test(char)) {
      expect(COMMAND_ARGS, `unknown command ${char}`).toHaveProperty(char);
      if (command !== null) {
        const expected = COMMAND_ARGS[command]!;
        expect(expected === 0 ? count : count % expected, `${command} arguments in ${path}`).toBe(0);
      }
      command = char;
      count = 0;
      index += 1;
      continue;
    }
    expect(command, `number without command in ${path}`).not.toBeNull();
    expect(COMMAND_ARGS[command!], `number after ${command}`).toBeGreaterThan(0);
    const number = NUMBER.exec(path.slice(index));
    expect(number, `invalid number at ${index} in ${path}`).not.toBeNull();
    count += 1;
    index += number![0].length;
  }
  expect(command).not.toBeNull();
  const trailing = COMMAND_ARGS[command!]!;
  expect(trailing === 0 ? count : count % trailing, `trailing arguments in ${path}`).toBe(0);
}

describe("shared icon registry", () => {
  const raw = JSON.parse(readFileSync(REGISTRY_PATH, "utf8")) as {
    name: string;
    path: string;
  }[];

  it("matches the generated TypeScript module entry by entry", () => {
    expect(raw).toEqual(ICONS.map((entry) => ({ name: entry.name, path: entry.path })));
    expect(ICON_NAMES).toEqual(raw.map((entry) => entry.name));
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length);
  });

  it("keeps unique kebab-case names in alphabetical order", () => {
    const names = raw.map((entry) => entry.name);
    for (const name of names) {
      expect(name).toMatch(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
    }
    expect([...new Set(names)]).toEqual(names);
    expect([...names].sort()).toEqual(names);
  });

  it("stores valid SVG geometry on the 24x24 grid without embedded colour", () => {
    for (const entry of raw) {
      expect(entry.path, entry.name).not.toMatch(/[<>]/);
      expect(entry.path, entry.name).not.toMatch(/currentColor/i);
      expect(entry.path, entry.name).not.toMatch(/\b(?:stroke|fill)\b/i);
      assertValidPathData(entry.path);
    }
  });

  it("exposes the API and a neutral fallback for unknown names", () => {
    expect(ICONS.length).toBe(raw.length);
    expect(ICON_NAMES).toContain(FALLBACK_ICON);
    expect(isIconName("shapes")).toBe(true);
    expect(isIconName("not-an-icon")).toBe(false);
    expect(isIconName(null)).toBe(false);
    expect(iconPath("shapes")).toBe(iconPath(FALLBACK_ICON));
    expect(iconPath("not-an-icon")).toBe(iconPath(FALLBACK_ICON));
    expect(iconPath("pill")).toBe(raw.find((entry) => entry.name === "pill")!.path);
  });

  it("includes the neutral fallback, every category icon and the nine Routines icons", () => {
    for (const name of [
      "routines-cycle",
      "pill",
      "baby",
      "droplet",
      "home",
      "utensils",
      "dumbbell",
      "paw",
      "tag",
      "shapes",
    ]) {
      expect(ICON_NAMES).toContain(name);
      expect(iconPath(name).length).toBeGreaterThan(0);
    }
  });
});
