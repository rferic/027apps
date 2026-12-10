import { withDoor } from "@027apps/core/api/door.js";
import { DEFAULT_WRITE_LIMIT } from "@027apps/core/api/rate-limits.js";
import { DomainError } from "@027apps/core/errors.js";
import { getInfra } from "@/lib/api/door";
import { disconnectMcpConnection } from "@/lib/mcp-connections";

/** An OAuth client id from the authorization server (UUID today, opaque by contract). */
const CLIENT_ID = /^[A-Za-z0-9_-]{8,128}$/;

/**
 * DELETE /api/v1/me/oauth-grants/{clientId} — disconnect one assistant.
 *
 * Revoking the instance grant closes module access at once (the MCP gate reads
 * it on every request); the authorization server is asked to end its own grant
 * afterwards. Idempotent: a second call still answers 204 and never touches
 * another member's grant, because the update is scoped to the caller.
 */
export async function DELETE(req: Request, ctx: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await ctx.params;
  const { deps, auth, settingsDeps } = await getInfra();
  // The same bearer the door just verified; the upstream revoke acts as its user.
  const accessToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";

  return withDoor(
    req,
    {
      scopes: ["profile:write"],
      auth,
      rateLimit: { identity: "user", limit: DEFAULT_WRITE_LIMIT, bucket: "oauth-grants-revoke" },
    },
    deps,
    async (doorCtx) => {
      if (doorCtx.caller.kind !== "session") throw new DomainError("insufficient_scope");
      if (!CLIENT_ID.test(clientId)) throw new DomainError("validation_failed", "invalid client id");
      await disconnectMcpConnection({
        db: settingsDeps.db,
        userId: doorCtx.caller.userId,
        clientId,
        accessToken,
      });
      return new Response(null, { status: 204 });
    },
  );
}
