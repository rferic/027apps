"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CategoryNotFoundError } from "@027apps/papers/catalogue.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";
import {
  applyRenewalAction,
  archiveDocument,
  createDocument,
  deleteDocument,
  disableDocumentAlerts,
  enableDocumentAlerts,
  updateDocument,
  type CreateDocumentInput,
  type RenewalActionInput,
  type UpdateDocumentInput,
} from "@027apps/papers/service.js";
import { documentsDeps, revealDocumentNumberForUser } from "@/lib/papers";
import type { RevealDocumentNumberResult } from "@/lib/document-numbers";
import { panelLocale } from "@/lib/panel-locale";
import type { PanelUser } from "@/lib/panel-guard";
import { requirePanel } from "@/lib/panel-guard";
import { loadModuleDetail } from "@/lib/panel-modules";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MODULE_PATH = "/panel/papers";
const PAPERS_PATH = "/panel/papers/papers";

/**
 * Panel reveal button action: the admin session and an active module are
 * checked here, then the shared service and 60-per-hour reveal budget run.
 */
export async function revealPanelDocumentNumberAction(
  documentId: string,
): Promise<RevealDocumentNumberResult> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) return { ok: false, code: "not_found" };
  const detail = await loadModuleDetail("papers");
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

async function requirePapersPanel(base: string): Promise<PanelUser> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) fail(base, "forbidden");
  const detail = await loadModuleDetail("papers");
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

/** Parses the comma-separated `alert_days` field; absent means "keep stored". */
function alertDaysOf(data: FormData, back: string): number[] | undefined {
  if (!data.has("alert_days")) return undefined;
  const raw = text(data, "alert_days");
  if (raw === null) return [];
  const parts = raw.split(",").map((part) => part.trim());
  if (parts.some((part) => !/^\d{1,3}$/.test(part))) fail(back, "validation_failed");
  return parts.map(Number);
}

function documentBack(id: string | null): string {
  return id ? `${PAPERS_PATH}?document=${encodeURIComponent(id)}` : PAPERS_PATH;
}

function numberFieldOf(data: FormData): { number?: string | null } {
  if (data.has("number")) {
    const number = text(data, "number");
    if (number !== null) return { number };
    if (data.has("remove_number")) return { number: null };
    return {};
  }
  if (data.has("remove_number")) return { number: null };
  return {};
}

/** Creates a document from the panel form: category is mandatory. */
export async function createDocumentAction(formData: FormData): Promise<void> {
  const user = await requirePapersPanel(`${PAPERS_PATH}?new=1`);
  const categoryKey = text(formData, "category_key");
  if (!categoryKey) {
    fail(`${PAPERS_PATH}?new=1`, "validation_failed");
  }
  const deps = await panelDeps(user);
  const alertDays = alertDaysOf(formData, `${PAPERS_PATH}?new=1`);
  const input: CreateDocumentInput = {
    category_key: categoryKey,
    title: text(formData, "title"),
    subject: text(formData, "subject"),
    issuer: text(formData, "issuer"),
    number: text(formData, "number"),
    issued_on: text(formData, "issued_on"),
    expires_on: text(formData, "expires_on"),
    alerts_enabled: formData.has("alerts_enabled"),
    ...(alertDays !== undefined ? { alert_days: alertDays } : {}),
    locale: deps.locale,
  };

  let created: Awaited<ReturnType<typeof createDocument>>;
  try {
    created = await createDocument(deps, user.id, input);
  } catch (error) {
    fail(`${PAPERS_PATH}?new=1`, errorCode(error));
  }
  revalidatePath(PAPERS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${PAPERS_PATH}?document=${created.document.id}&ok=created`);
}

/** Edits a document; the alerts switch is only sent when the form offered it. */
export async function updateDocumentAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const editBack = rawId
    ? `${PAPERS_PATH}?edit=${encodeURIComponent(rawId)}`
    : PAPERS_PATH;
  const user = await requirePapersPanel(editBack);
  const id = requireId(formData, "document", editBack);
  const deps = await panelDeps(user);

  const input: UpdateDocumentInput = { locale: deps.locale };
  for (const [key, field] of [
    ["category_key", "category_key"],
    ["title", "title"],
    ["subject", "subject"],
    ["issuer", "issuer"],
    ["issued_on", "issued_on"],
    ["expires_on", "expires_on"],
  ] as const) {
    if (formData.has(key)) {
      (input as Record<string, unknown>)[field] = text(formData, key);
    }
  }
  Object.assign(input, numberFieldOf(formData));
  if (formData.has("alerts_field")) {
    input.alerts_enabled = formData.has("alerts_enabled");
  }
  const alertDays = alertDaysOf(formData, editBack);
  if (alertDays !== undefined) input.alert_days = alertDays;

  try {
    await updateDocument(deps, user.id, id, input);
  } catch (error) {
    fail(editBack, errorCode(error));
  }
  revalidatePath(PAPERS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${PAPERS_PATH}?document=${id}&ok=updated`);
}

