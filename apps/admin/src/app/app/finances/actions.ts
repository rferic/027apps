"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import {
  changeFinancesMemberRole,
  createFinancesAccount,
  createFinancesBankAccount,
  inviteFinancesMember,
  leaveFinancesAccount,
  loadFinancesAccounts,
  removeFinancesMember,
  resetFinancesAccountData,
  setFinancesBankAccountReminder,
} from "@/lib/app/finances";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";
import { capitalizeName } from "@/lib/name-case";

/**
 * Server actions for the app's Finances screens. They are public POST
 * endpoints, so each resolves the cookie session again, applies the PWA write
 * guard and validates its fields with zod; the module's use cases re-check
 * membership, role and invariants. The browser never fetches `/api/v1` for
 * these writes.
 */

export type FinancesWriteFailure =
  | "failed"
  | "maintenance"
  | "rate_limited"
  | "forbidden"
  | "last_owner"
  | "orphaned"
  | "bank_account_exists"
  | "currency_mismatch"
  | "confirmation_mismatch"
  | "not_allowed";

export interface FinancesCreatedAccount {
  id: string;
  name: string;
  base_currency: string;
  role: "owner" | "member" | "viewer";
}

export interface FinancesCreatedBankAccount {
  id: string;
  name: string;
  institution: string | null;
  kind: string;
  currency: string;
  iban_last4: string | null;
}

export interface FinancesFormState {
  status: "idle" | "success" | "error";
  failure?: FinancesWriteFailure;
  message?: string;
  /** Present after a successful creation so the caller can select it without waiting for a reload. */
  createdAccount?: FinancesCreatedAccount;
  createdBankAccount?: FinancesCreatedBankAccount;
  /** Counts deleted by a successful group reset. */
  deleted?: { movements: number; imports: number };
}

const roleSchema = z.enum(["owner", "member", "viewer"]);
const kindSchema = z.enum(["checking", "savings", "card", "cash"]);

const accountSchema = z.object({
  name: z.string().trim().min(1).max(80),
  base_currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
});

const bankAccountSchema = z.object({
  name: z.string().trim().min(1).max(80),
  institution: z.string().trim().max(80).optional(),
  kind: kindSchema,
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  iban_last4: z.string().trim().max(4).optional(),
});

const inviteSchema = z.object({
  account: z.uuid(),
  email: z.string().trim().email().max(320),
  role: roleSchema.optional(),
});

const roleChangeSchema = z.object({
  account: z.uuid(),
  member: z.uuid(),
  role: roleSchema,
});

const resetSchema = z.object({
  account: z.uuid(),
  confirm: z.string().trim().min(1).max(80),
});

const memberIdSchema = z.object({
  account: z.uuid(),
  member: z.uuid().optional(),
});

const reminderSchema = z.object({
  account: z.uuid(),
  bank: z.uuid(),
  enabled: z.enum(["true", "false"]),
});

