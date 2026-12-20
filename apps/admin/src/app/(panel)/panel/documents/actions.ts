"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CategoryNotFoundError } from "@027apps/documents/catalogue.js";
import { DocumentsDomainError } from "@027apps/documents/errors.js";
import {
  createHolder,
  deleteHolder,
  updateHolder,
  type CreateHolderInput,
  type UpdateHolderInput,
} from "@027apps/documents/holders.js";
import {
  applyRenewalAction,
  archiveDocument,
  createDocument,
  deleteDocument,
  disableDocumentAlerts,
  enableDocumentAlerts,
  updateDocument,
  type CreateDocumentInput,
  type UpdateDocumentInput,
} from "@027apps/documents/service.js";
import { documentsDeps, revealDocumentNumberForUser } from "@/lib/documents";
import type { RevealDocumentNumberResult } from "@/lib/document-numbers";
import { panelLocale } from "@/lib/panel-locale";
import type { PanelUser } from "@/lib/panel-guard";
import { requirePanel } from "@/lib/panel-guard";
import { loadModuleDetail } from "@/lib/panel-modules";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MODULE_PATH = "/panel/documents";
const DOCUMENTS_PATH = "/panel/documents/documents";
const HOLDERS_PATH = "/panel/documents/holders";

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

function fail(base: string, code: string): never {
  const separator = base.includes("?") ? "&" : "?";
  redirect(`${base}${separator}error=${encodeURIComponent(code)}`);
}

function errorCode(error: unknown): string {
  if (error instanceof DocumentsDomainError) return error.code;
  if (error instanceof CategoryNotFoundError) return "category_not_found";
  return "failed";
}

async function requireDocumentsPanel(base: string): Promise<PanelUser> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) fail(base, "forbidden");
  const detail = await loadModuleDetail("documents");
  if (!detail.ok || detail.module.state !== "active") fail(base, "unavailable");
  return gate.user;
}

async function panelDeps(user: PanelUser) {
  const { documents } = await documentsDeps();
  return {
    ...documents,
    caller: {
      kind: "session" as const,
      userId: user.id,
      role: user.role,
    },
    locale: panelLocale(user),
  };
}

function text(data: FormData, key: string): string | null {
  const value = data.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function requireId(data: FormData, key: string, back: string): string {
  const value = text(data, key);
  if (!value || !UUID.test(value)) fail(back, "validation_failed");
  return value;
}

function documentBack(id: string | null): string {
  return id ? `${DOCUMENTS_PATH}?document=${encodeURIComponent(id)}` : DOCUMENTS_PATH;
}

/** Creates a document from the panel form: category and holder are mandatory. */
export async function createDocumentAction(formData: FormData): Promise<void> {
  const user = await requireDocumentsPanel(`${DOCUMENTS_PATH}?new=1`);
  const holderId = text(formData, "holder_id");
  const categoryKey = text(formData, "category_key");
  if (!holderId || !categoryKey) {
    fail(`${DOCUMENTS_PATH}?new=1`, "validation_failed");
  }
  const deps = await panelDeps(user);
  const input: CreateDocumentInput = {
    holder_id: holderId,
    category_key: categoryKey,
    subject: text(formData, "subject"),
    issuer: text(formData, "issuer"),
    number: text(formData, "number"),
    issued_on: text(formData, "issued_on"),
    expires_on: text(formData, "expires_on"),
    ...(text(formData, "visibility")
      ? { visibility: text(formData, "visibility") as CreateDocumentInput["visibility"] }
      : {}),
    alerts_enabled: formData.has("alerts_enabled"),
    locale: deps.locale,
  };

  let created: Awaited<ReturnType<typeof createDocument>>;
  try {
    created = await createDocument(deps, user.id, input);
  } catch (error) {
    fail(`${DOCUMENTS_PATH}?new=1`, errorCode(error));
  }
  revalidatePath(DOCUMENTS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${DOCUMENTS_PATH}?document=${created.document.id}&ok=created`);
}

/** Edits a document; the alerts switch is only sent when the form offered it. */
export async function updateDocumentAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const editBack = rawId
    ? `${DOCUMENTS_PATH}?edit=${encodeURIComponent(rawId)}`
    : DOCUMENTS_PATH;
  const user = await requireDocumentsPanel(editBack);
  const id = requireId(formData, "document", editBack);
  const deps = await panelDeps(user);

  const input: UpdateDocumentInput = { locale: deps.locale };
  for (const [key, field] of [
    ["category_key", "category_key"],
    ["subject", "subject"],
    ["issuer", "issuer"],
    ["issued_on", "issued_on"],
    ["expires_on", "expires_on"],
    ["visibility", "visibility"],
  ] as const) {
    if (formData.has(key)) {
      (input as Record<string, unknown>)[field] = text(formData, key);
    }
  }
  if (formData.has("number")) {
    const number = text(formData, "number");
    if (number !== null) input.number = number;
    else if (formData.has("remove_number")) input.number = null;
  } else if (formData.has("remove_number")) {
    input.number = null;
  }
  if (formData.has("alerts_field")) {
    input.alerts_enabled = formData.has("alerts_enabled");
  }

  try {
    await updateDocument(deps, user.id, id, input);
  } catch (error) {
    fail(editBack, errorCode(error));
  }
  revalidatePath(DOCUMENTS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${DOCUMENTS_PATH}?document=${id}&ok=updated`);
}

/** Deletes a document after the service unlinks its event when available. */
export async function deleteDocumentAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const back = documentBack(rawId);
  const user = await requireDocumentsPanel(back);
  const id = requireId(formData, "document", back);
  const deps = await panelDeps(user);
  try {
    await deleteDocument(deps, user.id, id);
  } catch (error) {
    fail(back, errorCode(error));
  }
  revalidatePath(DOCUMENTS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${DOCUMENTS_PATH}?ok=deleted`);
}

/** Starts, finishes or cancels a renewal cycle from the detail page. */
export async function renewDocumentAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const back = documentBack(rawId);
  const user = await requireDocumentsPanel(back);
  const id = requireId(formData, "document", back);
  const action = text(formData, "action");
  if (action !== "start" && action !== "finish" && action !== "cancel") {
    fail(back, "validation_failed");
  }
  const expiresOn = text(formData, "expires_on");
  const deps = await panelDeps(user);
  try {
    await applyRenewalAction(deps, user.id, id, {
      action,
      ...(expiresOn ? { expires_on: expiresOn } : {}),
    });
  } catch (error) {
    fail(back, errorCode(error));
  }
  revalidatePath(DOCUMENTS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${DOCUMENTS_PATH}?document=${id}&ok=renewal`);
}

