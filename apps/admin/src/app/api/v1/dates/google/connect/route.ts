import { createGoogleRuntime, googleRedirectUri, resolveGoogleOrigin } from "@/lib/dates-google";
import { handleGoogleRoute, json, requestOrigin } from "@/lib/dates-google-route";
import { GoogleConnectionError } from "@027apps/dates/google/types.js";
import {
  buildGoogleAuthUrl,
  createGoogleOAuthState,
} from "@027apps/dates/google/oauth.js";

/** POST /api/v1/dates/google/connect — starts OAuth: returns the Google authorization URL and its state. */
export async function POST(req: Request) {
  return handleGoogleRoute(
    req,
    { scopes: ["dates:read_write"], rateLimit: { identity: "user", limit: 20 } },
    async ({ db, encryption, userId }) => {
      const runtime = await createGoogleRuntime({ db, encryption });
      if (!runtime) throw new GoogleConnectionError("not_configured");
      const origin = await resolveGoogleOrigin(db, requestOrigin(req));
      const redirectUri = googleRedirectUri(origin);
      const state = await createGoogleOAuthState({ store: runtime.deps.store }, userId);
      const authUrl = buildGoogleAuthUrl({
        clientId: runtime.config.clientId,
        redirectUri,
        state,
      });
      return json({ authUrl, redirectUri });
    },
  );
}
