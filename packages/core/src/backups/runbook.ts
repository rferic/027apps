/**
 * Generates the restore runbook for one run. It is markdown meant to be pasted
 * into a terminal, so it carries the chosen snapshot and placeholders; it never
 * contains a connection string, a token or an environment value.
 */

import type { BackupRun } from './types';

function dateOf(run: BackupRun): string {
  const value = run.finishedAt ?? run.claimedAt;
  return value.toISOString().slice(0, 10);
}

export function backupRunbook(run: BackupRun, opts: { projectRef: string }): string {
  const snapshot = run.snapshotId ?? '<SNAPSHOT>';
  const day = dateOf(run);
  return [
    `# Restore runbook — ${day} — snapshot \`${snapshot}\``,
    '',
    `Project: \`${opts.projectRef}\`. Schema version in the dump: \`${run.schemaVersion ?? 'unknown'}\`.`,
    '',
    '1. Turn on **maintenance mode** in the panel (Settings → Instance) so no write lands mid-restore.',
    '2. Create the new Supabase project (the target) and copy its connection string.',
    '3. Restore the snapshot into that database:',
    '',
    '   ```bash',
    `   scripts/backup/restore.sh --snapshot ${snapshot} --target <NEW_PROJECT_URL> --schema all --yes`,
    '   ```',
    '',
    '4. Run the pending migrations against the target if the dump is older than the code.',
    '5. Point the app at the target (`SUPABASE_DB_URL` in Vercel), redeploy and check `/api/v1/health`.',
    '6. Turn maintenance mode off.',
    '',
    'The target is never production: the panel refuses a URL that resolves to the same database.',
  ].join('\n');
}
