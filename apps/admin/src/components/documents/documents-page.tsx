import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import DocumentsPanelPage from "@027apps/documents/admin/documents/page";
import {
  archiveDocumentAction,
  createDocumentAction,
  deleteDocumentAction,
  renewDocumentAction,
  revealPanelDocumentNumberAction,
  setDocumentAlertsAction,
  updateDocumentAction,
} from "@/app/(panel)/panel/documents/actions";

/**
 * Panel wrapper for the Documents workspace. The package page stays free of
 * Next and of app code; this wrapper injects the server actions that enforce
 * the panel gate and delegate to the module service.
 */
export default function DocumentsPage({ context }: { context: ModulePageContext }) {
  return (
    <DocumentsPanelPage
      context={context}
      actions={{
        create: createDocumentAction,
        update: updateDocumentAction,
        remove: deleteDocumentAction,
        renew: renewDocumentAction,
        archive: archiveDocumentAction,
        setAlerts: setDocumentAlertsAction,
        revealNumber: revealPanelDocumentNumberAction,
      }}
    />
  );
}
