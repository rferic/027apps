/**
 * Where an e2e run points.
 *
 * The suite starts its own dev server on a dedicated port instead of reusing
 * whatever answers on 3003. In this monorepo several checkouts can be running
 * at once (another worktree on the dev proxy's 3003), and reusing that server
 * silently tests a different app: no `/app`, an older landing, a build from
 * another branch. A run that cannot start its own server fails, it does not
 * fall back to a stranger.
 *
 * CI exports `E2E_BASE_URL` for the server it starts itself, which disables the
 * suite's `webServer`; `E2E_PORT` only matters for the local default.
 */
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3103);

export const E2E_BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${E2E_PORT}`;

/** Whether this process must start its own server. */
export const E2E_OWNS_SERVER = !process.env.E2E_BASE_URL;