function text(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function nameText(formData: FormData, name: string): string | undefined {
  const value = text(formData, name);
  return value === undefined ? undefined : capitalizeName(value);
}

const REASON_FAILURES: Record<string, FinancesWriteFailure> = {
  last_owner: "last_owner",
  orphaned: "orphaned",
  bank_account_exists: "bank_account_exists",
  currency_mismatch: "currency_mismatch",
  confirmation_mismatch: "confirmation_mismatch",
};

function failureOf(error: unknown): FinancesWriteFailure {
  if (!(error instanceof DomainError)) return "failed";
  const reason = error.details?.reason;
  if (typeof reason === "string" && REASON_FAILURES[reason]) return REASON_FAILURES[reason]!;
  return error.code === "forbidden" || error.code === "not_found" ? "forbidden" : "failed";
}

async function blockedOrOrphaned(
  userId: string,
  accountId: string,
): Promise<FinancesWriteFailure | null> {
  const blocked = await appWriteBlock(userId);
  if (blocked) return blocked;
  const accounts = await loadFinancesAccounts(userId);
  const account = accounts.find((entry) => entry.id === accountId);
  return account?.orphaned ? "orphaned" : null;
}

/** POST /app/finances — creates a shared account with the caller as owner. */
export async function createAccountAction(
  _previous: FinancesFormState,
  formData: FormData,
): Promise<FinancesFormState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const parsed = accountSchema.safeParse({
    name: nameText(formData, "name"),
    base_currency: text(formData, "currency"),
  });
  if (!parsed.success) return { status: "error", failure: "failed" };
  try {
    const account = await createFinancesAccount(user.id, parsed.data);
    refresh();
    return {
      status: "success",
      createdAccount: {
        id: account.id,
        name: account.name,
        base_currency: account.base_currency,
        role: account.role ?? "owner",
      },
    };
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
}

/** Adds a bank account to a shared account (owner or member). */
export async function createBankAccountAction(
  _previous: FinancesFormState,
  formData: FormData,
): Promise<FinancesFormState> {
  const user = await requireAppSession();
  const accountId = z.uuid().safeParse(text(formData, "account"));
  if (!accountId.success) return { status: "error", failure: "failed" };
  const blocked = await blockedOrOrphaned(user.id, accountId.data);
  if (blocked) return { status: "error", failure: blocked };
  const parsed = bankAccountSchema.safeParse({
    name: nameText(formData, "name"),
    institution: nameText(formData, "institution"),
    kind: text(formData, "kind"),
    currency: text(formData, "currency"),
    iban_last4: text(formData, "iban_last4"),
  });
  if (!parsed.success) return { status: "error", failure: "failed" };
  try {
    const bankAccount = await createFinancesBankAccount(user.id, accountId.data, parsed.data);
    refresh();
    return {
      status: "success",
      createdBankAccount: {
        id: bankAccount.id,
        name: bankAccount.name,
        institution: bankAccount.institution,
        kind: bankAccount.kind,
        currency: bankAccount.currency,
        iban_last4: bankAccount.iban_last4,
      },
    };
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
}

/** Turns one bank account's missing-statement reminder on or off (owner/member). */
export async function setBankAccountReminderAction(
  _previous: FinancesFormState,
  formData: FormData,
): Promise<FinancesFormState> {
  const user = await requireAppSession();
  const parsed = reminderSchema.safeParse({
    account: text(formData, "account"),
    bank: text(formData, "bank"),
    enabled: text(formData, "enabled"),
  });
  if (!parsed.success) return { status: "error", failure: "failed" };
  const blocked = await blockedOrOrphaned(user.id, parsed.data.account);
  if (blocked) return { status: "error", failure: blocked };
  try {
    await setFinancesBankAccountReminder(
      user.id,
      parsed.data.account,
      parsed.data.bank,
      parsed.data.enabled === "true",
    );
    refresh();
    return { status: "success" };
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
}

/** Invites a registered person by email; the answer is intentionally generic. */
export async function inviteMemberAction(
  _previous: FinancesFormState,
  formData: FormData,
): Promise<FinancesFormState> {
  const user = await requireAppSession();
  const parsed = inviteSchema.safeParse({
    account: text(formData, "account"),
    email: text(formData, "email"),
    role: text(formData, "role"),
  });
  if (!parsed.success) return { status: "error", failure: "failed" };
  const blocked = await blockedOrOrphaned(user.id, parsed.data.account);
  if (blocked) return { status: "error", failure: blocked };
  try {
    const result = await inviteFinancesMember(user.id, parsed.data.account, {
      email: parsed.data.email,
      ...(parsed.data.role ? { role: parsed.data.role } : {}),
    });
    refresh();
    return { status: "success", message: result.message };
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
}

/** Owner changes another member's role; the module refuses the last owner. */
export async function changeMemberRoleAction(
  _previous: FinancesFormState,
  formData: FormData,
): Promise<FinancesFormState> {
  const user = await requireAppSession();
  const parsed = roleChangeSchema.safeParse({
    account: text(formData, "account"),
    member: text(formData, "member"),
    role: text(formData, "role"),
  });
  if (!parsed.success) return { status: "error", failure: "failed" };
  const blocked = await blockedOrOrphaned(user.id, parsed.data.account);
  if (blocked) return { status: "error", failure: blocked };
  try {
    await changeFinancesMemberRole(
      user.id,
      parsed.data.account,
      parsed.data.member,
      parsed.data.role,
    );
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** Owner removes a member; removing yourself is refused (use leave). */
export async function removeMemberAction(
  _previous: FinancesFormState,
  formData: FormData,
): Promise<FinancesFormState> {
  const user = await requireAppSession();
  const parsed = memberIdSchema.safeParse({
    account: text(formData, "account"),
    member: text(formData, "member"),
  });
  if (!parsed.success || !parsed.data.member) return { status: "error", failure: "failed" };
  const blocked = await blockedOrOrphaned(user.id, parsed.data.account);
  if (blocked) return { status: "error", failure: blocked };
  try {
    await removeFinancesMember(user.id, parsed.data.account, parsed.data.member);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}

/** Owner clears every movement and import of a group after typing its exact name. */
export async function resetAccountDataAction(
  _previous: FinancesFormState,
  formData: FormData,
): Promise<FinancesFormState> {
  const user = await requireAppSession();
  const parsed = resetSchema.safeParse({
    account: text(formData, "account"),
    confirm: text(formData, "confirm"),
  });
  if (!parsed.success) return { status: "error", failure: "failed" };
  const blocked = await blockedOrOrphaned(user.id, parsed.data.account);
  if (blocked) return { status: "error", failure: blocked };
  try {
    const result = await resetFinancesAccountData(
      user.id,
      parsed.data.account,
      parsed.data.confirm,
    );
    refresh();
    return { status: "success", deleted: result.deleted };
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
}

/** The caller leaves a shared account; the last owner must transfer first. */
export async function leaveAccountAction(
  _previous: FinancesFormState,
  formData: FormData,
): Promise<FinancesFormState> {
  const user = await requireAppSession();
  const accountId = z.uuid().safeParse(text(formData, "account"));
  if (!accountId.success) return { status: "error", failure: "failed" };
  const blocked = await blockedOrOrphaned(user.id, accountId.data);
  if (blocked) return { status: "error", failure: blocked };
  try {
    await leaveFinancesAccount(user.id, accountId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}
