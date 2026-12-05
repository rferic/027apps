/**
 * Dispatches a GitHub workflow with a fine-grained PAT (`Actions: write` only,
 * this repository only). The token never leaves this module: errors carry a
 * code and, at most, the HTTP status.
 */

export type WorkflowFile = "backup.yml" | "restore-drill.yml" | "restore-target.yml";

export type DispatchResult =
  | { ok: true }
  | { ok: false; code: "not_configured" | "dispatch_failed"; status?: number };

const REPO = "rferic/027apps";
const TIMEOUT_MS = 10_000;

export async function dispatchWorkflow(
  file: WorkflowFile,
  inputs: Record<string, string> = {},
  fetchImpl: typeof fetch = fetch,
): Promise<DispatchResult> {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return { ok: false, code: "not_configured" };

  // Dispatch the workflow version of the deployment's own ref: a preview on a
  // feature branch must not send inputs that only exist on that branch to the
  // default branch's older workflow (GitHub answers 422).
  const ref = process.env.GITHUB_DISPATCH_REF || process.env.VERCEL_GIT_COMMIT_REF || "main";

  try {
    const response = await fetchImpl(
      `https://api.github.com/repos/${REPO}/actions/workflows/${file}/dispatches`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "content-type": "application/json",
          "x-github-api-version": "2022-11-28",
        },
        body: JSON.stringify({ ref, inputs }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    // GitHub answers 204 on success; 401/403/404/422 never expose the body.
    if (response.status === 204) return { ok: true };
    return { ok: false, code: "dispatch_failed", status: response.status };
  } catch {
    return { ok: false, code: "dispatch_failed" };
  }
}
