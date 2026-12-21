import { z, type ZodType } from "zod";
import type { Caller } from "@027apps/core/api/types.js";
import type { McpTool, McpToolContext, McpToolRegistry } from "@027apps/core/mcp/types.js";
import {
  createDocumentSchema,
  listDocumentsQuerySchema,
  updateDocumentSchema,
  type CreateDocumentBody,
  type ListDocumentsQuery,
  type UpdateDocumentBody,
} from "@/lib/document-schemas";
import {
  createDocumentCase,
  deleteDocumentCase,
  getDocumentCase,
  listDocumentsCase,
  updateDocumentCase,
  type DocumentsCaseDeps,
} from "@/lib/paper-cases";
import {
  documentsDeps,
  documentsDomainError,
  documentsRequireUserId,
} from "@/lib/papers";

/**
 * Papers' MCP tools, keyed by the names `packages/papers/manifest.json`
 * declares in `mcp_tools`. The registry never repeats names, kinds,
 * descriptions or scopes: the manifest stays the single source of truth.
 *
 * Every entry calls the same use case as the REST routes
 * (`@/lib/paper-cases`, `/api/v1/papers`), so edge validation, category
 * validation against the closed catalogue, the actor trace, idempotency, the
 * alerts-switch rules and the optional dates bridge cannot drift between HTTP
 * and MCP. Only the two wire differences are adapted here: the document id
 * arrives as a `document_id` argument and the optional `idempotency_key`
 * argument replaces the REST `Idempotency-Key` header.
 *
 * The schemas are the route's own zod, imported and composed, never copied.
 * Papers is metadata-only: no schema accepts files, attachments or bytes, and
 * no response returns them. The tool output never exposes the full number;
 * `papers_get` and `papers_list` carry only `number_last4`.
 */

/** The module's labels and event titles are composed in English over MCP. */
const MCP_LOCALE = "en";

const idempotencyKey = z.string().trim().min(1).max(200).optional();
const documentId = z.uuid();

/** A tool whose whole input is the route's body schema plus its ids. */
function tool<T>(
  schema: ZodType<T>,
  run: (input: T, context: McpToolContext) => Promise<unknown>,
): McpTool {
  return {
    schema,
    // The server already validated with this exact schema before `run`; the cast
    // only restores the type the validation proved.
    run: async (args, context) => run(args as T, context),
  };
}

/**
 * The REST route receives path ids in the URL and the body in the payload; an
 * MCP call receives both in `arguments`. This composes the route's zod (its
 * fields, strictness and refinements intact) with the id fields, and
 * re-validates the body subset so whole-object rules such as "nothing to
 * update" still fire exactly as they do at the door.
 */
function withBody<S extends z.ZodObject<z.ZodRawShape>, I extends z.ZodRawShape>(
  body: S,
  ids: I,
): z.ZodType<z.output<S> & z.output<z.ZodObject<I>>> {
  const bodyKeys = Object.keys(body.shape);
  const composed = z.object({ ...ids, ...body.shape }).strict();
  return composed.superRefine((value, ctx) => {
    const only: Record<string, unknown> = {};
    for (const key of bodyKeys) {
      const field = (value as Record<string, unknown>)[key];
      // A field left out is absent, not `undefined`: otherwise an empty patch
      // would satisfy "nothing to update" just by listing every body key.
      if (field !== undefined) only[key] = field;
    }
    const parsed = body.safeParse(only);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
      }
    }
  }) as unknown as z.ZodType<z.output<S> & z.output<z.ZodObject<I>>>;
}

const listArgs = listDocumentsQuerySchema.omit({ locale: true }).default({});
const getArgs = z.object({ document_id: documentId }).strict();
const createArgs = createDocumentSchema.extend({ idempotency_key: idempotencyKey });
const updateArgs = withBody(updateDocumentSchema, {
  document_id: documentId,
  idempotency_key: idempotencyKey,
});
const deleteArgs = z.object({ document_id: documentId, idempotency_key: idempotencyKey }).strict();

/**
 * Builds the same deps the REST routes build (shared pool, transaction runner,
 * caller for the Core event bridge and the module locale) and maps the Papers
 * domain errors onto the Core envelope, exactly like `handleDocuments` does.
 */
async function runPapersCase<T>(
  caller: Caller,
  fn: (deps: DocumentsCaseDeps, userId: string, locale: string) => Promise<T>,
): Promise<T> {
  const userId = documentsRequireUserId(caller);
  const { documents } = await documentsDeps();
  const deps: DocumentsCaseDeps = {
    documents: { ...documents, caller, locale: MCP_LOCALE },
  };
  try {
    return await fn(deps, userId, MCP_LOCALE);
  } catch (error) {
    throw documentsDomainError(error);
  }
}

export const papersToolRegistry: McpToolRegistry = {
  papers_list: tool(listArgs, async (query, { caller }) =>
    runPapersCase(caller, (deps, userId, locale) =>
      listDocumentsCase(deps, {
        userId,
        query: query as ListDocumentsQuery,
        locale,
      }),
    ),
  ),
  papers_get: tool(getArgs, async ({ document_id }, { caller }) =>
    runPapersCase(caller, (deps, userId, locale) =>
      getDocumentCase(deps, { userId, documentId: document_id, locale }),
    ),
  ),
  papers_create: tool(createArgs, async ({ idempotency_key, ...body }, { caller }) =>
    runPapersCase(caller, (deps, userId, locale) =>
      createDocumentCase(deps, {
        userId,
        body: body as CreateDocumentBody,
        locale,
        idempotencyKey: idempotency_key,
      }),
    ),
  ),
  papers_update: tool(
    updateArgs,
    async ({ document_id, idempotency_key, ...body }, { caller }) =>
      runPapersCase(caller, (deps, userId, locale) =>
        updateDocumentCase(deps, {
          userId,
          documentId: document_id,
          body: body as UpdateDocumentBody,
          locale,
          idempotencyKey: idempotency_key,
        }),
      ),
  ),
  papers_delete: tool(deleteArgs, async ({ document_id, idempotency_key }, { caller }) =>
    runPapersCase(caller, (deps, userId) =>
      deleteDocumentCase(deps, {
        userId,
        documentId: document_id,
        idempotencyKey: idempotency_key,
      }),
    ),
  ),
};
