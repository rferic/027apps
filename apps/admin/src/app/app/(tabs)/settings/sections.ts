/** The settings sections and their URLs; the tab bar keeps Ajustes lit. */
export const SETTINGS_SECTIONS = ["notifications", "changelog", "devices", "connections"] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function settingsSectionHref(section: SettingsSection): `/app/settings/${SettingsSection}` {
  return `/app/settings/${section}`;
}
