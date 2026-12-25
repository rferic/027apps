"use client";

import { useEffect, useRef, type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The shared action standard (docs/conventions/action-buttons.md):
 *
 * - `ActionDock`: sticky footer for screen-level form and detail actions. The
 *   start slot holds the isolated destructive action (or the form's Cancel);
 *   the actions slot is right-aligned with at most one filled primary at its
 *   far end and secondary actions grouped before it.
 * - `ActionRow` / `DialogActions`: end-aligned action rows for sections and
 *   dialog/sheet footers, with Cancel as a text button before the confirm.
 * - `ActionOverflowMenu`: «Más» disclosure for the extras once a dock has more
 *   than three actions; its items are the same buttons the bar would show.
 *
 * CSS lives in `app/globals.css` so the panel and the PWA share one visual
 * contract (surface background, top border, 44 px targets, safe-area padding).
 */
export interface ActionDockProps extends ComponentPropsWithRef<"div"> {
  children: ReactNode;
}

export function ActionDock({ className, children, ...rest }: ActionDockProps) {
  return (
    <div className={cn("action-dock", className)} data-action-dock="true" {...rest}>
      {children}
    </div>
  );
}

/** Left slot: isolated destructive action or the form's Cancel. */
export function ActionDockStart({
  className,
  children,
  ...rest
}: ComponentPropsWithRef<"div">) {
  return (
    <div className={cn("action-dock__start", className)} {...rest}>
      {children}
    </div>
  );
}

/** Right-aligned group: secondary actions first, one primary last. */
export function ActionDockActions({
  className,
  children,
  ...rest
}: ComponentPropsWithRef<"div">) {
  return (
    <div className={cn("action-dock__actions", className)} {...rest}>
      {children}
    </div>
  );
}

/** End-aligned row for section-level actions (not sticky). */
export function ActionRow({ className, children, ...rest }: ComponentPropsWithRef<"div">) {
  return (
    <div className={cn("action-row", className)} data-action-row="true" {...rest}>
      {children}
    </div>
  );
}

/**
 * Dialog and sheet footer: right-aligned, Cancel text/ghost first and the
 * confirm (primary or filled danger) last.
 */
export function DialogActions({
  className,
  children,
  ...rest
}: ComponentPropsWithRef<"div">) {
  return (
    <div className={cn("action-dialog-actions", className)} data-dialog-actions="true" {...rest}>
      {children}
    </div>
  );
}

/**
 * «Más» overflow menu. A native `<details>` keeps it usable without
 * JavaScript; the wrapper closes it on outside click, Escape and after an item
 * is chosen. Items keep their own form/button semantics.
 */
export function ActionOverflowMenu({
  label,
  children,
  className,
  menuClassName,
  triggerClassName,
}: {
  label: ReactNode;
  children: ReactNode;
  className?: string;
  menuClassName?: string;
  triggerClassName?: string;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const node = detailsRef.current;
      if (!node?.open) return;
      const inside = event.target instanceof Node && node.contains(event.target);
      if (!inside) node.open = false;
    }
    function onKeyDown(event: KeyboardEvent) {
      const node = detailsRef.current;
      if (node?.open && event.key === "Escape") node.open = false;
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <details ref={detailsRef} className={cn("action-overflow", className)}>
      <summary className={cn("action-overflow__trigger", triggerClassName)}>{label}</summary>
      <div
        role="menu"
        className={cn("action-overflow__menu", menuClassName)}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("button, a")) {
            if (detailsRef.current) detailsRef.current.open = false;
          }
        }}
      >
        {children}
      </div>
    </details>
  );
}
