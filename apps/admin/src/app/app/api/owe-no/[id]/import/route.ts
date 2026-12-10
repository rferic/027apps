import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { appWriteBlock } from "@/lib/app/write-guard";
import { loadPanelIdentity } from "@/lib/panel-guard";
import {
  importErrorResponse,
  importResultResponse,
  runImportUpload,
} from "@/lib/owe-import-upload";
import { isSameOriginMutation } from "@/lib/same-origin";

/**
 * POST /app/api/owe-no/{id}/import — the Splitwise upload for the web client
 * (sprint 22 security audit, H5).
 *
 * The CSV can be 2 MB, over the 1 MB server-action body limit. It travels here,
 * not through a server action, so raising the global limit is unnecessary. The
 * route repeats the same session, same-origin, write-budget and domain checks
 * the action and the API use; the shared handler in `@/lib/owe-import-upload`
 * carries the body. Preview still writes nothing and the commit stays
 * idempotent through the key the client sends.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await connection();

  // Browsers attach the session cookie to cross-site POSTs: a cookie-
  // authenticated upload must prove its origin, like every `/api/v1` write.
  if (!isSameOriginMutation(request)) return importErrorResponse("cors_origin_not_allowed", 403);

  const identity = await loadPanelIdentity();
  if (identity.kind !== "user") return importErrorResponse("unauthorized", 401);

  const { id } = await params;
  if (!UUID.test(id)) return importErrorResponse("not_found", 404);

  // Maintenance and the write budget, the same guard the API door applies.
  const blocked = await appWriteBlock(identity.user.id);
  if (blocked !== null) {
    return importResultResponse(blocked === "maintenance" ? 503 : 429, {
      ok: false,
      code: blocked,
    });
  }

  return runImportUpload(request, { groupId: id, userId: identity.user.id });
}
