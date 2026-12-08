"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { OweDomainError } from "@027apps/owe-no/domain/errors.js";
import type { CategoryView } from "@027apps/owe-no/domain/service.js";
import {
  addMemberSchema,
  categoryNameSchema,
  createGroupSchema,
  renameGroupSchema,
  reorderGroupsSchema,
} from "@027apps/owe-no/domain/requests.js";
import { parseAmountToMinor, parseShareToMinor } from "@/lib/app/format";
import type { MovementRow } from "@/lib/app/owe-no-movements";
import {
  acceptOweInvitation,
  addOweMember,
  addOweMovement,
  addOweSettlement,
  blockOweMember,
  createOweCategory,
  createOweGroup,
  declineOweInvitation,
  deleteOweMovement,
  leaveOweGroup,
  linkOweMember,
  loadOweGroupDetail,
  renameOweGroup,
  reorderOweGroups,
  revokeOweMember,
  settleOweAll,
  unblockOweMember,
  updateOweMovement,
} from "@/lib/app/owe-no";
import { movementRows } from "@/lib/app/owe-no-movements";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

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
  /** Why it failed, when a plain "save failed" would hide the cause. */
  failure?: "failed" | "idempotency";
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
  /** A create is retryable: the same key and body return the original row. */
  idempotency: z.string().trim().min(1).max(200).optional(),
});

/** A reused key with another body is a client bug, not a plain save failure. */
function idempotencyFailure(error: unknown): "idempotency" | null {
  return error instanceof OweDomainError && error.details?.code === "idempotency_key_reused"
    ? "idempotency"
    : null;
}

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
    idempotency: text(formData, "idempotency") ?? undefined,
  });
  if (!parsed.success) return null;
  // An edit is idempotent by nature; a create without a key is not retryable.
  if (!parsed.data.movement && !parsed.data.idempotency) return null;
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
  // The same maintenance and write budget the API door applies: a PWA tab
  // never writes while the instance is read-only or over its minute.
  if (await appWriteBlock(user.id)) return { status: "error", key: formKey(formData) };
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
      await addOweMovement(user.id, parsed.data.group, input, parsed.data.idempotency);
    }
  } catch (error) {
    return {
      status: "error",
      key: parsed.key,
      failure: idempotencyFailure(error) ?? "failed",
    };
  }

  refresh();
  return { status: "success", key: parsed.key };
}

/* ===== Members, title and order ===== */

export type MemberFailure =
  | "failed"
  | "balance"
  | "blocked"
  | "last"
  | "no_other_account"
  | "already"
  | "maintenance"
  | "rate_limited";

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
    if (code === "no_other_account") return "no_other_account";
  }
  return "failed";
}

/** Linking fails as "already" when that account is a member, or when it is blocked. */
function linkFailure(error: unknown): MemberFailure {
  const failure = memberFailure(error);
  if (failure !== "failed") return failure;
  // The domain answers `conflict` with a readable message for both cases: the
  // name already has an owner and the account is already a member. Neither is
  // retryable, so the sheet says so instead of a plain "try again".
  return error instanceof OweDomainError && error.code === "conflict" ? "already" : "failed";
}

/**
 * Blocks an account. It leaves the group and every split, keeps its expenses in
 * the history and stays in the list marked as blocked so the creator can lift
 * the block. The domain refuses a pending balance.
 */
export async function blockMemberAction(
  _previous: MemberState,
  formData: FormData,
): Promise<MemberState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const group = z.uuid().safeParse(formData.get("group"));
  const member = z.uuid().safeParse(formData.get("member"));
  if (!group.success || !member.success) return { status: "error", failure: "failed" };
  try {
    await blockOweMember(user.id, group.data, member.data);
  } catch (error) {
    return { status: "error", failure: memberFailure(error) };
  }
  refresh();
  return { status: "success" };
}

