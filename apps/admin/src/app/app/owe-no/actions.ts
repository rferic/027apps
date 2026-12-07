"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { OweDomainError } from "@027apps/owe-no/domain/errors.js";
import { commitImport, previewImport } from "@027apps/owe-no/domain/importer.js";
import type { CategoryView } from "@027apps/owe-no/domain/service.js";
import {
  addMemberSchema,
  categoryNameSchema,
  renameGroupSchema,
  reorderGroupsSchema,
} from "@027apps/owe-no/domain/requests.js";
import { parseAmountToMinor, parseShareToMinor } from "@/lib/app/format";
import {
  importChoicesToPayload,
  isBlankImportFile,
  type ImportChoice,
  type ImportPreview,
} from "@/lib/app/owe-no-import";
import {
  addOweMember,
  addOweMovement,
  createOweCategory,
  renameOweGroup,
  reorderOweGroups,
  revokeOweMember,
  updateOweMovement,
} from "@/lib/app/owe-no";
import { oweDeps } from "@/lib/owe-no";
import { requireAppSession } from "@/lib/app/session";

/**
 * Server actions for the app's OweNo screens. They are public POST endpoints,
 * so each one resolves the cookie session again and validates its fields; the
 * domain re-checks who may write to the group. The browser never calls
 * `/api/v1`: this is the same use-case layer the endpoint uses.
 */

export interface ExpenseFormState {
  status: "idle" | "success" | "error";
  /** Which sheet produced the result: "new" or the edited movement id. */
  key?: string;
}

const expenseSchema = z.object({
  group: z.uuid(),
  movement: z.uuid().optional(),
  description: z.string().trim().min(1).max(200),
  amount: z.string().min(1),
  occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paid_by: z.uuid(),
  split: z.enum(["equal", "exact"]),
  category: z.union([z.uuid(), z.literal("")]).optional(),
  participants: z.array(z.uuid()).min(1).max(200),
});

/** An empty exact field means this participant takes no part of the amount. */
function exactShare(raw: FormDataEntryValue | null): number | null {
  if (typeof raw === "string" && raw.trim() === "") return 0;
  return parseShareToMinor(raw);
}

/**
 * Every selected participant with its exact amount, or `null` when one does
 * not parse or the shares do not add up to the total. The caller refuses the
 * save before the domain sees it.
 */
function exactSharesFor(
  participants: readonly string[],
  formData: FormData,
  totalMinor: number,
): Array<{ memberId: string; amount_minor: number }> | null {
  const exact = participants.map((memberId) => {
    const amount = exactShare(formData.get(`exact_${memberId}`));
    return amount === null ? null : { memberId, amount_minor: amount };
  });
  if (exact.some((share) => share === null)) return null;
  const shares = exact as Array<{ memberId: string; amount_minor: number }>;
  const sum = shares.reduce((total, share) => total + share.amount_minor, 0);
  return sum === totalMinor ? shares : null;
}

/** Equal mode sends participants only; the service splits deterministically. */
function sharesFor(
  split: "equal" | "exact",
  participants: readonly string[],
  formData: FormData,
  totalMinor: number,
): Array<{ memberId: string; amount_minor?: number }> | null {
  if (split === "exact") return exactSharesFor(participants, formData, totalMinor);
  return participants.map((memberId) => ({ memberId }));
}

/** The sheet's own key, so an error lands in the form that produced it. */
function formKey(formData: FormData): string {
  const movement = String(formData.get("movement") ?? "");
  return movement === "" ? "new" : movement;
}

type ParsedExpense = {
  key: string;
  data: z.infer<typeof expenseSchema>;
};

function parseExpense(formData: FormData): ParsedExpense | null {
  const key = formKey(formData);
  const movement = key === "new" ? "" : key;
  const parsed = expenseSchema.safeParse({
    group: formData.get("group"),
    movement: movement === "" ? undefined : movement,
    description: formData.get("description"),
    amount: formData.get("amount"),
    occurred_on: formData.get("occurred_on"),
    paid_by: formData.get("paid_by"),
    split: formData.get("split") ?? "equal",
    category: String(formData.get("category") ?? ""),
    participants: formData.getAll("participants").map(String),
  });
  if (!parsed.success) return null;
  return { key, data: parsed.data };
}

/**
 * Creates or edits an expense. Equal mode sends the participants only and lets
 * the service split deterministically; exact mode sends every share and keeps
 * an imported distribution intact. `refresh()` re-renders the current route
 * inside the action's own response, so the new row appears without a full page
 * load.
 */
