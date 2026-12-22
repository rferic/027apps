import { createPostgresGoogleStore } from "@027apps/dates/google/store-postgres.js";
import { getGoogleConnectionView } from "@027apps/dates/google/connection.js";
import {
  googleRedirectUri,
  readGoogleOAuthConfig,
  resolveGoogleOrigin,
} from "@/lib/dates-google";
import { handleGoogleRoute, json, requestOrigin } from "@/lib/dates-google-route";

/** GET /api/v1/dates/google/status — configuration, redirect URI and the caller's connection (no tokens). */
export async function GET(req: Request) {
  return handleGoogleRoute(
    req,
    { scopes: ["dates:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ db, encryption, userId }) => {
      const [config, origin] = await Promise.all([
        readGoogleOAuthConfig(db, encryption),
        resolveGoogleOrigin(db, requestOrigin(req)),
      ]);
      const store = createPostgresGoogleStore({ db });
      const connection = await getGoogleConnectionView(store, userId);
      return json({
        configured: config !== null,
        redirectUri: googleRedirectUri(origin),
        connection,
      });
    },
  );
}
