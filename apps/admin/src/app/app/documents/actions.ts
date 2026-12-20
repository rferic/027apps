"use server";

import { requireAppSession } from "@/lib/app/session";
import type { RevealDocumentNumberResult } from "@/lib/document-numbers";
import { revealDocumentNumberForUser } from "@/lib/documents";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * PWA reveal button action: the server action keeps the session out of
 * JavaScript and calls the same service, module gate and hour budget as the
 * API route.
 */
export async function revealDocumentNumberAction(
  documentId: string,
): Promise<RevealDocumentNumberResult> {
  const user = await requireAppSession();
  if (typeof documentId !== "string" || !UUID.test(documentId)) {
    return { ok: false, code: "not_found" };
  }
  return revealDocumentNumberForUser(user.id, documentId);
}
