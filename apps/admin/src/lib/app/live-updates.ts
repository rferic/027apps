import { cache } from "react";
import { getInfra } from "@/lib/api/door";
import type { LiveScreen } from "@/lib/app/live-channel";
import { loadOweGroup } from "@/lib/app/owe-no";
import { canReadTodoList } from "@/lib/app/todo";
import type { PanelUser } from "@/lib/panel-guard";

/**
 * The instance switch and the per-screen marker of the live channel (sprint 22,
 * task 14). Everything here runs on the server: the browser never decides
 * whether live updates are on, and it never reads the resource to detect a
 * change.
 */

/**
 * `app.live_updates` (off by default). `cache()` collapses the layout and the
 * page reads into one per request. When the row is missing, the default wins:
 * off. A client cannot turn it on.
 */
export const loadLiveUpdatesEnabled = cache(async (): Promise<boolean> => {
  const { settingsDeps } = await getInfra();
  const { rows } = await settingsDeps.db.query(
    "select value from public.settings where key = 'app.live_updates'",
  );
  return rows[0]?.value === true;
});

/**
 * Whether the caller may watch this screen. A foreign id answers the same 404
 * as an unknown one, exactly like the pages it belongs to.
 */
export async function loadLiveScreenAccess(
  user: PanelUser,
  screen: LiveScreen,
  id: string,
): Promise<boolean> {
  if (screen === "owe-no") return (await loadOweGroup(user.id, id)) !== null;
  return canReadTodoList(user, id);
}

/** Screens where a group row is shared with other clients. */
const MARKER_SQL: Readonly<Record<LiveScreen, string>> = {
  // Everything the group screen renders: the row (rename, archive), movements
  // (a soft delete moves `deleted_at` without touching `updated_at`), members
  // and categories, with counts so a hard delete is visible too. Timestamps
  // travel as epoch seconds so the revision is safe in an SSE `id` header.
  "owe-no": `select concat_ws('|',
      (select extract(epoch from g.updated_at)::text
         from module_owe_no.owe_no_groups g where g.id = $1),
      (select extract(epoch from max(greatest(m.updated_at, coalesce(m.deleted_at, m.updated_at))))::text
         from module_owe_no.owe_no_movements m where m.group_id = $1),
      (select count(*)::text from module_owe_no.owe_no_movements m where m.group_id = $1),
      (select extract(epoch from max(m.updated_at))::text
         from module_owe_no.owe_no_members m where m.group_id = $1),
      (select count(*)::text from module_owe_no.owe_no_members m where m.group_id = $1),
      (select extract(epoch from max(greatest(c.updated_at, coalesce(c.archived_at, c.updated_at))))::text
         from module_owe_no.owe_no_categories c where c.group_id = $1),
      (select count(*)::text from module_owe_no.owe_no_categories c where c.group_id = $1)
    ) as marker`,
  // The NotNow list screen: the row, its tasks (deleted rows leave no
  // timestamp, so the count travels too) and its requests.
  todo: `select concat_ws('|',
      (select extract(epoch from g.updated_at)::text
         from module_todo.todo_groups g where g.id = $1),
      (select extract(epoch from max(t.updated_at))::text
         from module_todo.todo_tasks t where t.group_id = $1),
      (select count(*)::text from module_todo.todo_tasks t where t.group_id = $1),
      (select extract(epoch from max(greatest(r.created_at, coalesce(r.resolved_at, r.created_at))))::text
         from module_todo.todo_requests r where r.group_id = $1),
      (select count(*)::text from module_todo.todo_requests r where r.group_id = $1)
    ) as marker`,
};

/**
 * One cheap read of the screen's resource. It returns an opaque revision that
 * changes when anything the screen shows moves; it carries no business data.
 */
export async function loadLiveMarker(screen: LiveScreen, id: string): Promise<string> {
  const { settingsDeps } = await getInfra();
  const { rows } = await settingsDeps.db.query(MARKER_SQL[screen], [id]);
  return String(rows[0]?.marker ?? "");
}
