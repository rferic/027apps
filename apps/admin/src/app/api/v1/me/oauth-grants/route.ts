import { withDoor } from "@027apps/core/api/door.js";
import { DEFAULT_READ_LIMIT } from "@027apps/core/api/rate-limits.js";
import { DomainError } from "@027apps/core/errors.js";
import { SUPPORTED_LOCALES } from "@027apps/i18n/types.js";
import { getInfra } from "@/lib/api/door";
import { listMcpConnections } from "@/lib/mcp-connections";

/** `?locale=` names the modules; an unknown value is a 400, never a silent English UI. */
function localeOf(value: string | null): string {
  if (value === null || value === "") return "en";
  if (!(SUPPORTED_LOCALES as readonly string[]).includes(value)) {
    throw new DomainError("validation_failed", "invalid locale");
  }
  return value;
}

/**
 * GET /api/v1/me/oauth-grants — the assistants this member approved, with the
 * client's name, the modules and access it holds and the day it was approved.
 *
 * It mirrors the panel's Ajustes → Conexiones: the grant is per member and
 * session-only, because a connection is the member's own security posture.
 */
export async function GET(req: Request) {
  const { deps, auth, settingsDeps } = await getInfra();
  return withDoor(
    req,
    {
      scopes: ["profile:read"],
      auth,
      rateLimit: { identity: "user", limit: DEFAULT_READ_LIMIT, bucket: "oauth-grants" },
    },
    deps,
    async (ctx) => {
      if (ctx.caller.kind !== "session") throw new DomainError("insufficient_scope");
      return {
        grants: await listMcpConnections(
          settingsDeps.db,
          ctx.caller.userId,
          localeOf(ctx.searchParams.get("locale")),
        ),
      };
    },
  );
}
