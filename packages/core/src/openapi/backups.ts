/** OpenAPI shapes for the backup panel, the cron decisions and the reports. */

import { z } from "zod";

const retentionSchema = z
  .object({
    hourly: z.number().int().optional(),
    daily: z.number().int().optional(),
    weekly: z.number().int().optional(),
    monthly: z.number().int().optional(),
    last: z.number().int().optional(),
  })
  .strict();

export const backupRunSchema = z
  .object({
    id: z.string(),
    trigger: z.enum(["schedule", "manual", "drill", "restore"]),
    status: z.enum(["running", "success", "failed"]),
    claimedAt: z.string(),
    finishedAt: z.string().nullable(),
    requestedBy: z.string().nullable(),
    snapshotId: z.string().nullable(),
    sizeBytes: z.number().nullable(),
    durationMs: z.number().nullable(),
    schemaVersion: z.number().nullable(),
    retention: retentionSchema.nullable(),
    targetCounts: z.record(z.string(), z.number()).nullable(),
    sourceCounts: z.record(z.string(), z.number()).nullable(),
    error: z.string().nullable(),
    createdAt: z.string(),
  })
  .strict();

export const backupOverviewSchema = z
  .object({
    runs: z.array(backupRunSchema),
    lastBackup: backupRunSchema.nullable(),
    lastDrill: backupRunSchema.nullable(),
    drillAgeDays: z.number().int().nullable(),
    drillStale: z.boolean(),
    staleDays: z.number().int(),
    maintenance: z.boolean(),
  })
  .strict();

export const backupRunResponseSchema = z.object({ run_id: z.string() }).strict();

export const backupDecisionSchema = z
  .object({
    due: z.boolean(),
    enabled: z.boolean().optional(),
    next_due_at: z.string().nullable().optional(),
    run_id: z.string().optional(),
    retention: retentionSchema.optional(),
    retention_args: z.array(z.string()).optional(),
  })
  .strict();

export const backupDrillRequestSchema = z
  .object({
    snapshot: z.string().regex(/^(latest|[0-9a-f]{8,64})$/i).optional(),
  })
  .strict();

export const backupRestoreRequestSchema = z
  .object({
    snapshot: z.string().regex(/^(latest|[0-9a-f]{8,64})$/i),
    target_url: z.string().min(1).max(2_048),
  })
  .strict();

export const backupFinishRequestSchema = z
  .object({
    status: z.enum(["success", "failed"]),
    snapshot_id: z.string().optional(),
    size_bytes: z.number().int().nonnegative().optional(),
    duration_ms: z.number().int().nonnegative().optional(),
    schema_version: z.number().int().nonnegative().optional(),
    target_counts: z.record(z.string(), z.number().int().nonnegative()).optional(),
    error: z.string().max(1_000).optional(),
  })
  .strict();

export const backupTargetSchema = z.object({ target_url: z.string() }).strict();
export const backupVerifyResponseSchema = z.object({ ok: z.boolean() }).strict();