/** Archives or unarchives a document without changing its renewal state. */
export async function archiveDocumentAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const back = documentBack(rawId);
  const user = await requireDocumentsPanel(back);
  const id = requireId(formData, "document", back);
  const archived = text(formData, "archived");
  if (archived !== "true" && archived !== "false") fail(back, "validation_failed");
  const deps = await panelDeps(user);
  try {
    await archiveDocument(deps, user.id, id, archived === "true");
  } catch (error) {
    fail(back, errorCode(error));
  }
  revalidatePath(DOCUMENTS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${DOCUMENTS_PATH}?document=${id}&ok=archived`);
}

/** Turns the per-document alerts switch on or off through the event bridge. */
export async function setDocumentAlertsAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const back = documentBack(rawId);
  const user = await requireDocumentsPanel(back);
  const id = requireId(formData, "document", back);
  const enabled = formData.has("alerts_enabled");
  const deps = await panelDeps(user);
  try {
    if (enabled) {
      await enableDocumentAlerts(deps, user.id, id, { locale: deps.locale });
    } else {
      await disableDocumentAlerts(deps, user.id, id);
    }
  } catch (error) {
    fail(back, errorCode(error));
  }
  revalidatePath(DOCUMENTS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${DOCUMENTS_PATH}?document=${id}&ok=${enabled ? "alerts_on" : "alerts_off"}`);
}

/** Creates a holder from the holders page. */
export async function createHolderAction(formData: FormData): Promise<void> {
  const user = await requireDocumentsPanel(HOLDERS_PATH);
  const displayName = text(formData, "display_name");
  const userId = text(formData, "user_id");
  const input: CreateHolderInput = {
    display_name: displayName ?? "",
    user_id: userId,
  };
  const deps = await panelDeps(user);
  try {
    await createHolder(deps, user.id, input);
  } catch (error) {
    fail(HOLDERS_PATH, errorCode(error));
  }
  revalidatePath(HOLDERS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${HOLDERS_PATH}?ok=created`);
}

/** Renames, links/unlinks a user or archives/unarchives one holder. */
export async function updateHolderAction(formData: FormData): Promise<void> {
  const user = await requireDocumentsPanel(HOLDERS_PATH);
  const id = requireId(formData, "holder", HOLDERS_PATH);
  const input: UpdateHolderInput = {};
  if (formData.has("display_name")) input.display_name = text(formData, "display_name") ?? "";
  if (formData.has("user_id")) input.user_id = text(formData, "user_id");
  if (formData.has("archived")) {
    const archived = text(formData, "archived");
    if (archived !== "true" && archived !== "false") fail(HOLDERS_PATH, "validation_failed");
    input.archived = archived === "true";
  }
  const deps = await panelDeps(user);
  try {
    await updateHolder(deps, user.id, id, input);
  } catch (error) {
    fail(HOLDERS_PATH, errorCode(error));
  }
  revalidatePath(HOLDERS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${HOLDERS_PATH}?ok=updated`);
}

/** Deletes an empty holder; one with documents is refused by the service. */
export async function deleteHolderAction(formData: FormData): Promise<void> {
  const user = await requireDocumentsPanel(HOLDERS_PATH);
  const id = requireId(formData, "holder", HOLDERS_PATH);
  const deps = await panelDeps(user);
  try {
    await deleteHolder(deps, user.id, id);
  } catch (error) {
    fail(HOLDERS_PATH, errorCode(error));
  }
  revalidatePath(HOLDERS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${HOLDERS_PATH}?ok=deleted`);
}
