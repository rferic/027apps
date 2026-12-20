"use server";

import type { RevealDocumentNumberResult } from "@/lib/document-numbers";
import { revealDocumentNumberForUser } from "@/lib/documents";
import { loadModuleDetail } from "@/lib/panel-modules";
import { requirePanel } from "@/lib/panel-guard";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Panel reveal button action: the admin session and an active module are
 * checked here, then the shared service and 60-per-hour reveal budget run.
 */
export async function revealPanelDocumentNumberAction(
  documentId: string,
): Promise<RevealDocumentNumberResult> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) return { ok: false, code: "not_found" };
  const detail = await loadModuleDetail("documents");
  if (!detail.ok || detail.module.state !== "active") {
    return { ok: false, code: "not_found" };
  }
  if (typeof documentId !== "string" || !UUID.test(documentId)) {
    return { ok: false, code: "not_found" };
  }
  return revealDocumentNumberForUser(gate.user.id, documentId);
}
