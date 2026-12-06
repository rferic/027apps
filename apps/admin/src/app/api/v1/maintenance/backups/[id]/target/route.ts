import { authorizeCron } from "@/lib/cron-auth";
import { getInfra } from "@/lib/api/door";
import { decryptTargetUrl } from "@/lib/restore";

/**
 * GET /api/v1/maintenance/backups/{id}/target — the restore job reads the
 * destination once. The column is nulled in the same request, so a replay gets
 * 404 and the URL never stays at rest after the job starts.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = authorizeCron(req);
  if (denied) return denied;
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }

  const { settingsDeps } = await getInfra();
  // One statement: the row is nulled and returned atomically, so two concurrent
  // reads cannot both receive the URL.
  const { rows } = await settingsDeps.db.query(
    `UPDATE public.backup_runs
        SET target_url_encrypted = NULL
      WHERE id = $1 AND status = 'running' AND target_url_encrypted IS NOT NULL
      RETURNING target_url_encrypted`,
    [id],
  );
  const encrypted = rows[0]?.target_url_encrypted;
  if (typeof encrypted !== "string" || encrypted.length === 0) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  const target = await decryptTargetUrl(encrypted);
  // A wrong key or a corrupted value was consumed; fail closed.
  if (!target) return Response.json({ error: "not_found" }, { status: 404 });

  return Response.json(
    { target_url: target },
    { headers: { "cache-control": "no-store" } },
  );
}