/** Lifts a block; the account can be invited again, but is not a member yet. */
export async function unblockMemberAction(
  _previous: MemberState,
  formData: FormData,
): Promise<MemberState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const group = z.uuid().safeParse(formData.get("group"));
  const member = z.uuid().safeParse(formData.get("member"));
  if (!group.success || !member.success) return { status: "error", failure: "failed" };
  try {
    await unblockOweMember(user.id, group.data, member.data);
  } catch (error) {
    return { status: "error", failure: memberFailure(error) };
  }
  refresh();
  return { status: "success" };
}

/** The creator links a name without an account to a real one; history stays. */
export async function linkMemberAction(
  _previous: MemberState,
  formData: FormData,
): Promise<MemberState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const group = z.uuid().safeParse(formData.get("group"));
  const member = z.uuid().safeParse(formData.get("member"));
  const account = z.uuid().safeParse(formData.get("account"));
  if (!group.success || !member.success || !account.success) {
    return { status: "error", failure: "failed" };
  }
  try {
    await linkOweMember(user.id, group.data, member.data, account.data);
  } catch (error) {
    return { status: "error", failure: linkFailure(error) };
  }
  refresh();
  return { status: "success" };
}

/**
 * The caller leaves the group. The domain keeps their expenses in the history,
 * requires a zero balance and refuses to leave the group without another
 * active member.
 */
export async function leaveGroupAction(
  _previous: MemberState,
  formData: FormData,
): Promise<MemberState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const group = z.uuid().safeParse(formData.get("group"));
  if (!group.success) return { status: "error", failure: "failed" };
  try {
    await leaveOweGroup(user.id, group.data);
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
  if (await appWriteBlock(user.id)) return { status: "error" };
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
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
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
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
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

/**
 * Saves the caller's own order. The domain refuses a list that omits a group
 * the caller still sees, so a stale screen cannot silently drop one.
 */
export async function reorderGroupsAction(groupIds: string[]): Promise<GroupState> {
  const user = await requireAppSession();
  if (await appWriteBlock(user.id)) return { status: "error" };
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
  if (await appWriteBlock(user.id)) return { status: "error", failure: "failed" };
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
  if (await appWriteBlock(user.id)) return { status: "error", failure: "failed" };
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

/* ===== Groups and invitations ===== */

export type AppFailure = "failed" | "maintenance" | "rate_limited" | "idempotency";

export interface CreateGroupState {
  status: "idle" | "success" | "error";
  failure?: AppFailure;
}

/**
 * Creates a group from `/app`, with the same fields and defaults as the app's
 * dialog: a name (the emoji is part of it) and an ISO 4217 currency that starts
 * at EUR. The request language seeds the default categories, like the app.
 */
export async function createGroupAction(
  _previous: CreateGroupState,
  formData: FormData,
): Promise<CreateGroupState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const parsed = createGroupSchema.safeParse({
    name: text(formData, "name") ?? "",
    currency: String(formData.get("currency") ?? "").trim().toUpperCase(),
    locale: await requestLocale(),
  });
  if (!parsed.success) return { status: "error", failure: "failed" };
  try {
    await createOweGroup(user.id, parsed.data);
  } catch {
    return { status: "error", failure: "failed" };
  }
  refresh();
  return { status: "success" };
}

export interface InvitationState {
  status: "idle" | "success" | "error";
  failure?: AppFailure;
}

/** The invited account joins; the list re-renders with the group now active. */
export async function acceptInvitationAction(
  _previous: InvitationState,
  formData: FormData,
): Promise<InvitationState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const group = z.uuid().safeParse(formData.get("group"));
  if (!group.success) return { status: "error", failure: "failed" };
  try {
    await acceptOweInvitation(user.id, group.data);
  } catch {
    return { status: "error", failure: "failed" };
  }
  refresh();
  return { status: "success" };
}

/** The invited account declines; the invitation leaves the list. */
export async function declineInvitationAction(
  _previous: InvitationState,
  formData: FormData,
): Promise<InvitationState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const group = z.uuid().safeParse(formData.get("group"));
  if (!group.success) return { status: "error", failure: "failed" };
  try {
    await declineOweInvitation(user.id, group.data);
  } catch {
    return { status: "error", failure: "failed" };
  }
  refresh();
  return { status: "success" };
}

