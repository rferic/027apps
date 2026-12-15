import { describe, expect, it } from "vitest";
import type { PanelRole } from "./panel-guard";
import {
  SETTINGS_SECTIONS,
  canSeeSettingsSection,
  firstVisibleSettingsSection,
  settingsSectionByCategory,
  settingsSectionBySlug,
  settingsSectionLabel,
  visibleSettingsSections,
} from "./settings-sections";

describe("settings sections", () => {
  it("maps every real category to its route slug", () => {
    const expected: [string, string][] = [
      ["instance", "instance"],
      ["localization", "localization"],
      ["security", "security"],
      ["notifications", "notifications"],
      ["rate_limit", "rate-limits"],
      ["invitations", "invitations"],
      ["backups", "backups"],
      ["ai", "ai"],
    ];
    for (const [category, slug] of expected) {
      expect(settingsSectionByCategory(category)?.slug, category).toBe(slug);
      expect(settingsSectionBySlug(slug)?.categoryKey, slug).toBe(category);
    }
    expect(SETTINGS_SECTIONS).toHaveLength(expected.length);
  });

  it("does not invent a slug from a category key", () => {
    expect(settingsSectionBySlug("rate_limit")).toBeUndefined();
  });

  it("hides security from an admin in the menu and the route guard", () => {
    const admin: PanelRole = "admin";
    const root: PanelRole = "super_admin";

    expect(visibleSettingsSections(admin).map((section) => section.slug)).toEqual([
      "instance",
      "localization",
      "notifications",
      "rate-limits",
      "invitations",
      "backups",
      "ai",
    ]);
    expect(visibleSettingsSections(root).map((section) => section.slug)).toEqual([
      "instance",
      "localization",
      "security",
      "notifications",
      "rate-limits",
      "invitations",
      "backups",
      "ai",
    ]);
    expect(canSeeSettingsSection(admin, settingsSectionBySlug("security")!)).toBe(false);
    expect(canSeeSettingsSection(root, settingsSectionBySlug("security")!)).toBe(true);
  });

  it("labels the AI section AI", () => {
    const section = settingsSectionBySlug("ai")!;

    expect(section.label).toBe("AI");
    expect(section.minRole).toBe("admin");
    expect(settingsSectionLabel(section, {})).toBe("AI");
  });

  it("labels the backups section Backups", () => {
    const section = settingsSectionBySlug("backups")!;

    expect(section.label).toBe("Backups");
    expect(settingsSectionLabel(section, {})).toBe("Backups");
    expect(settingsSectionLabel(section, { Backups: "Backups" })).toBe("Backups");
  });

  it("returns the first section the role can see", () => {
    expect(firstVisibleSettingsSection("admin").slug).toBe("instance");
    expect(firstVisibleSettingsSection("super_admin").slug).toBe("instance");
  });
});
