import { z } from "zod";
import { getInfra } from "@/lib/api/door";
import { authorizeCron } from "@/lib/cron-auth";
import { DomainError } from "@027apps/core/errors.js";
import { createBackupService } from "@027apps/core/backups/service.js";

/**
 * POST /api/v1/maintenance/backups/{id} — the job reports the claimed run.
 * Success carries the snapshot, size, duration and the dump's schema version;
 * failure carries a short error. 404 unknown run, 409 already finished.
 */
const bodySchema = z
  .object({
    status: z.enum(["success", "failed"]),
    snapshot_id: z.string().min(1).max(200).optional(),
    size_bytes: z.number().int().nonnegative().optional(),
    duration_ms: z.number().int().nonnegative().optional(),
    schema_version: z.number().int().nonnegative().optional(),
    target_counts: z.record(z.string(), z.number().int().nonnegative()).optional(),
    error: z.string().max(1_000).optional(),
  })
  .strict();

async function saveRestoreCounts(
  service: ReturnType<typeof createBackupService>,
  db: { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> },
  id: string,
  target: Record<string, number>,
): Promise<void> {
  await service.saveTargetCounts(id, target);
  const { rows } = await db.query(
    `select relname, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', relname), false, true, '')))[1]::text::bigint as n
       from pg_stat_user_tables where schemaname = 'public'`,
  );
  const source = Object.fromEntries(rows.map((row) => [String(row.relname), Number(row.n)]));
  await service.saveSourceCounts(id, source);
}

function failure(error: unknown): Response {
  if (error instanceof DomainError) {
    const status = { not_found: 404, conflict: 409 }[error.code as string] ?? 500;
    return Response.json({ error: error.code }, { status });
  }
  return Response.json({ error: "internal" }, { status: 500 });
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function applyFinish(
  id: string,
  patch: z.infer<typeof bodySchema>,
): Promise<Response> {
  const { settingsDeps } = await getInfra();
  const service = createBackupService({
    db: settingsDeps.db,
    withTransaction: async (fn) => fn(settingsDeps.db),
    now: () => new Date(),
  });
  await service.finishRun(id, {
    status: patch.status,
    snapshotId: patch.snapshot_id ?? null,
    sizeBytes: patch.size_bytes ?? null,
    durationMs: patch.duration_ms ?? null,
    schemaVersion: patch.schema_version ?? null,
    error: patch.error ?? null,
  });
  if (patch.target_counts) {
    await saveRestoreCounts(service, settingsDeps.db, id, patch.target_counts);
  }
  return new Response(null, { status: 204 });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = authorizeCron(req);
  if (denied) return denied;

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "validation_failed" }, { status: 400 });

  try {
    return await applyFinish(id, parsed.data);
  } catch (error) {
    return failure(error);
  }
}
