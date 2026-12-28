import { defineConfig } from 'vitest/config';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDbEnv } from './scripts/resolve-env.mjs';

const root = dirname(fileURLToPath(import.meta.url));

// Resolve the local stack credentials: exported env wins, then the package's
// .env.local, then `supabase status --output env` when the local stack is up.
// A missing stack fails here with an actionable message instead of 600+ cryptic
// connection errors, so a worktree without .env.local works when the stack runs.
let resolved: Record<string, string | undefined>;
try {
  resolved = resolveDbEnv({ root });
} catch (error) {
  console.error(`\n[db-tests] ${(error as Error).message}\n`);
  process.exit(1);
}

const testEnv = {
  SUPABASE_DB_URL: resolved.SUPABASE_DB_URL,
  ...(resolved.SUPABASE_URL ? { SUPABASE_URL: resolved.SUPABASE_URL } : {}),
  ...(resolved.SUPABASE_ANON_KEY ? { SUPABASE_ANON_KEY: resolved.SUPABASE_ANON_KEY } : {}),
  ...(resolved.SUPABASE_SERVICE_ROLE_KEY
    ? { SUPABASE_SERVICE_ROLE_KEY: resolved.SUPABASE_SERVICE_ROLE_KEY }
    : {}),
};

export default defineConfig({
  test: {
    // Integration suite against the local Supabase stack (supabase start + db reset).
    // Runs serialized: each test seeds data and verifies RLS policies;
    // no parallelism because the database is shared and state matters.
    include: ['src/**/*.test.ts'],
    // Cleans the accounts a few suites commit through the app's real pool.
    globalSetup: ['./src/global-setup.ts'],
    environment: 'node',
    env: testEnv,
    testTimeout: 30000,
    hookTimeout: 30000,
    pool: 'forks',
    fileParallelism: false,
  },
});
