import { z } from "zod";
import type { OpenApiOperation } from "./registry";
import { component } from "./schemas";

/**
 * Finances' published contract for the member endpoints (task 03). Later sprint
 * tasks append accounts, bank accounts, extraction, imports, rules and report.
 */

const isoStamp = z.iso.datetime();

export const financeMemberSchema = component(
  "FinanceMember",
  z
    .object({
      id: z.uuid(),
      account_id: z.uuid(),
      user_id: z.uuid().nullable(),
      role: z.enum(["owner", "member", "viewer"]),
      state: z.enum(["active", "left", "removed"]),
      display_name: z.string(),
      email: z.string().nullable(),
      joined_at: isoStamp.nullable(),
      left_at: isoStamp.nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const financeMemberListSchema = component(
  "FinanceMemberList",
  z.object({ members: z.array(financeMemberSchema) }).strict(),
);

export const financeMemberResponseSchema = component(
  "FinanceMemberResponse",
  z.object({ member: financeMemberSchema }).strict(),
);

export const financeInviteMemberSchema = component(
  "FinanceInviteMember",
  z
    .object({
      email: z.string().trim().email().max(320),
      role: z.enum(["owner", "member", "viewer"]).optional(),
    })
    .strict(),
);

export const financeInviteResponseSchema = component(
  "FinanceInviteResponse",
  z.object({ message: z.string() }).strict(),
);

export const financeMemberRoleSchema = component(
  "FinanceMemberRole",
  z.object({ role: z.enum(["owner", "member", "viewer"]) }).strict(),
);

export const FINANZAS_OPERATIONS: readonly OpenApiOperation[] = [
  {
    method: "get",
    path: "/finances/accounts/{id}/members",
    summary: "Members and roles of a shared account.",
    scopes: ["finanzas:read"],
    response: financeMemberListSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/members",
    summary: "Add a registered person by email (owner); the response is generic.",
    scopes: ["finanzas:read_write"],
    request: financeInviteMemberSchema,
    response: financeInviteResponseSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/finances/accounts/{id}/members/{memberId}",
    summary: "Change a member's role (owner; never demote the last owner).",
    scopes: ["finanzas:read_write"],
    request: financeMemberRoleSchema,
    response: financeMemberResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/finances/accounts/{id}/members/{memberId}",
    summary: "Remove a member (owner; never the last owner).",
    scopes: ["finanzas:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/leave",
    summary: "Leave an account (owner/member; the last owner must transfer first).",
    scopes: ["finanzas:read_write"],
    auth: "session",
    status: 204,
  },
];
