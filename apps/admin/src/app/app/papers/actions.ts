"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CategoryNotFoundError } from "@027apps/papers/catalogue.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";
import type {
  CreateDocumentInput,
  RenewalActionInput,
  UpdateDocumentInput,
} from "@027apps/papers/service.js";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock, type AppWriteBlock } from "@/lib/app/write-guard";
import type { PaperFailure } from "@/lib/app/papers-labels";
import {
  archivePaper,
  createPaper,
  deletePaper,
  renewPaper,
  setPaperAlerts,
  updatePaper,
} from "@/lib/app/papers";
import type { RevealDocumentNumberResult } from "@/lib/document-numbers";
import { revealDocumentNumberForUser } from "@/lib/papers";
import { requestLocale } from "@/lib/request-locale";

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

/**
 * Result of every Papers form action. Failures carry the domain or guard code
 * so the screen shows the same sentence in the request language.
 */
export interface PaperActionState {
  status: "idle" | "success" | "error";
  failure?: PaperFailure;
}

function failureOf(error: unknown): PaperFailure {
  if (error instanceof DocumentsDomainError) return error.code;
  if (error instanceof CategoryNotFoundError) return "category_not_found";
  return "failed";
}

function blocked(block: AppWriteBlock): PaperActionState {
  return { status: "error", failure: block };
}

function formText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function checked(formData: FormData, key: string): boolean {
  return formData.has(key);
}

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value.length === 0 ? null : value));

const optionalDate = z
  .union([z.literal(""), z.iso.date()])
  .transform((value) => (value === "" ? null : value));

const alertDaysField = z.string().max(200).optional();

const createFormSchema = z.object({
  category_key: z.string().trim().min(1).max(64),
  title: nullableText(120),
  subject: nullableText(60),
  issuer: nullableText(80),
  number: z
    .string()
    .max(200)
    .transform((value) => (value.trim().length === 0 ? null : value.trim())),
  issued_on: optionalDate,
  expires_on: optionalDate,
  alerts_present: z.boolean(),
  alerts_enabled: z.boolean(),
  alert_days: alertDaysField,
});

const updateFormSchema = z.object({
  document: z.uuid(),
  category_key: z.string().trim().min(1).max(64),
  title: nullableText(120),
  subject: nullableText(60),
  issuer: nullableText(80),
  number: z.string().max(200),
  remove_number: z.boolean(),
  issued_on: optionalDate,
  expires_on: optionalDate,
  alerts_present: z.boolean(),
  alerts_enabled: z.boolean(),
  alert_days: alertDaysField,
});

/**
 * Parses the comma-separated `alert_days` hidden field: absent keeps the
 * document's value; an empty list or non-integer entries reject the form so
 * the service's validation error surfaces as `validation_failed`.
 */
function parseAlertDaysField(raw: string | undefined): number[] | null | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return [];
  const parts = trimmed.split(",").map((part) => part.trim());
  if (parts.some((part) => !/^\d{1,3}$/.test(part))) return null;
  return parts.map(Number);
}

const renewalFormSchema = z
  .object({
    document: z.uuid(),
    action: z.enum(["start", "finish", "cancel"]),
    expires_on: z.union([z.literal(""), z.iso.date()]).optional(),
    number_mode: z.enum(["keep", "change"]).optional(),
    number: z.string().max(200).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.action === "finish" && (!value.expires_on || value.expires_on === "")) {
      ctx.addIssue({
        code: "custom",
        path: ["expires_on"],
        message: "expires_on is required to finish a renewal",
      });
    }
  });

const archiveFormSchema = z.object({
  document: z.uuid(),
  archived: z.enum(["true", "false"]),
});

const alertsFormSchema = z.object({
  document: z.uuid(),
});

function createInput(
  parsed: z.output<typeof createFormSchema>,
  alertDays: number[] | undefined,
): CreateDocumentInput {
  const { alerts_present, alerts_enabled, ...fields } = parsed;
  return {
    category_key: fields.category_key,
    title: fields.title,
    subject: fields.subject,
    issuer: fields.issuer,
    number: fields.number,
    issued_on: fields.issued_on,
    expires_on: fields.expires_on,
    ...(alerts_present && alerts_enabled ? { alerts_enabled: true } : {}),
    ...(alertDays !== undefined ? { alert_days: alertDays } : {}),
  };
}

function updateInput(
  parsed: z.output<typeof updateFormSchema>,
  alertDays: number[] | undefined,
): UpdateDocumentInput {
  const trimmedNumber = parsed.number.trim();
  const numberField = parsed.remove_number
    ? { number: null }
    : trimmedNumber.length > 0
      ? { number: trimmedNumber }
      : {};
  return {
    category_key: parsed.category_key,
    title: parsed.title,
    subject: parsed.subject,
    issuer: parsed.issuer,
    issued_on: parsed.issued_on,
    expires_on: parsed.expires_on,
    ...numberField,
    ...(parsed.alerts_present ? { alerts_enabled: parsed.alerts_enabled } : {}),
    ...(alertDays !== undefined ? { alert_days: alertDays } : {}),
  };
}