/* ===== Payments, settlement and movement history ===== */

export interface PaymentState {
  status: "idle" | "success" | "error";
  failure?: AppFailure;
}

const paymentSchema = z
  .object({
    group: z.uuid(),
    movement: z.uuid().optional(),
    from: z.uuid(),
    to: z.uuid(),
    amount: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    description: z.string().trim().min(1).max(200),
    /** The same key and body on a retry return the original payment. */
    idempotency: z.string().trim().min(1).max(200).optional(),
  })
  .refine((value) => value.from !== value.to, { message: "the payer and receiver differ" });

function settlementInput(parsed: {
  from: string;
  to: string;
  description: string;
  date: string;
  amountMinor: number;
}) {
  return {
    kind: "settlement" as const,
    description: parsed.description,
    amount_minor: parsed.amountMinor,
    occurred_on: parsed.date,
    paid_by: parsed.from,
    category_id: null,
    participants: [{ memberId: parsed.to, amount_minor: parsed.amountMinor }],
  };
}

type ParsedPayment = {
  movement?: string;
  data: z.infer<typeof paymentSchema>;
  amountMinor: number;
};

/**
 * The payment sheet's fields, or `null` when any is invalid. A create needs an
 * idempotency key: without it a lost reply would record the payment twice.
 */
function parsePayment(formData: FormData): ParsedPayment | null {
  const rawMovement = String(formData.get("movement") ?? "");
  const parsed = paymentSchema.safeParse({
    group: formData.get("group"),
    movement: rawMovement === "" ? undefined : rawMovement,
    from: formData.get("from"),
    to: formData.get("to"),
    amount: formData.get("amount"),
    date: formData.get("date"),
    description: text(formData, "description") ?? "",
    idempotency: text(formData, "idempotency") ?? undefined,
  });
  if (!parsed.success) return null;
  const amountMinor = parseAmountToMinor(parsed.data.amount);
  if (amountMinor === null) return null;
  if (!parsed.data.movement && !parsed.data.idempotency) return null;
  return { movement: parsed.data.movement, data: parsed.data, amountMinor };
}

/**
 * Records or edits a manual payment: one payer, one receiver, one amount, never
 * split across people. The app's sheet has the same fields and the same rule
 * that the two people differ; the domain re-checks both.
 */
export async function savePaymentAction(
  _previous: PaymentState,
  formData: FormData,
): Promise<PaymentState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const parsed = parsePayment(formData);
  if (!parsed) return { status: "error", failure: "failed" };
  try {
    if (parsed.movement) {
      await updateOweMovement(
        user.id,
        parsed.data.group,
        parsed.movement,
        settlementInput({
          from: parsed.data.from,
          to: parsed.data.to,
          description: parsed.data.description,
          date: parsed.data.date,
          amountMinor: parsed.amountMinor,
        }),
      );
    } else {
      await addOweSettlement(
        user.id,
        parsed.data.group,
        {
          from: parsed.data.from,
          to: parsed.data.to,
          amountMinor: parsed.amountMinor,
          description: parsed.data.description,
          occurredOn: parsed.data.date,
        },
        parsed.data.idempotency,
      );
    }
  } catch (error) {
    return { status: "error", failure: idempotencyFailure(error) ?? "failed" };
  }
  refresh();
  return { status: "success" };
}

export type SettleFailure = AppFailure | "plan_changed";

export interface SettleState {
  status: "idle" | "success" | "error";
  failure?: SettleFailure;
}

const settleSchema = z
  .object({
    group: z.uuid(),
    from: z.uuid(),
    to: z.uuid(),
    amountMinor: z.number().int().positive(),
    description: z.string().trim().min(1).max(200),
    occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    idempotencyKey: z.string().trim().min(1).max(200),
  })
  .refine((value) => value.from !== value.to, { message: "the payer and receiver differ" });

