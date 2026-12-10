import { z } from "zod";

/** Edge validation for the OweNo endpoints; the service re-checks invariants. */
export const createGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** Seeds the default categories in this language. */
    locale: z.string().regex(/^[a-z]{2}$/).optional(),
  })
  .strict();

/** The caller's own group list, in order (1.9.0). */
/** The group's own name: 1..80 characters, trimmed by the service. */
export const renameGroupSchema = z.object({ name: z.string().trim().min(1).max(80) }).strict();

export const reorderGroupsSchema = z
  .object({
    group_ids: z.array(z.uuid()).min(1).max(100),
  })
  .strict()
  .refine((value) => new Set(value.group_ids).size === value.group_ids.length, {
    message: "group_ids must not repeat",
  });

export const categoryNameSchema = z
  .object({ name: z.string().trim().min(1).max(40) })
  .strict();

export const categoryUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine((value) => value.name !== undefined || value.archived !== undefined, {
    message: "nothing to update",
  });

export const addMemberSchema = z
  .object({
    display_name: z.string().trim().min(1).max(80),
    invitee_id: z.uuid().optional(),
  })
  .strict();

/** The creator links a fictitious member to a real account (D31). */
export const linkMemberSchema = z.object({ user_id: z.uuid() }).strict();

const shareSchema = z
  .object({ member_id: z.uuid(), amount_minor: z.number().int().min(0).optional() })
  .strict();

export const createMovementSchema = z
  .object({
    kind: z.enum(["expense", "settlement"]),
    description: z.string().trim().min(1).max(200),
    amount_minor: z.number().int().positive(),
    occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    paid_by: z.uuid(),
    category_id: z.uuid().nullable().optional(),
    participants: z.array(shareSchema).min(1).max(200),
  })
  .strict();

export type CreateMovementBody = z.infer<typeof createMovementSchema>;

export const importPreviewSchema = z.object({ csv: z.string().min(1).max(2 * 1024 * 1024) }).strict();

/** A CSV name with no member yet: the commit creates it in the same transaction. */
const importNewMemberSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    display_name: z.string().trim().min(1).max(80).optional(),
    user_id: z.uuid().optional(),
  })
  .strict();

export const importCommitSchema = z
  .object({
    csv: z.string().min(1).max(2 * 1024 * 1024),
    mapping: z.record(z.string(), z.uuid()).optional(),
    new_members: z.array(importNewMemberSchema).max(200).optional(),
    confirm_duplicates: z.boolean().optional(),
    reset: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      new Set((value.new_members ?? []).map((member) => member.name)).size ===
      (value.new_members ?? []).length,
    { message: "new members must have distinct names", path: ["new_members"] },
  );

/** The commit body, as the importer options builder reads it. */
export type ImportCommitBody = z.infer<typeof importCommitSchema>;
