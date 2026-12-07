import { SettingsSectionHeader } from "@/components/app/settings/section-header";
import { EmptyState } from "@/components/app/states";
import { formatDate } from "@/lib/format-date";
import { requireAppSession } from "@/lib/app/session";
import { loadNotificationDevices } from "@/lib/app/settings";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import { notificationLabel } from "./notification-label";

/** Reads the session, the locale and the account's devices: no static shell. */
export const instant = false;

/**
 * Notifications, read-only. The preferences that already exist belong to each
 * phone (sprint 17), and the Android app is the one that turns them on and off.
 * Web push arrives with the installed app (task 12), so this screen shows no
 * switch that would do nothing.
 */
export default async function AppNotificationsPage() {
  const user = await requireAppSession();
  const [locale, devices] = await Promise.all([
    requestLocale(),
    loadNotificationDevices(user),
  ]);
  const tr = pwaTranslator(locale);

  return (
    <div className="app-page app-settings-page">
      <SettingsSectionHeader title={tr("Notifications")} backLabel={tr("Back")} />

      <p className="app-settings-muted">
        {tr(
          "Notifications are set per phone, not per account. This web app only shows them; web push arrives with the installed app.",
        )}
      </p>

      {devices.length === 0 ? (
        <EmptyState
          message={tr(
            "No phone is registered for notifications yet. Install the Android app and sign in.",
          )}
        />
      ) : (
        devices.map(({ device, groups }) => (
          <section key={device.id} className="app-settings-section">
            <header className="app-settings-device-head">
              <h2 className="app-settings-title">
                {device.platform === "android" ? "Android" : "iOS"}
              </h2>
              <p className="app-settings-muted">
                {tr("Last used")}:{" "}
                {formatDate(device.last_seen_at, { locale, timeZone: "UTC" })}
              </p>
            </header>
            {groups.map((group) => (
              <div key={group.module?.key ?? "general"} className="app-settings-group">
                <p className="app-settings-group-title">
                  {group.module ? group.module.name : tr("General")}
                </p>
                <ul className="app-settings-notice-list">
                  {group.types.map((type) => (
                    <li key={type.key} className="app-settings-notice">
                      <span className="app-settings-notice-name">
                        {notificationLabel(type.key, tr)}
                      </span>
                      <span
                        className={
                          type.enabled
                            ? "app-settings-state app-settings-state--on"
                            : "app-settings-state"
                        }
                      >
                        {type.enabled ? tr("On") : tr("Off")}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
