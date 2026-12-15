/**
 * Client-side calls to the Core connector routes. Every mutation goes through
 * `/api/v1/settings/ai/connectors`; the key is only ever sent on create or
 * when the administrator types a new one, and the server returns only `last4`.
 */

import type { AiConnectorView } from "@027apps/core/ai/connectors.js";
import type { AiModelCatalog, AiModelOption } from "@027apps/core/ai/models.js";
import {
  failureFrom,
  withoutBody,
  type MutationFailure,
} from "@/lib/mutation-result";
import type {
  CreateConnectorPayload,
  UpdateConnectorPayload,
} from "@/lib/ai-connector-form";

const BASE = "/api/v1/settings/ai/connectors";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function parseFailure(res: Response): Promise<MutationFailure> {
  const headerRequestId = res.headers.get("x-request-id") ?? undefined;
  try {
    return failureFrom(JSON.parse(await res.text()), headerRequestId);
  } catch {
    return withoutBody(headerRequestId);
  }
}

async function readJsonObject(
  res: Response,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; failure: MutationFailure }> {
  const headerRequestId = res.headers.get("x-request-id") ?? undefined;
  try {
    const parsed: unknown = JSON.parse(await res.text());
    if (!isRecord(parsed)) return { ok: false, failure: withoutBody(headerRequestId) };
    return { ok: true, body: parsed };
  } catch {
    return { ok: false, failure: withoutBody(headerRequestId) };
  }
}

function readConnector(value: unknown): AiConnectorView | null {
  if (!isRecord(value)) return null;
  return typeof value.id === "string" && typeof value.name === "string"
    ? (value as unknown as AiConnectorView)
    : null;
}

export type ConnectorMutationResult =
  | { ok: true; connector: AiConnectorView }
  | MutationFailure;

async function mutate(
  path: string,
  method: "POST" | "PATCH",
  payload: unknown,
  fetcher: typeof fetch,
): Promise<ConnectorMutationResult> {
  let res: Response;
  try {
    res = await fetcher(path, {
      method,
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false };
  }
  if (!res.ok) return parseFailure(res);
  const parsed = await readJsonObject(res);
  if (!parsed.ok) return parsed.failure;
  const connector = readConnector(parsed.body.connector);
  return connector ? { ok: true, connector } : { ok: false };
}

export function createAiConnector(
  input: CreateConnectorPayload,
  fetcher: typeof fetch = fetch,
): Promise<ConnectorMutationResult> {
  return mutate(BASE, "POST", input, fetcher);
}

export function updateAiConnector(
  id: string,
  input: UpdateConnectorPayload,
  fetcher: typeof fetch = fetch,
): Promise<ConnectorMutationResult> {
  return mutate(`${BASE}/${encodeURIComponent(id)}`, "PATCH", input, fetcher);
}

export function restoreAiConnector(
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<ConnectorMutationResult> {
  return updateAiConnector(id, { archived: false }, fetcher);
}

export interface ArchiveConnectorResult {
  connector: AiConnectorView;
  archived: true;
  inUse: boolean;
  references: { primary: boolean; fallbacks: string[] };
}

export type ArchiveConnectorMutation =
  | ({ ok: true } & ArchiveConnectorResult)
  | MutationFailure;

export async function archiveAiConnector(
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<ArchiveConnectorMutation> {
  let res: Response;
  try {
    res = await fetcher(`${BASE}/${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
  } catch {
    return { ok: false };
  }
  if (!res.ok) return parseFailure(res);
  const parsed = await readJsonObject(res);
  if (!parsed.ok) return parsed.failure;
  const connector = readConnector(parsed.body.connector);
  if (!connector) return { ok: false };
  const references = isRecord(parsed.body.references)
    ? {
        primary: parsed.body.references.primary === true,
        fallbacks: Array.isArray(parsed.body.references.fallbacks)
          ? parsed.body.references.fallbacks.filter(
              (entry): entry is string => typeof entry === "string",
            )
          : [],
      }
    : { primary: false, fallbacks: [] };
  return {
    ok: true,
    connector,
    archived: true,
    inUse: parsed.body.inUse === true,
    references,
  };
}

export interface ConnectorTestOutcome {
  ok: boolean;
  error: string | null;
  latencyMs?: number;
}

export type TestConnectorMutation =
  | { ok: true; connector: AiConnectorView; test: ConnectorTestOutcome }
  | MutationFailure;

function parseTestOutcome(
  rawTest: unknown,
): ConnectorTestOutcome | null {
  if (!isRecord(rawTest) || typeof rawTest.ok !== "boolean") return null;
  return {
    ok: rawTest.ok,
    error: typeof rawTest.error === "string" ? rawTest.error : null,
    ...(typeof rawTest.latencyMs === "number" ? { latencyMs: rawTest.latencyMs } : {}),
  };
}

export async function testAiConnector(
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<TestConnectorMutation> {
  let res: Response;
  try {
    res = await fetcher(`${BASE}/${encodeURIComponent(id)}/test`, {
      method: "POST",
      credentials: "same-origin",
    });
  } catch {
    return { ok: false };
  }
  if (!res.ok) return parseFailure(res);
  const parsed = await readJsonObject(res);
  if (!parsed.ok) return parsed.failure;
  const connector = readConnector(parsed.body.connector);
  const test = parseTestOutcome(parsed.body.test);
  if (!connector || !test) return { ok: false };
  return { ok: true, connector, test };
}

export type ConnectorModelsMutation =
  | { ok: true; catalog: AiModelCatalog }
  | MutationFailure;

function parseModelOption(value: unknown): AiModelOption | null {
  if (!isRecord(value) || typeof value.model !== "string" || value.model === "") return null;
  const option: AiModelOption = { model: value.model };
  if (typeof value.label === "string") option.label = value.label;
  if (typeof value.input_price_micros_per_mtok === "number") {
    option.input_price_micros_per_mtok = value.input_price_micros_per_mtok;
  }
  if (typeof value.output_price_micros_per_mtok === "number") {
    option.output_price_micros_per_mtok = value.output_price_micros_per_mtok;
  }
  if (typeof value.max_input_tokens === "number") {
    option.max_input_tokens = value.max_input_tokens;
  }
  if (typeof value.max_output_tokens === "number") {
    option.max_output_tokens = value.max_output_tokens;
  }
  if (value.recommended === true) option.recommended = true;
  return option;
}

export async function loadAiConnectorModels(
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<ConnectorModelsMutation> {
  let res: Response;
  try {
    res = await fetcher(`${BASE}/${encodeURIComponent(id)}/models`, {
      credentials: "same-origin",
    });
  } catch {
    return { ok: false };
  }
  if (!res.ok) return parseFailure(res);
  const parsed = await readJsonObject(res);
  if (!parsed.ok) return parsed.failure;
  const provider = parsed.body.provider;
  const source = parsed.body.source;
  if (typeof provider !== "string" || (source !== "provider" && source !== "curated")) {
    return { ok: false };
  }
  const models = Array.isArray(parsed.body.models)
    ? parsed.body.models.flatMap((entry) => {
        const option = parseModelOption(entry);
        return option ? [option] : [];
      })
    : [];
  return {
    ok: true,
    catalog: {
      provider: provider as AiModelCatalog["provider"],
      source,
      models,
    },
  };
}
