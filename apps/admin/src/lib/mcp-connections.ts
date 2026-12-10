import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { listOauthGrants, revokeOauthGrant } from "@027apps/core/mcp/grants.js";
import { mcpModuleInfos } from "@/lib/mcp/module-info";
import { oauthClientNames } from "@/lib/oauth-clients";
import {
  describeConsentScopes,
  type ConsentModule,
  type ModuleScopeAccess,
} from "@/lib/oauth-consent";

/**
 * The caller's MCP connections, as the native app presents them.
 *
 * It is the same data Ajustes → Conexiones shows in the panel, shaped for a
 * JSON client: the instance grant (`public.oauth_grants`) owns what a client may
 * do, the authorization server owns its name. Nothing is reimplemented here —
 * `listOauthGrants` and `revokeOauthGrant` are the domain, and the module
 * grouping is the consent screen's own `describeConsentScopes`, so the app can
 * never describe a grant differently from the panel.
 */

/**
 * One module a connection can reach, with the access it was approved for.
 * Type aliases, not interfaces: the route hands them to the door's `JsonValue`,
 * which needs an anonymous object type.
 */
export type ConnectionModule = {
  key: string;
  name: string;
  access: ModuleScopeAccess;
};

export type McpConnection = {
  client_id: string;
  client_name: string;
  /** ISO instant of the first approval; a re-approval does not rewrite it. */
  created_at: string;
  modules: ConnectionModule[];
};

/** The active grants of one member, newest first, named for `locale`. */
export async function listMcpConnections(
  db: QueryClient,
  userId: string,
  locale: string,
): Promise<McpConnection[]> {
  const [grants, names, infos] = await Promise.all([
    listOauthGrants(db, userId),
    // Decoration: an OAuth project without the admin API falls back to the id.
    oauthClientNames(),
    mcpModuleInfos(locale),
  ]);
  const modules: ConsentModule[] = infos.map(({ key, name, description }) => ({
    key,
    name,
    description,
  }));

  return grants.map((grant) => {
    const described = describeConsentScopes(grant.scopes.join(" "), modules);
    return {
      client_id: grant.clientId,
      client_name: names.get(grant.clientId) ?? grant.clientId,
      created_at: grant.createdAt,
      modules: described.groups.flatMap((group) => {
        if (!group.module) return [];
        const access: ModuleScopeAccess = group.scopes.some(
          (scope) => scope.type === "module" && scope.access === "read_write",
        )
          ? "read_write"
          : "read";
        return [{ key: group.module.key, name: group.module.name, access }];
      }),
    };
  });
}

/**
 * Ends one grant at the authorization server. Best effort on purpose: the
 * instance grant is already the MCP gate's source of truth, so a Supabase that
 * cannot be reached leaves no access behind, only a stale refresh token.
 *
 * The SDK's `auth.oauth.revokeGrant` reads the access token from a persisted
 * session; an API request carries it in the header instead, so this calls the
 * same `DELETE /user/oauth/grants` endpoint the SDK calls.
 */
export async function revokeUpstreamGrant(
  clientId: string,
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key || !accessToken) return false;

  try {
    const response = await fetcher(
      `${url.replace(/\/+$/, "")}/auth/v1/user/oauth/grants?client_id=${encodeURIComponent(clientId)}`,
      {
        method: "DELETE",
        headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      },
    );
    return response.ok;
  } catch {
    return false;
  }
}

export interface DisconnectInput {
  db: QueryClient;
  userId: string;
  clientId: string;
  /** The caller's own bearer; the upstream revoke acts as its user. */
  accessToken: string;
  revokeUpstream?: (clientId: string, accessToken: string) => Promise<boolean>;
}

/**
 * Disconnects one client: marks the instance grant revoked first (immediate
 * effect on every MCP call) and asks the authorization server to end its grant
 * too. Idempotent — a second call closes nothing and still succeeds, and the
 * grant of another member is never touched because the userId is the caller's.
 */
export async function disconnectMcpConnection({
  db,
  userId,
  clientId,
  accessToken,
  revokeUpstream = revokeUpstreamGrant,
}: DisconnectInput): Promise<{ revoked: boolean }> {
  const revoked = await revokeOauthGrant(db, userId, clientId);
  try {
    await revokeUpstream(clientId, accessToken);
  } catch {
    // The instance grant already closed MCP access; the upstream revoke is extra.
  }
  return { revoked };
}
