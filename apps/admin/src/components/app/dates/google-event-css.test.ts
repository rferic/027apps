import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Google Calendar block in the event detail: the compact secondary action is a
 * tonal/outlined 44 px row with the official mark, its status card matches the
 * Google Calendar screen, and everything uses semantic tokens so it holds in
 * light/dark and at 360 px/RTL.
 */
const CSS = readFileSync(
  fileURLToPath(new URL("../../../app/app/app.css", import.meta.url)),
  "utf8",
);

const rule = (selector: string): string =>
  new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[\\s\\S]*?\\}`).exec(CSS)?.[0] ??
  "";

describe("Dates event Google Calendar CSS", () => {
  it("renders the compact action as a left-aligned outlined 44 px row", () => {
    const action = rule(".app-dates-google-action");
    expect(action).toContain("display: flex");
    expect(action).toContain("align-items: center");
    expect(action).toContain("min-height: 44px");
    expect(action).toContain("border-radius: 13px");
    expect(action).toContain("color-mix(in srgb, var(--accent)");
    expect(action).toContain("background: color-mix(in srgb, var(--accent) 10%, var(--surface))");
    expect(action).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(rule(".app-dates-google-action:focus-visible")).toContain("outline: 2px solid var(--accent)");
    expect(rule(".app-dates-google-action > span")).toContain("overflow-wrap: anywhere");
  });

  it("styles the synced status card and wraps its compact actions", () => {
    const card = rule(".app-dates-google-card");
    expect(card).toContain("border-radius: 16px");
    expect(card).toContain("background: var(--surface)");
    expect(card).toContain("border: 1px solid var(--border)");
    expect(rule(".app-dates-google-info dd")).toContain("text-align: end");
    expect(rule(".app-dates-google-info dt")).toContain("min-width: 0");
    expect(rule(".app-dates-google-actions")).toContain("flex-wrap: wrap");
  });
});
