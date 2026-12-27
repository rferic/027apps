import { SettingsSectionHeader } from "@/components/app/settings/section-header";
import { EmptyState } from "@/components/app/states";
import { formatDate } from "@/lib/format-date";
import { requireAppSession } from "@/lib/app/session";
import { loadNotificationDevices } from "@/lib/app/settings";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { webPushPublicKeyFromEnv } from "@/lib/pwa/push-config";
import { requestLocale } from "@/lib/request-locale";
import { notificationLabel } from "./notification-label";
import { WebPushControl } from "./web-push-control";

/** Reads the session, the locale and the account's devices: no static shell. */
export const instant = false;

/**
 * Notifications: this browser's own Web Push subscription (when the instance
 * has VAPID keys) plus the preferences that belong to each registered phone.
 * The browser registers only after the visitor grants permission, and turning
 * it off removes the device from the server.
 */
export default async function AppNotificationsPage() {
  const user = await requireAppSession();
  const [locale, devices] = await Promise.all([
    requestLocale(),
    loadNotificationDevices(user),
  ]);
  const tr = pwaTranslator(locale);
  const vapidPublicKey = webPushPublicKeyFromEnv();

  return (
    <div className="app-page app-settings-page">
      <SettingsSectionHeader title={tr("Notifications")} backLabel={tr("Back")} />

      <p className="app-settings-muted">
        {tr("Notifications are set per phone, not per account.")}
      </p>

      <section className="app-settings-section">
        <h2 className="app-settings-title">{tr("This device")}</h2>
        {vapidPublicKey ? (
          <WebPushControl
            vapidPublicKey={vapidPublicKey}
            labels={{
              enable: tr("Enable notifications"),
              disable: tr("Disable notifications"),
              enabled: tr("Notifications are enabled on this browser."),
              disabled: tr("Notifications are off on this browser."),
              denied: tr("Notifications are blocked for this app in your browser settings."),
              unsupported: tr("This browser cannot receive web notifications."),
              error: tr("Could not change web notifications. Try again."),
              working: tr("Saving…"),
            }}
          />
        ) : (
          <p className="app-settings-muted">
            {tr("Web notifications are not configured on this server.")}
          </p>
        )}
      </section>

      {devices.length === 0 ? (
        <EmptyState message={tr("No devices are registered for notifications yet.")} />
      ) : (
        devices.map(({ device, groups }) => (
          <section key={device.id} className="app-settings-section">
            <header className="app-settings-device-head">
              <h2 className="app-settings-title">
                {device.platform === "android"
                  ? "Android"
                  : device.platform === "ios"
                    ? "iOS"
                    : tr("Web")}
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
