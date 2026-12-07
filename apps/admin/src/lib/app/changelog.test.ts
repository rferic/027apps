import { describe, expect, it } from "vitest";
import { SUPPORTED_LOCALES, type Locale } from "@027apps/i18n/types.js";
import { CHANGELOG, WEB_VERSION, type ChangelogEntry } from "./changelog";

function expectTranslated(entry: ChangelogEntry, locale: Locale) {
  const english = entry.notes.en;
  const notes = entry.notes[locale];
  expect(notes.length, `${entry.version} ${locale}`).toBe(english.length);
  for (const note of notes) {
    expect(note.trim()).not.toBe("");
    // A note equal to its English text is an untranslated note.
    if (locale !== "en") expect(english).not.toContain(note);
  }
}

describe("CHANGELOG", () => {
  it("ships the newest version first", () => {
    expect(WEB_VERSION).toBe("0.24.0");
    expect(CHANGELOG[0]?.version).toBe(WEB_VERSION);
  });

  it("carries every note in all nine languages, with nothing left in English", () => {
    for (const entry of CHANGELOG) {
      expect(entry.notes.en.length).toBeGreaterThan(0);
      for (const locale of SUPPORTED_LOCALES) expectTranslated(entry, locale);
    }
  });
});
