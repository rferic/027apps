import { t } from "@027apps/i18n/t.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { listHolders } from "../../src/holders";
import {
  CONTROL,
  ErrorBanner,
  FIELD,
  FilesNotice,
  HOLDERS_PATH,
  INPUT,
  OkBanner,
  singleParam,
  type Translate,
} from "../components/helpers";

export interface HolderPanelActions {
  create?: (formData: FormData) => void | Promise<void>;
  update?: (formData: FormData) => void | Promise<void>;
  remove?: (formData: FormData) => void | Promise<void>;
}

interface DisplayHolder {
  id: string;
  display_name: string;
  user_id: string | null;
  archived_at: string | null;
  document_count: number;
}

/**
 * Holders in the panel: only the signed-in user's own holders, with create,
 * rename, informational link to a user, archive/unarchive and delete of an
 * empty holder. The service owns every rule (ownership, duplicate names,
 * non-empty holders refusing deletion); this page only renders the forms.
 */
export default async function DocumentsHoldersPage({
  context,
  actions = {},
}: {
  context: ModulePageContext;
  actions?: HolderPanelActions;
}) {
  const tr: Translate = (text, params) => t(text, context.messages, params);
  const deps = { db: context.db, caller: context.caller, locale: context.locale };
  const rows = await listHolders(deps, context.caller.userId);
  const holders: DisplayHolder[] = rows.map((holder) => ({
    id: holder.id,
    display_name: holder.display_name,
    user_id: holder.user_id,
    archived_at: holder.archived_at,
    document_count: holder.document_count,
  }));

  const error = singleParam(context.searchParams.error);
  const ok = singleParam(context.searchParams.ok);

  return (
    <section aria-labelledby="documents-holders" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 id="documents-holders" className="text-base font-bold">
          {tr("Holders")}
        </h1>
        <FilesNotice tr={tr} />
      </header>

      <ErrorBanner code={error} tr={tr} />
      <OkBanner ok={ok} tr={tr} />

      <form
        action={actions.create}
        data-holder-create="true"
        className="flex flex-wrap items-end gap-3 rounded-card border border-border bg-surface p-4"
      >
        <label className={FIELD}>
          {tr("Display name")}
          <input
            type="text"
            name="display_name"
            required
            maxLength={80}
            autoComplete="off"
            className={INPUT}
          />
        </label>
        <label className={FIELD}>
          {tr("Linked user")}
          <input
            type="text"
            name="user_id"
            maxLength={64}
            autoComplete="off"
            placeholder={tr("Optional user ID")}
            className={INPUT}
          />
        </label>
        <button type="submit" className={CONTROL}>
          {tr("Add holder")}
        </button>
      </form>

      <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">{tr("Holders")}</h2>
        {holders.length === 0 ? (
          <p className="text-xs text-muted-foreground">{tr("No holders yet.")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {holders.map((holder) => (
              <li
                key={holder.id}
                data-holder-id={holder.id}
                className="flex flex-col gap-2 border-b border-border pb-4 last:border-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{holder.display_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {tr("Documents: {count}", { count: holder.document_count })}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {holder.user_id ? holder.user_id : tr("Not linked")}
                  </span>
                  {holder.archived_at ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold">
                      {tr("Archived")}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <form action={actions.update} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="holder" value={holder.id} />
                    <label className={FIELD}>
                      {tr("Display name")}
                      <input
                        type="text"
                        name="display_name"
                        required
                        maxLength={80}
                        defaultValue={holder.display_name}
                        className={INPUT}
                      />
                    </label>
                    <label className={FIELD}>
                      {tr("Linked user")}
                      <input
                        type="text"
                        name="user_id"
                        maxLength={64}
                        defaultValue={holder.user_id ?? ""}
                        className={INPUT}
                      />
                    </label>
                    <button type="submit" className={CONTROL}>
                      {tr("Save")}
                    </button>
                  </form>
                  <form action={actions.update}>
                    <input type="hidden" name="holder" value={holder.id} />
                    <input
                      type="hidden"
                      name="archived"
                      value={holder.archived_at ? "false" : "true"}
                    />
                    <button type="submit" className={CONTROL}>
                      {holder.archived_at ? tr("Unarchive") : tr("Archive")}
                    </button>
                  </form>
                  <form action={actions.remove}>
                    <input type="hidden" name="holder" value={holder.id} />
                    <button type="submit" className={CONTROL}>
                      {tr("Delete")}
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
