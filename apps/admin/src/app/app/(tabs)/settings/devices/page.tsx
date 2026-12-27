import { SettingsSectionHeader } from "@/components/app/settings/section-header";
import { formatDate } from "@/lib/format-date";
import { requireAppSession } from "@/lib/app/session";
import { loadAppDevices } from "@/lib/app/settings";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import { SettingsActionButton } from "../settings-action-button";

/** Reads the session, the locale and the account's devices: no static shell. */
export const instant = false;

/**
 * Devices and sessions. A device is a phone registered for push; the Android
 * app registers it on sign-in and this screen can only remove it from
 * notifications. Sessions are ended separately: revoking the others keeps this
 * browser signed in (the session id comes from the verified cookie token).
 */
export default async function AppDevicesPage() {
  const user = await requireAppSession();
  const [locale, devices] = await Promise.all([requestLocale(), loadAppDevices(user)]);
  const tr = pwaTranslator(locale);
  const active = devices.filter((device) => device.revoked_at === null);

  return (
    <div className="app-page app-settings-page">
      <SettingsSectionHeader title={tr("Devices")} backLabel={tr("Back")} />

      <section className="app-settings-section">
        <h2 className="app-settings-title">{tr("Sessions")}</h2>
        <div className="app-settings-device-head">
          <span className="app-settings-name">{tr("This browser")}</span>
          <span className="app-settings-state app-settings-state--on">{tr("Active")}</span>
        </div>
        <p className="app-settings-muted">
          {tr("Ends the sessions of every other device. This browser stays signed in.")}
        </p>
        <SettingsActionButton
          action="sign-out-others"
          label={tr("Sign out other sessions")}
          failedLabel={tr("Could not end the other sessions. Try again.")}
        />
      </section>

      <section className="app-settings-section">
        <h2 className="app-settings-title">{tr("Devices")}</h2>
        <p className="app-settings-muted">
          {tr("The Android app registers a phone when you sign in on it.")}
        </p>

        {active.length === 0 ? (
          <p className="app-settings-muted">
            {tr("No devices are registered for notifications yet.")}
          </p>
        ) : (
          <ul className="app-settings-device-list">
            {active.map((device) => (
              <li key={device.id} className="app-settings-device">
                <div className="app-settings-info">
                  <span className="app-settings-name">
                    {device.platform === "android"
                      ? "Android"
                      : device.platform === "ios"
                        ? "iOS"
                        : tr("Web")}
                  </span>
                  <span className="app-settings-muted">
                    {tr("Last used")}:{" "}
                    {formatDate(device.last_seen_at, { locale, timeZone: "UTC" })}
                  </span>
                  <span className="app-settings-muted">
                    {tr("It stops receiving push notifications. Its session stays signed in.")}
                  </span>
                </div>
                <SettingsActionButton
                  action="remove-device"
                  deviceId={device.id}
                  variant="danger"
                  label={tr("Remove")}
                  failedLabel={tr("Could not remove the device. Try again.")}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