export async function saveExpenseAction(
  _previous: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const user = await requireAppSession();
  const parsed = parseExpense(formData);
  if (!parsed) return { status: "error", key: formKey(formData) };

  const amountMinor = parseAmountToMinor(parsed.data.amount);
  if (amountMinor === null) return { status: "error", key: parsed.key };

  const participants = [...new Set(parsed.data.participants)];
  const shares = sharesFor(parsed.data.split, participants, formData, amountMinor);
  if (!shares) return { status: "error", key: parsed.key };

  const input = {
    // The sheet only creates or edits expenses; a settlement is never split here.
    kind: "expense" as const,
    description: parsed.data.description,
    amount_minor: amountMinor,
    occurred_on: parsed.data.occurred_on,
    paid_by: parsed.data.paid_by,
    category_id: parsed.data.category ? parsed.data.category : null,
    participants: shares,
  };

  try {
    if (parsed.data.movement) {
      await updateOweMovement(user.id, parsed.data.group, parsed.data.movement, input);
    } else {
      await addOweMovement(user.id, parsed.data.group, input);
    }
  } catch {
    return { status: "error", key: parsed.key };
  }

  refresh();
  return { status: "success", key: parsed.key };
}

/* ===== Members, title and order ===== */

export type MemberFailure = "failed" | "balance" | "blocked" | "last";

export interface MemberState {
  status: "idle" | "success" | "error";
  failure?: MemberFailure;
}

export interface GroupState {
  status: "idle" | "success" | "error";
}

export type CategoryFailure = "failed" | "exists";

export interface CategoryFormState {
  status: "idle" | "success" | "error";
  failure?: CategoryFailure;
}

export type CreatedCategory =
  | { status: "success"; category: CategoryView }
  | { status: "error"; failure: CategoryFailure };

