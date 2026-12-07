"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { closeTodoSeason } from "@/lib/app/todo";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";

/**
 * Closing a season is the owner's call and one write: the open ranking is
 * archived, the season number advances and the counter starts from zero. The
 * use case serialises two closes on the group row, so a second attempt is
 * refused with `season_closed` instead of archiving the same season twice.
 */

export type SeasonFailure =
  | "failed"
  | "closed"
  | "owner"
  | "no_power"
  | "maintenance"
  | "rate_limited";

export interface SeasonState {
  status: "idle" | "success" | "error";
  failure?: SeasonFailure;
}

function failureOf(error: unknown): SeasonFailure {
  if (error instanceof TodoDomainError) {
    if (error.code === "season_closed") return "closed";
    if (error.code === "forbidden" || error.code === "last_owner") return "owner";
    if (error.code === "power_disabled") return "no_power";
  }
  return "failed";
}

export async function closeSeasonAction(
  _previous: SeasonState,
  formData: FormData,
): Promise<SeasonState> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { status: "error", failure: blocked };
  const value = formData.get("group");
  const groupId = z.uuid().safeParse(typeof value === "string" ? value.trim() : null);
  if (!groupId.success) return { status: "error", failure: "failed" };
  try {
    await closeTodoSeason(user, groupId.data);
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  return { status: "success" };
}
