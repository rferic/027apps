"use server";

import { requirePanel } from "@/lib/panel-guard";
import { oweDeps } from "@/lib/owe-no";
import { OweDomainError } from "@027apps/owe-no/domain/service.js";
import { importMappingOptions } from "@027apps/owe-no/domain/importer.js";

/**
 * The panel's Splitwise wizard reads the directory of members and accounts it
 * can map a CSV name to. The uploads themselves are a route handler
 * (`/api/panel/owe-no/{id}/import`): a server action caps the body at 1 MB and
 * the screen promises 2 MB. Only the group's creator may import (the domain
 * enforces it); an admin who is not the creator gets a stable code the wizard
 * can explain.
 */
function codeOf(error: unknown): string {
  if (error instanceof OweDomainError) {
    const details = error.details as { code?: string } | undefined;
    return details?.code ?? error.code;
  }
  return "failed";
}

async function callerId(): Promise<string> {
  const panel = await requirePanel("admin");
  if ("denied" in panel) throw new Error("forbidden");
  return panel.user.id;
}

export async function importIdentitiesAction(groupId: string) {
  try {
    const userId = await callerId();
    const { owe } = await oweDeps();
    return { ok: true as const, identities: await importMappingOptions(owe, userId, groupId) };
  } catch (error) {
    return { ok: false as const, code: codeOf(error) };
  }
}