function text(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/** The domain's membership failure as the copy the sheets know how to show. */
function memberFailure(error: unknown): MemberFailure {
  if (error instanceof OweDomainError) {
    const code = error.details?.code;
    if (code === "member_has_balance") return "balance";
    if (code === "member_blocked") return "blocked";
    if (code === "last_member") return "last";
  }
  return "failed";
}

/** Fields of the invite/add sheet, or `null` when any of them is invalid. */
function parseNewMember(
  formData: FormData,
): { group: string; name: string; inviteeId?: string } | null {
  const group = z.uuid().safeParse(formData.get("group"));
  const name = addMemberSchema.shape.display_name.safeParse(text(formData, "name") ?? "");
  if (!group.success || !name.success) return null;
  const raw = text(formData, "invitee");
  if (raw === null) return { group: group.data, name: name.data };
  const invitee = z.uuid().safeParse(raw);
  if (!invitee.success) return null;
  return { group: group.data, name: name.data, inviteeId: invitee.data };
}

/** The creator invites an account or adds a name without one. */
export async function addMemberAction(
  _previous: MemberState,
  formData: FormData,
): Promise<MemberState> {
  const user = await requireAppSession();
  const parsed = parseNewMember(formData);
  if (!parsed) return { status: "error", failure: "failed" };
  try {
    await addOweMember(user.id, parsed.group, {
      displayName: parsed.name,
      ...(parsed.inviteeId === undefined ? {} : { inviteeId: parsed.inviteeId }),
    });
  } catch (error) {
    return { status: "error", failure: memberFailure(error) };
  }
  refresh();
  return { status: "success" };
}

/**
 * Revokes a member's access. It never deletes their expenses: with a pending
 * balance the account becomes a fictitious row (D29), and the domain refuses
 * the `ghost` mode when there is no account to detach.
 */
export async function revokeMemberAction(
  _previous: MemberState,
  formData: FormData,
): Promise<MemberState> {
  const user = await requireAppSession();
  const group = z.uuid().safeParse(formData.get("group"));
  const member = z.uuid().safeParse(formData.get("member"));
  if (!group.success || !member.success) return { status: "error", failure: "failed" };
  try {
    await revokeOweMember(user.id, group.data, member.data);
  } catch (error) {
    return { status: "error", failure: memberFailure(error) };
  }
  refresh();
  return { status: "success" };
}

/** The creator renames the group; the emoji is part of the name, as in the app. */
export async function renameGroupAction(
  _previous: GroupState,
  formData: FormData,
): Promise<GroupState> {
  const user = await requireAppSession();
  const group = z.uuid().safeParse(formData.get("group"));
  const name = renameGroupSchema.safeParse({ name: text(formData, "name") ?? "" });
  if (!group.success || !name.success) return { status: "error" };
  try {
    await renameOweGroup(user.id, group.data, name.data.name);
  } catch {
    return { status: "error" };
  }
  refresh();
  return { status: "success" };
}

/**
 * Saves the caller's own order. The domain refuses a list that omits a group
 * the caller still sees, so a stale screen cannot silently drop one.
 */
export async function reorderGroupsAction(groupIds: string[]): Promise<GroupState> {
  const user = await requireAppSession();
  const parsed = reorderGroupsSchema.safeParse({ group_ids: groupIds });
  if (!parsed.success) return { status: "error" };
  try {
    await reorderOweGroups(user.id, parsed.data.group_ids);
  } catch {
    return { status: "error" };
  }
  refresh();
  return { status: "success" };
}

function categoryFailure(error: unknown): CategoryFailure {
  if (error instanceof OweDomainError && error.details?.code === "category_exists") {
    return "exists";
  }
  return "failed";
}

/**
 * Creates a category from the expense sheet and returns it, so the client can
 * select it without a second request. The settings form uses the same use case.
 */
export async function createCategoryForExpenseAction(
  groupId: string,
  name: string,
): Promise<CreatedCategory> {
  const user = await requireAppSession();
  const group = z.uuid().safeParse(groupId);
  const parsed = categoryNameSchema.safeParse({ name });
  if (!group.success || !parsed.success) return { status: "error", failure: "failed" };
  try {
    const category = await createOweCategory(user.id, group.data, parsed.data.name);
    return { status: "success", category };
  } catch (error) {
    return { status: "error", failure: categoryFailure(error) };
  }
}

/** The settings form creates a category and re-renders the list in place. */
export async function createCategoryAction(
  _previous: CategoryFormState,
  formData: FormData,
): Promise<CategoryFormState> {
  const user = await requireAppSession();
  const group = z.uuid().safeParse(formData.get("group"));
  const parsed = categoryNameSchema.safeParse({ name: text(formData, "name") ?? "" });
  if (!group.success || !parsed.success) return { status: "error", failure: "failed" };
  try {
    await createOweCategory(user.id, group.data, parsed.data.name);
  } catch (error) {
    return { status: "error", failure: categoryFailure(error) };
  }
  refresh();
  return { status: "success" };
}

/* ===== Splitwise CSV import ===== */

/**
 * Why the preview or the commit failed, as the screen knows how to explain it.
 * The domain's own codes collapse into the few sentences the client shows.
 */
export type ImportFailure =
  | "failed"
  | "forbidden"
  | "conflict"
  | "validation_failed"
  | "file_too_large"
  | "too_many_rows"
  | "empty_file";

export type ImportPreviewResult =
  | { ok: true; preview: ImportPreview }
  | { ok: false; code: ImportFailure };

export interface ImportCounters {
  created: number;
  skipped_duplicates: number;
  errors: number;
  categories: number;
}

export type ImportCommitResponse =
  | { ok: true; result: ImportCounters }
  | { ok: false; code: ImportFailure };

function importFailure(error: unknown): ImportFailure {
  if (error instanceof OweDomainError) {
    if (error.code === "not_found" || error.code === "forbidden") return "forbidden";
    if (error.code === "conflict") return "conflict";
    const code = error.details?.code;
    if (code === "file_too_large") return "file_too_large";
    if (code === "too_many_rows") return "too_many_rows";
    if (code === "invalid_rows") return "validation_failed";
    return "validation_failed";
  }
  return "failed";
}

/**
 * Dry run of the Splitwise file: counts, warnings and the names the group does
 * not know. It calls the same use case as the API and the panel, so a file
 * previews identically everywhere, and it writes nothing.
 */
export async function previewOweImportAction(
  groupId: string,
  csv: string,
): Promise<ImportPreviewResult> {
  const user = await requireAppSession();
  const group = z.uuid().safeParse(groupId);
  if (!group.success) return { ok: false, code: "failed" };
  if (isBlankImportFile(csv)) return { ok: false, code: "empty_file" };
  try {
    const { owe } = await oweDeps();
    return { ok: true, preview: await previewImport(owe, user.id, group.data, csv) };
  } catch (error) {
    return { ok: false, code: importFailure(error) };
  }
}

/**
 * Commits the file in one transaction. The mapping travels as choices: an
 * existing member is reused, and every other name — a fictitious person or a
 * real account — is created by the domain inside the same transaction, so
 * cancelling or failing never leaves a member behind. The idempotency key is
 * generated once per body by the client: a retry with the same key returns the
 * stored result, so confirming twice does not duplicate anything.
 */
export async function commitOweImportAction(
  groupId: string,
  csv: string,
  choices: Record<string, ImportChoice>,
  idempotencyKey: string,
): Promise<ImportCommitResponse> {
  const user = await requireAppSession();
  const group = z.uuid().safeParse(groupId);
  const key = z.string().trim().min(1).max(200).safeParse(idempotencyKey);
  if (!group.success || !key.success) return { ok: false, code: "failed" };
  if (isBlankImportFile(csv)) return { ok: false, code: "empty_file" };
  try {
    const { owe } = await oweDeps();
    const result = await commitImport(owe, user.id, group.data, csv, {
      ...importChoicesToPayload(choices),
      idempotencyKey: key.data,
    });
    refresh();
    return { ok: true, result };
  } catch (error) {
    return { ok: false, code: importFailure(error) };
  }
}
