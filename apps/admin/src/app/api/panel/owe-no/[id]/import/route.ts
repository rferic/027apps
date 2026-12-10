import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { appWriteBlock } from "@/lib/app/write-guard";
import { hasPanelRole, loadPanelIdentity } from "@/lib/panel-guard";
import { loadModuleDetail } from "@/lib/panel-modules";
import { importErrorResponse, importResultResponse, runImportUpload } from "@/lib/owe-import-upload";
import { isSameOriginMutation } from "@/lib/same-origin";

/**
 * POST /api/panel/owe-no/{id}/import — the panel's Splitwise upload.
 *
 * Backlog entry 1: the wizard promised 2 MB while it went through a server
 * action, and Next caps a server action's body at 1 MB, so a 1–2 MB file was
 * refused with an error that explained nothing. It travels here instead, the
 * same way the web client's upload does, and keeps the panel's own gates: an
 * admin session, the module active, the same-origin proof, the write budget and
 * the domain's creator check.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODULE_KEY = "owe-no";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await connection();

  // A cookie-authenticated upload must prove its origin, like every `/api/v1`
  // write: browsers attach the session cookie to cross-site POSTs.
  if (!isSameOriginMutation(request)) return importErrorResponse("cors_origin_not_allowed", 403);

  const identity = await loadPanelIdentity();
  if (identity.kind !== "user") return importErrorResponse("unauthorized", 401);
  if (!hasPanelRole(identity.user, "admin")) {
    return importErrorResponse("insufficient_scope", 403);
  }

  const { id } = await params;
  if (!UUID.test(id)) return importErrorResponse("not_found", 404);

  // The module gate the page applies before rendering the wizard: a disabled
  // module has no upload endpoint either.
  const detail = await loadModuleDetail(MODULE_KEY);
  if (!detail.ok || detail.module.state !== "active") {
    return importErrorResponse("not_found", 404);
  }

  const blocked = await appWriteBlock(identity.user.id);
  if (blocked !== null) {
    return importResultResponse(blocked === "maintenance" ? 503 : 429, {
      ok: false,
      code: blocked,
    });
  }

  return runImportUpload(request, { groupId: id, userId: identity.user.id });
}
