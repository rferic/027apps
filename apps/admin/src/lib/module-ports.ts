/**
 * Host registration of module-provided Core ports (spec §8.3).
 *
 * Core defines `EventLinkPort` and its resolution; the events package supplies
 * the adapter. The host maps `moduleKey → factory` once at startup so
 * `resolveEventLinkPort` can resolve the real implementation without Core
 * importing any module package.
 */

import {
  registerEventLinkFactory,
  type EventLinkAdapterFactory,
} from "@027apps/core/api/event-links.js";
import { createEventLinkAdapter } from "@027apps/events/port.js";

export const MODULE_PORTS: Readonly<Record<string, EventLinkAdapterFactory>> = {
  events: createEventLinkAdapter,
};

/** Registers every module port factory. Idempotent; safe to call twice. */
export function registerModulePorts(): void {
  for (const [moduleKey, factory] of Object.entries(MODULE_PORTS)) {
    registerEventLinkFactory(moduleKey, factory);
  }
}

registerModulePorts();
