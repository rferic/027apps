import { describe, expect, it } from 'vitest';
import { backupRunbook } from './runbook';
import type { BackupRun } from './types';

const run: BackupRun = {
  id: '00000000-0000-4000-8000-000000000001',
  trigger: 'schedule',
  status: 'success',
  claimedAt: new Date('2026-12-05T03:00:00Z'),
  finishedAt: new Date('2026-12-05T03:01:20Z'),
  requestedBy: null,
  snapshotId: 'abcdef1234567890',
  sizeBytes: 918_632,
  durationMs: 80_000,
  schemaVersion: 45,
  retention: { hourly: 24 },
  targetCounts: null,
  sourceCounts: null,
  error: null,
  createdAt: new Date('2026-12-05T03:00:00Z'),
};

describe('backupRunbook', () => {
  it('carries the chosen snapshot and the restore command', () => {
    const markdown = backupRunbook(run, { projectRef: 'project-ref' });
    expect(markdown).toContain('abcdef1234567890');
    expect(markdown).toContain(
      'scripts/backup/restore.sh --snapshot abcdef1234567890 --target <NEW_PROJECT_URL> --schema all --yes',
    );
    expect(markdown).toContain('maintenance mode');
    expect(markdown).toContain('2026-12-05');
  });

  it('never contains a connection string or a secret value', () => {
    const markdown = backupRunbook(run, { projectRef: 'project-ref' });
    expect(markdown).not.toContain('postgres://');
    expect(markdown).not.toContain('postgresql://');
    expect(markdown).not.toMatch(/password/i);
    expect(markdown).not.toContain('RESTIC_PASSWORD=');
  });
});