/** One transfer of the plan: the viewer pays their share of it. */
export async function settleTransferAction(input: {
  group: string;
  from: string;
  to: string;
  amountMinor: number;
  description: string;
  occurredOn: string;
  idempotencyKey: string;
}): Promise<SettleState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const parsed = settleSchema.safeParse(input);
  if (!parsed.success) return { status: "error", failure: "failed" };
  try {
    await addOweSettlement(
      user.id,
      parsed.data.group,
      {
        from: parsed.data.from,
        to: parsed.data.to,
        amountMinor: parsed.data.amountMinor,
        description: parsed.data.description,
        occurredOn: parsed.data.occurredOn,
      },
      parsed.data.idempotencyKey,
    );
  } catch (error) {
    return { status: "error", failure: idempotencyFailure(error) ?? "failed" };
  }
  refresh();
  return { status: "success" };
}

const settleAllSchema = z.object({
  group: z.uuid(),
  // The exact plan the user saw and confirmed; the server compares it with the
  // one it recomputes and refuses to write a different one.
  transfers: z
    .array(
      z.object({
        from: z.uuid(),
        to: z.uuid(),
        amount_minor: z.number().int().positive(),
      }),
    )
    .max(200),
  description: z.string().trim().min(1).max(200),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  idempotencyKey: z.string().trim().min(1).max(200),
});

/**
 * "Settle every balance". The action carries the plan the user confirmed; the
 * server recomputes it from the balances inside one transaction and refuses to
 * write if they differ. Only the creator may ask for it, and the idempotency
 * key makes a retry safe.
 */
export async function settleAllAction(input: {
  group: string;
  transfers: Array<{ from: string; to: string; amount_minor: number }>;
  description: string;
  occurredOn: string;
  idempotencyKey: string;
}): Promise<SettleState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const parsed = settleAllSchema.safeParse(input);
  if (!parsed.success) return { status: "error", failure: "failed" };
  try {
    await settleOweAll(
      user.id,
      parsed.data.group,
      {
        description: parsed.data.description,
        occurredOn: parsed.data.occurredOn,
        expected: parsed.data.transfers,
      },
      parsed.data.idempotencyKey,
    );
  } catch (error) {
    const failure: SettleFailure =
      error instanceof OweDomainError && error.details?.code === "plan_changed"
        ? "plan_changed"
        : (idempotencyFailure(error) ?? "failed");
    // The plan moved under the user: re-render it so the next confirmation
    // shows the real one instead of the stale text.
    if (failure === "plan_changed") refresh();
    return { status: "error", failure };
  }
  refresh();
  return { status: "success" };
}

export interface DeleteMovementState {
  status: "idle" | "success" | "error";
  failure?: AppFailure;
}

/** Soft-deletes a movement: it leaves the history and its shares leave the balances. */
export async function deleteMovementAction(
  _previous: DeleteMovementState,
  formData: FormData,
): Promise<DeleteMovementState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const group = z.uuid().safeParse(formData.get("group"));
  const movement = z.uuid().safeParse(formData.get("movement"));
  if (!group.success || !movement.success) return { status: "error", failure: "failed" };
  try {
    await deleteOweMovement(user.id, group.data, movement.data);
  } catch {
    return { status: "error", failure: "failed" };
  }
  refresh();
  return { status: "success" };
}

export interface MovementPage {
  rows: MovementRow[];
  hasMore: boolean;
}

/**
 * The next slice of the activity history. It answers already-formatted rows, so
 * the client appends them without re-implementing money, dates or names; the
 * caller drops any id it already shows, like the app's `loadMoreMovements`.
 */
export async function loadMoreMovementsAction(
  groupId: string,
  offset: number,
): Promise<MovementPage> {
  const user = await requireAppSession();
  const group = z.uuid().safeParse(groupId);
  const start = z.number().int().min(0).max(100_000).safeParse(offset);
  if (!group.success || !start.success) return { rows: [], hasMore: false };
  const detail = await loadOweGroupDetail(user.id, group.data, { offset: start.data });
  if (!detail) return { rows: [], hasMore: false };
  const locale = await requestLocale();
  return {
    rows: movementRows(detail, user.id, locale, pwaTranslator(locale)),
    hasMore: detail.movementsHasMore,
  };
}

