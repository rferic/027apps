import Link from "next/link";
import { WEB_VERSION } from "@/lib/app/changelog";
import { requireAppSession } from "@/lib/app/session";
import { requestInstance } from "@/lib/app/settings";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import { settingsSectionHref } from "./sections";
import { AppearanceForm } from "./appearance-form";
import { signOutAction } from "./actions";
import { SignOut } from "./sign-out";
import { ChevronIcon } from "@/components/app/settings/icons";

/** Reads the session, the locale cookie and the host: no static shell. */
export const instant = false;

/**
 * Ajustes: profile, the instance of this deployment (read-only), language and
 * theme, and the way into notifications, the changelog and devices. The web app
 * serves the instance it lives on, so nothing here changes where it points.
 */
export default async function AppSettingsPage() {
  const user = await requireAppSession();
  const [locale, instance] = await Promise.all([requestLocale(), requestInstance()]);
  const tr = pwaTranslator(locale);
  const name = user.displayName.trim() || user.email;
  const initial = Array.from(name)[0]?.toUpperCase() ?? "0";
  const role = user.role === "user" ? tr("Member") : tr("Administrator");

  return (
    <div className="app-page app-settings-page">
      <header className="app-page-head">
        <h1 className="app-page-title app-settings-page-title">{tr("Settings")}</h1>
      </header>

      <section className="app-settings-profile" aria-label={tr("Profile")}>
        <span className="app-avatar" aria-hidden="true">
          {initial}
        </span>
        <div className="app-settings-profile-text">
          <p className="app-settings-profile-name">{name}</p>
          <p className="app-settings-muted">{role}</p>
        </div>
      </section>

      <section className="app-settings-section">
        <h2 className="app-settings-title">{tr("Instance")}</h2>
        <p className="app-settings-instance">{instance}</p>
        <p className="app-settings-muted">
          {tr("This web app serves the instance where it lives. It cannot be changed from here.")}
        </p>
      </section>

      <AppearanceForm
        theme={user.theme}
        locale={locale}
        labels={{
          language: tr("Language"),
          theme: tr("Theme"),
          system: tr("System"),
          light: tr("Light"),
          dark: tr("Dark"),
          failed: tr("Could not save. Try again."),
        }}
      />

      <nav className="app-settings-links" aria-label={tr("Settings")}>
        <Link className="app-settings-link" href={settingsSectionHref("notifications")}>
          <span className="app-settings-row">
            <span className="app-settings-info">
              <span className="app-settings-name">{tr("Notifications")}</span>
              <span className="app-settings-muted">
                {tr("In the app; web push arrives with the installed app.")}
              </span>
            </span>
            <ChevronIcon />
          </span>
        </Link>
        <Link className="app-settings-link" href={settingsSectionHref("changelog")}>
          <span className="app-settings-row">
            <span className="app-settings-info">
              <span className="app-settings-name">{tr("What's new")}</span>
              <span className="app-settings-muted">{tr("What changed in each version")}</span>
            </span>
            <ChevronIcon />
          </span>
        </Link>
        <Link className="app-settings-link" href={settingsSectionHref("devices")}>
          <span className="app-settings-row">
            <span className="app-settings-info">
              <span className="app-settings-name">{tr("Devices")}</span>
              <span className="app-settings-muted">{tr("Manage devices")}</span>
            </span>
            <ChevronIcon />
          </span>
        </Link>
        <Link className="app-settings-link" href={settingsSectionHref("connections")}>
          <span className="app-settings-row">
            <span className="app-settings-info">
              <span className="app-settings-name">{tr("Connections")}</span>
              <span className="app-settings-muted">{tr("Review and revoke your assistants")}</span>
            </span>
            <ChevronIcon />
          </span>
        </Link>
      </nav>

      <section className="app-settings-section">
        <h2 className="app-settings-title">{tr("Support")}</h2>
        <a className="app-settings-link" href="/integrations/ai">
          <span className="app-settings-row">
            <span className="app-settings-info">
              <span className="app-settings-name">{tr("AI integration")}</span>
              <span className="app-settings-muted">{tr("Connect your assistant with OAuth")}</span>
            </span>
            <ChevronIcon />
          </span>
        </a>
      </section>

      <section className="app-settings-section">
        <h2 className="app-settings-title">{tr("Version")}</h2>
        <p className="app-settings-muted">{`${WEB_VERSION} · web`}</p>
      </section>

      <SignOut
        action={signOutAction}
        labels={{
          signOut: tr("Sign out"),
          question: tr("Are you sure?"),
          cancel: tr("Cancel"),
        }}
      />

      <p className="app-settings-muted">
        {tr("Session by HttpOnly cookie. The proxy refreshes it and the server decides permissions.")}
      </p>
    </div>
  );
}
