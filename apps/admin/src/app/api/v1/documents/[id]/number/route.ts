import { withDoor } from "@027apps/core/api/door.js";
import {
  DOCUMENT_NUMBER_REVEAL_LIMIT,
  DOCUMENT_NUMBER_REVEAL_WINDOW_SECONDS,
} from "@027apps/documents/numbers.js";
import { revealDocumentNumber } from "@027apps/documents/service.js";
import {
  DOCUMENT_NUMBER_REVEAL_BUCKET,
  documentsDeps,
  documentsDomainError,
} from "@/lib/documents";

/**
 * GET /api/v1/documents/{id}/number — the only path to the full document
 * number (spec 2026-12-14 §8.1, §10.1). It requires `documents:read`, answers
 * with `Cache-Control: no-store`, never logs the value and spends one shared
 * budget of 60 reveals per user per hour across documents.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { door, auth, documents, userId } = await documentsDeps();
  return withDoor(
    req,
    {
      scopes: ["documents:read"],
      moduleKey: "documents",
      auth,
      rateLimit: {
        identity: "user",
        limit: DOCUMENT_NUMBER_REVEAL_LIMIT,
        windowSeconds: DOCUMENT_NUMBER_REVEAL_WINDOW_SECONDS,
        bucket: DOCUMENT_NUMBER_REVEAL_BUCKET,
      },
    },
    door,
    async (ctx) => {
      const { id } = await params;
      try {
        const revealed = await revealDocumentNumber(documents, userId(ctx.caller), id);
        return new Response(JSON.stringify({ number: revealed.number }), {
          status: 200,
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        });
      } catch (error) {
        return documentsDomainError(error);
      }
    },
  );
}
