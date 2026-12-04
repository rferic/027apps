"use client";

import { useActionState } from "react";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { reorderModuleAction, type OrderActionState } from "@/app/(panel)/panel/modules/order";

/** Success is silent: the row moves and the list is repainted by revalidation. */
const IDLE: OrderActionState = { ok: true };

const ARROW =
  "grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-control border border-border bg-surface text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground active:bg-muted/70 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * The "Order" control of one catalogue row: two submit buttons in one form, so
 * the direction travels as the button that was pressed. The first row cannot
 * move up and the last one cannot move down; the Core still refuses a list that
 * does not name every module, which is why the panel reads the full catalogue.
 */
export function ModuleOrderControl({
  moduleKey,
  name,
  canMoveUp,
  canMoveDown,
  messages,
}: {
  moduleKey: string;
  name: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  messages: TranslationMap;
}) {
  const [state, action] = useActionState(reorderModuleAction, IDLE);

  return (
    // `relative z-10` lifts the arrows above the row's stretched link overlay.
    <form action={action} className="pointer-events-auto relative z-20 flex items-center gap-1">
      <input type="hidden" name="key" value={moduleKey} />
      <button
        type="submit"
        name="direction"
        value="up"
        disabled={!canMoveUp}
        aria-label={t("Move {name} up", messages, { name })}
        className={ARROW}
      >
        <span aria-hidden="true">↑</span>
      </button>
      <button
        type="submit"
        name="direction"
        value="down"
        disabled={!canMoveDown}
        aria-label={t("Move {name} down", messages, { name })}
        className={ARROW}
      >
        <span aria-hidden="true">↓</span>
      </button>
      {state.ok ? null : (
        <p role="alert" className="text-[11px] text-destructive">
          {t("Could not save the order. Try again.", messages)}
        </p>
      )}
    </form>
  );
}