/** Creates a document from the PWA form: category is mandatory. */
export async function createDocumentAction(
  _previous: PaperActionState,
  formData: FormData,
): Promise<PaperActionState> {
  const user = await requireAppSession();
  const block = await appWriteBlock(user.id);
  if (block) return blocked(block);
  const parsed = createFormSchema.safeParse({
    category_key: formText(formData, "category_key"),
    title: formText(formData, "title"),
    subject: formText(formData, "subject"),
    issuer: formText(formData, "issuer"),
    number: formText(formData, "number"),
    issued_on: formText(formData, "issued_on"),
    expires_on: formText(formData, "expires_on"),
    alerts_present: formData.has("alerts_field"),
    alerts_enabled: checked(formData, "alerts_enabled"),
    alert_days: formData.has("alert_days") ? formText(formData, "alert_days") : undefined,
  });
  if (!parsed.success) return { status: "error", failure: "validation_failed" };
  const alertDays = parseAlertDaysField(parsed.data.alert_days);
  if (alertDays === null) return { status: "error", failure: "validation_failed" };
  let created: { id: string };
  try {
    const locale = await requestLocale();
    created = await createPaper(user, locale, createInput(parsed.data, alertDays));
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  redirect(`/app/papers/${created.id}`);
}

/** Edits a document, its optional number and the alerts switch. */
export async function updateDocumentAction(
  _previous: PaperActionState,
  formData: FormData,
): Promise<PaperActionState> {
  const user = await requireAppSession();
  const block = await appWriteBlock(user.id);
  if (block) return blocked(block);
  const parsed = updateFormSchema.safeParse({
    document: formText(formData, "document"),
    category_key: formText(formData, "category_key"),
    title: formText(formData, "title"),
    subject: formText(formData, "subject"),
    issuer: formText(formData, "issuer"),
    number: formText(formData, "number"),
    remove_number: checked(formData, "remove_number"),
    issued_on: formText(formData, "issued_on"),
    expires_on: formText(formData, "expires_on"),
    alerts_present: formData.has("alerts_field"),
    alerts_enabled: checked(formData, "alerts_enabled"),
    alert_days: formData.has("alert_days") ? formText(formData, "alert_days") : undefined,
  });
  if (!parsed.success) return { status: "error", failure: "validation_failed" };
  const alertDays = parseAlertDaysField(parsed.data.alert_days);
  if (alertDays === null) return { status: "error", failure: "validation_failed" };
  try {
    const locale = await requestLocale();
    await updatePaper(user, locale, parsed.data.document, updateInput(parsed.data, alertDays));
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  redirect(`/app/papers/${parsed.data.document}`);
}

/** Deletes a document after the service unlinks its event when available. */
export async function deleteDocumentAction(
  _previous: PaperActionState,
  formData: FormData,
): Promise<PaperActionState> {
  const user = await requireAppSession();
  const block = await appWriteBlock(user.id);
  if (block) return blocked(block);
  const parsed = z.uuid().safeParse(formText(formData, "document"));
  if (!parsed.success) return { status: "error", failure: "validation_failed" };
  try {
    await deletePaper(user, parsed.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  redirect("/app/papers");
}

function renewalInputFrom(
  parsed: z.output<typeof renewalFormSchema>,
): RenewalActionInput | null {
  if (parsed.action !== "finish") return { action: parsed.action };
  const expiresOn = parsed.expires_on ?? "";
  if ((parsed.number_mode ?? "keep") !== "change") {
    return { action: "finish", expires_on: expiresOn };
  }
  const replacement = (parsed.number ?? "").trim();
  if (replacement.length === 0) return null;
  return { action: "finish", expires_on: expiresOn, number: replacement };
}

/** Starts, finishes or cancels a renewal cycle from the detail screen. */
export async function renewDocumentAction(
  _previous: PaperActionState,
  formData: FormData,
): Promise<PaperActionState> {
  const user = await requireAppSession();
  const block = await appWriteBlock(user.id);
  if (block) return blocked(block);
  const parsed = renewalFormSchema.safeParse({
    document: formText(formData, "document"),
    action: formText(formData, "action"),
    expires_on: formText(formData, "expires_on"),
    number_mode: formText(formData, "number_mode") || undefined,
    number: formText(formData, "number"),
  });
  if (!parsed.success) return { status: "error", failure: "validation_failed" };
  const input = renewalInputFrom(parsed.data);
  if (input === null) return { status: "error", failure: "validation_failed" };
  try {
    await renewPaper(user, parsed.data.document, input);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** Archives or unarchives a document without changing its renewal state. */
export async function archiveDocumentAction(
  _previous: PaperActionState,
  formData: FormData,
): Promise<PaperActionState> {
  const user = await requireAppSession();
  const block = await appWriteBlock(user.id);
  if (block) return blocked(block);
  const parsed = archiveFormSchema.safeParse({
    document: formText(formData, "document"),
    archived: formText(formData, "archived"),
  });
  if (!parsed.success) return { status: "error", failure: "validation_failed" };
  try {
    await archivePaper(user, parsed.data.document, parsed.data.archived === "true");
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** Turns the per-document alerts switch on or off through the event bridge. */
export async function setPaperAlertsAction(
  _previous: PaperActionState,
  formData: FormData,
): Promise<PaperActionState> {
  const user = await requireAppSession();
  const block = await appWriteBlock(user.id);
  if (block) return blocked(block);
  if (!formData.has("alerts_field")) return { status: "error", failure: "validation_failed" };
  const parsed = alertsFormSchema.safeParse({
    document: formText(formData, "document"),
  });
  if (!parsed.success) return { status: "error", failure: "validation_failed" };
  const alertDays = parseAlertDaysField(
    formData.has("alert_days") ? formText(formData, "alert_days") : undefined,
  );
  if (alertDays === null) return { status: "error", failure: "validation_failed" };
  try {
    const locale = await requestLocale();
    const enabled = checked(formData, "alerts_enabled");
    await setPaperAlerts(
      user,
      locale,
      parsed.data.document,
      alertDays === undefined ? { enabled } : { enabled, alertDays },
    );
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}
