/**
 * Server-side loader for Settings → AI. It calls the Core service directly
 * (the page has already run `requirePanel("admin")`) and adds whether the
 * module setting currently references each connector, so archiving can warn
 * before it happens.
 */

import {
  listAiConnectors,
  type AiConnectorView,
} from "@027apps/core/ai/connectors.js";
import { aiConnectorRouteDeps } from "@/lib/ai-connector-route-deps";

export interface AiConnectorRow extends AiConnectorView {
  /** The module setting points at this connector as primary or fallback. */
  referenced: boolean;
  referencedAsPrimary: boolean;
}

export type AiConnectorsResult =
  | { ok: true; connectors: AiConnectorRow[] }
  | { ok: false; code?: string; requestId?: string };

export async function loadAiConnectors(): Promise<AiConnectorsResult> {
  try {
    const deps = await aiConnectorRouteDeps();
    const views = await listAiConnectors(deps.connectors);
    const connectors = await Promise.all(
      views.map(async (view) => {
        const references = deps.connectors.references
          ? await deps.connectors.references(view.id)
          : { primary: false, fallbacks: [] };
        return {
          ...view,
          referenced: references.primary || references.fallbacks.length > 0,
          referencedAsPrimary: references.primary,
        };
      }),
    );
    return { ok: true, connectors };
  } catch {
    return { ok: false, code: "internal" };
  }
}
