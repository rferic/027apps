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

const createFormSchema = z.object({
  holder_id: z.uuid(),
  category_key: z.string().trim().min(1).max(64),
  subject: nullableText(60),
  issuer: nullableText(80),
  number: z
    .string()
    .max(200)
    .transform((value) => (value.trim().length === 0 ? null : value.trim())),
  issued_on: optionalDate,
  expires_on: optionalDate,
  visibility: z.enum(["household", "private"]).optional(),
  alerts_present: z.boolean(),
  alerts_enabled: z.boolean(),
});

const updateFormSchema = z.object({
  document: z.uuid(),
  category_key: z.string().trim().min(1).max(64),
  subject: nullableText(60),
  issuer: nullableText(80),
  number: z.string().max(200),
  remove_number: z.boolean(),
  issued_on: optionalDate,
  expires_on: optionalDate,
  visibility: z.enum(["household", "private"]),
  alerts_present: z.boolean(),
  alerts_enabled: z.boolean(),
});

const renewalFormSchema = z
  .object({
    document: z.uuid(),
    action: z.enum(["start", "finish", "cancel"]),
    expires_on: z.union([z.literal(""), z.iso.date()]).optional(),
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
): CreateDocumentInput {
  const { alerts_present, alerts_enabled, ...fields } = parsed;
  return {
    holder_id: fields.holder_id,
    category_key: fields.category_key,
    subject: fields.subject,
    issuer: fields.issuer,
    number: fields.number,
    issued_on: fields.issued_on,
    expires_on: fields.expires_on,
    ...(fields.visibility ? { visibility: fields.visibility } : {}),
    ...(alerts_present && alerts_enabled ? { alerts_enabled: true } : {}),
  };
}

function updateInput(parsed: z.output<typeof updateFormSchema>): UpdateDocumentInput {
  const trimmedNumber = parsed.number.trim();
  const numberField = parsed.remove_number
    ? { number: null }
    : trimmedNumber.length > 0
      ? { number: trimmedNumber }
      : {};
  return {
    category_key: parsed.category_key,
    subject: parsed.subject,
    issuer: parsed.issuer,
    issued_on: parsed.issued_on,
    expires_on: parsed.expires_on,
    visibility: parsed.visibility,
    ...numberField,
    ...(parsed.alerts_present ? { alerts_enabled: parsed.alerts_enabled } : {}),
  };
}

/** Creates a document from the PWA form: category and holder are mandatory. */
export async function createDocumentAction(
  _previous: PaperActionState,
  formData: FormData,
): Promise<PaperActionState> {
  const user = await requireAppSession();
  const block = await appWriteBlock(user.id);
  if (block) return blocked(block);
  const parsed = createFormSchema.safeParse({
    holder_id: formText(formData, "holder_id"),
    category_key: formText(formData, "category_key"),
    subject: formText(formData, "subject"),
    issuer: formText(formData, "issuer"),
    number: formText(formData, "number"),
    issued_on: formText(formData, "issued_on"),
    expires_on: formText(formData, "expires_on"),
    visibility: formText(formData, "visibility") || undefined,
    alerts_present: formData.has("alerts_field"),
    alerts_enabled: checked(formData, "alerts_enabled"),
  });
  if (!parsed.success) return { status: "error", failure: "validation_failed" };
  let created: { id: string };
  try {
    const locale = await requestLocale();
    created = await createPaper(user, locale, createInput(parsed.data));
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
    subject: formText(formData, "subject"),
    issuer: formText(formData, "issuer"),
    number: formText(formData, "number"),
    remove_number: checked(formData, "remove_number"),
    issued_on: formText(formData, "issued_on"),
    expires_on: formText(formData, "expires_on"),
    visibility: formText(formData, "visibility"),
    alerts_present: formData.has("alerts_field"),
    alerts_enabled: checked(formData, "alerts_enabled"),
  });
  if (!parsed.success) return { status: "error", failure: "validation_failed" };
  try {
    const locale = await requestLocale();
    await updatePaper(user, locale, parsed.data.document, updateInput(parsed.data));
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
  });
  if (!parsed.success) return { status: "error", failure: "validation_failed" };
  const input: RenewalActionInput =
    parsed.data.action === "finish"
      ? { action: "finish", expires_on: parsed.data.expires_on ?? "" }
      : { action: parsed.data.action };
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
  try {
    const locale = await requestLocale();
    await setPaperAlerts(user, locale, parsed.data.document, checked(formData, "alerts_enabled"));
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}
