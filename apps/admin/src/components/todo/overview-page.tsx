import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import TodoOverview from "@027apps/todo/admin/overview/page";
import { deleteTaskAction } from "@/lib/todo-actions";

/** Injects the server action: the package page stays free of Next and of the app. */
export default function TodoOverviewPage({ context }: { context: ModulePageContext }) {
  return <TodoOverview context={context} actions={{ remove: deleteTaskAction }} />;
}