/** Deletes a document after the service unlinks its event when available. */
export async function deleteDocumentAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const back = documentBack(rawId);
  const user = await requirePapersPanel(back);
  const id = requireId(formData, "document", back);
  const deps = await panelDeps(user);
  try {
    await deleteDocument(deps, user.id, id);
  } catch (error) {
    fail(back, errorCode(error));
  }
  revalidatePath(PAPERS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${PAPERS_PATH}?ok=deleted`);
}

function renewalActionInput(
  action: "start" | "finish" | "cancel",
  expiresOn: string | null,
  numberMode: string,
  replacementNumber: string | null,
): RenewalActionInput | null {
  if (action !== "finish") return { action };
  if (numberMode === "change" && !replacementNumber) return null;
  return {
    action,
    ...(expiresOn ? { expires_on: expiresOn } : {}),
    ...(numberMode === "change" && replacementNumber ? { number: replacementNumber } : {}),
  };
}

/** Starts, finishes or cancels a renewal cycle from the detail page. */
export async function renewDocumentAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const back = documentBack(rawId);
  const user = await requirePapersPanel(back);
  const id = requireId(formData, "document", back);
  const action = text(formData, "action");
  if (action !== "start" && action !== "finish" && action !== "cancel") {
    fail(back, "validation_failed");
  }
  const input = renewalActionInput(
    action,
    text(formData, "expires_on"),
    text(formData, "number_mode") ?? "keep",
    text(formData, "number"),
  );
  if (input === null) fail(back, "validation_failed");
  const deps = await panelDeps(user);
  try {
    await applyRenewalAction(deps, user.id, id, input);
  } catch (error) {
    fail(back, errorCode(error));
  }
  revalidatePath(PAPERS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${PAPERS_PATH}?document=${id}&ok=renewal`);
}

/** Archives or unarchives a document without changing its renewal state. */
export async function archiveDocumentAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const back = documentBack(rawId);
  const user = await requirePapersPanel(back);
  const id = requireId(formData, "document", back);
  const archived = text(formData, "archived");
  if (archived !== "true" && archived !== "false") fail(back, "validation_failed");
  const deps = await panelDeps(user);
  try {
    await archiveDocument(deps, user.id, id, archived === "true");
  } catch (error) {
    fail(back, errorCode(error));
  }
  revalidatePath(PAPERS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${PAPERS_PATH}?document=${id}&ok=archived`);
}

/** Turns the per-document alerts switch on or off through the event bridge. */
export async function setDocumentAlertsAction(formData: FormData): Promise<void> {
  const rawId = text(formData, "document");
  const back = documentBack(rawId);
  const user = await requirePapersPanel(back);
  const id = requireId(formData, "document", back);
  const enabled = formData.has("alerts_enabled");
  const alertDays = alertDaysOf(formData, back);
  const deps = await panelDeps(user);
  try {
    if (enabled) {
      await enableDocumentAlerts(deps, user.id, id, {
        locale: deps.locale,
        ...(alertDays !== undefined ? { alert_days: alertDays } : {}),
      });
    } else {
      await disableDocumentAlerts(deps, user.id, id);
    }
  } catch (error) {
    fail(back, errorCode(error));
  }
  revalidatePath(PAPERS_PATH);
  revalidatePath(MODULE_PATH);
  redirect(`${PAPERS_PATH}?document=${id}&ok=${enabled ? "alerts_on" : "alerts_off"}`);
}
