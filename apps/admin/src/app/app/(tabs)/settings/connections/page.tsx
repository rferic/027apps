import { listOauthGrants } from "@027apps/core/mcp/grants.js";
import { SettingsSectionHeader } from "@/components/app/settings/section-header";
import { getInfra } from "@/lib/api/door";
import { requireAppSession } from "@/lib/app/session";
import { formatDate } from "@/lib/format-date";
import { mcpModuleInfos } from "@/lib/mcp/module-info";
import { oauthClientNames } from "@/lib/oauth-clients";
import { describeConsentScopes, type ConsentModule } from "@/lib/oauth-consent";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import { SettingsActionButton } from "../settings-action-button";

/** Reads the session, the locale and the grants: no static shell. */
export const instant = false;

/**
 * The user's connections: every OAuth client with an active instance grant.
 *
 * The authorization server knows the client's name; `oauth_grants` knows what it
 * may do. Disconnecting marks the grant revoked (the MCP gate reads it on every
 * request) and asks Supabase to end its grant too when the API answers.
 */
export default async function AppConnectionsPage() {
  const user = await requireAppSession();
  const locale = await requestLocale();
  const tr = pwaTranslator(locale);
  const { settingsDeps } = await getInfra();
  const [grants, names, infos] = await Promise.all([
    listOauthGrants(settingsDeps.db, user.id),
    oauthClientNames(),
    mcpModuleInfos(locale),
  ]);
  const modules: ConsentModule[] = infos.map(({ key, name, description }) => ({
    key,
    name,
    description,
  }));

  return (
    <div className="app-page app-settings-page">
      <SettingsSectionHeader title={tr("Connections")} backLabel={tr("Back")} />

      <section className="app-settings-section">
        <p className="app-settings-muted">
          {tr(
            "These assistants can use your account with the permissions you approved. Disconnecting stops them at once.",
          )}
        </p>

        {grants.length === 0 ? (
          <p className="app-settings-muted">{tr("No connections yet.")}</p>
        ) : (
          <ul className="app-settings-device-list">
            {grants.map((grant) => {
              const described = describeConsentScopes(grant.scopes.join(" "), modules);
              return (
                <li key={grant.clientId} className="app-settings-device">
                  <div className="app-settings-info">
                    <span className="app-settings-name">
                      {names.get(grant.clientId) ?? grant.clientId}
                    </span>
                    <span className="app-settings-muted">
                      {tr("Connected since {date}", {
                        date: formatDate(grant.createdAt, { locale, timeZone: "UTC" }),
                      })}
                    </span>
                    {described.groups.length === 0 ? (
                      <span className="app-settings-muted">{tr("No module access.")}</span>
                    ) : (
                      described.groups.map((group) => (
                        <span key={group.id} className="app-settings-muted">
                          {group.module?.name}:{" "}
                          {group.scopes
                            .map((scope) =>
                              scope.type === "module" && scope.access === "read_write"
                                ? tr("Read and write")
                                : tr("Read"),
                            )
                            .join(" · ")}
                        </span>
                      ))
                    )}
                  </div>
                  <SettingsActionButton
                    action="revoke-connection"
                    connectionId={grant.clientId}
                    variant="danger"
                    label={tr("Disconnect")}
                    pendingLabel={tr("Disconnecting…")}
                    failedLabel={tr("Could not disconnect. Try again.")}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
