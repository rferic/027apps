/**
 * Host registration of module-provided Core ports (spec §8.3).
 *
 * Core defines `EventLinkPort` and its resolution; the dates package supplies
 * the adapter. The host maps `moduleKey → factory` once at startup so
 * `resolveEventLinkPort` can resolve the real implementation without Core
 * importing any module package.
 */

import {
  registerEventLinkFactory,
  resolveEventLinkPort,
  type EventLinkAdapterFactory,
  type EventLinkPort,
} from "@027apps/core/api/event-links.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { Caller } from "@027apps/core/api/types.js";
import { createEventLinkAdapter } from "@027apps/dates/port.js";

export const MODULE_PORTS: Readonly<Record<string, EventLinkAdapterFactory>> = {
  dates: createEventLinkAdapter,
};

/** Registers every module port factory. Idempotent; safe to call twice. */
export function registerModulePorts(): void {
  for (const [moduleKey, factory] of Object.entries(MODULE_PORTS)) {
    registerEventLinkFactory(moduleKey, factory);
  }
}

/**
 * Resolves a module EventLinkPort in the same module instance that owns the
 * registration. Serverless route bundles do not share the `factories` Map
 * with the instrumentation hook, so every host entry that resolves a port
 * calls this wrapper (which re-registers idempotently) instead of relying on
 * `register()` having run in this runtime.
 */
export async function resolveHostEventLinkPort(options: {
  caller: Caller;
  db: QueryClient;
}): Promise<EventLinkPort> {
  registerModulePorts();
  return resolveEventLinkPort(options);
}

registerModulePorts();
