import { z } from "zod";
import type { OpenApiOperation } from "./registry";
import { component } from "./schemas";

/**
 * Documents' published contract for the explicit number reveal (spec
 * 2026-12-14 §10.1). The rest of the module's operations land with its API
 * task; this one ships with the number use cases and its route.
 */
export const documentNumberSchema = component(
  "DocumentNumber",
  z.object({ number: z.string() }).strict(),
);

export const DOCUMENTS_OPERATIONS: readonly OpenApiOperation[] = [
  {
    method: "get",
    path: "/documents/{id}/number",
    summary: "Reveal the full document number (no-store; 60 reveals per user per hour).",
    scopes: ["documents:read"],
    response: documentNumberSchema,
    auth: "session",
    responses: {
      "404": {
        description:
          "Unknown document, another user's private document or a number already purged.",
      },
      "429": { description: "More than 60 reveals in one hour for this user." },
    },
  },
];
