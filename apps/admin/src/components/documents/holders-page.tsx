import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import DocumentsHoldersPage from "@027apps/documents/admin/holders/page";
import {
  createHolderAction,
  deleteHolderAction,
  updateHolderAction,
} from "@/app/(panel)/panel/documents/actions";

/** Panel wrapper for the Documents holders page. */
export default function DocumentsHoldersPanelPage({ context }: { context: ModulePageContext }) {
  return (
    <DocumentsHoldersPage
      context={context}
      actions={{
        create: createHolderAction,
        update: updateHolderAction,
        remove: deleteHolderAction,
      }}
    />
  );
}
