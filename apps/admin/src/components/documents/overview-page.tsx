import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import DocumentsOverview from "@027apps/documents/admin/overview/page";

/** Panel wrapper for the Documents overview page. */
export default function DocumentsOverviewPage({ context }: { context: ModulePageContext }) {
  return <DocumentsOverview context={context} />;
}
