import { SettingsSectionHeader } from "@/components/app/settings/section-header";
import { CHANGELOG } from "@/lib/app/changelog";
import { formatCalendarDate } from "@/lib/app/format";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session and the locale cookie: no static shell. */
export const instant = false;

/**
 * What's new: the product's versions, already translated into the language of
 * the request. Each entry carries all nine languages, so nothing falls back to
 * English (a fallback is what an untranslated note would look like).
 */
export default async function AppChangelogPage() {
  const [, locale] = await Promise.all([requireAppSession(), requestLocale()]);
  const tr = pwaTranslator(locale);

  return (
    <div className="app-page app-settings-page">
      <SettingsSectionHeader
        title={tr("What's new")}
        subtitle={tr("What changed in each version")}
        backLabel={tr("Back")}
      />

      <ol className="app-changelog">
        {CHANGELOG.map((entry) => (
          <li key={entry.version} className="app-settings-section">
            <p className="app-changelog-version">
              {`v${entry.version} · ${formatCalendarDate(entry.date, locale)}`}
            </p>
            <ul className="app-changelog-notes">
              {entry.notes[locale].map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
