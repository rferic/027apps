import type { ReactNode, SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/**
 * Native `<select>` with the shared control shape. The chevron is decorative
 * and only rendered for single selects: a multiple select shows a list box and
 * keeps its own keyboard and accessibility behaviour.
 *
 * `leading` renders a decorative icon inside the control on the left (for
 * example a provider logo). Native `<option>` elements cannot hold SVG, so the
 * icon stays next to the selected value instead of inside the option list.
 * The control keeps its height and extra padding so text never overlaps it.
 */
const baseClasses =
  "min-h-11 w-full appearance-none rounded-control border border-border bg-background pr-8 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  /** Decorative icon rendered inside the control before the selected text. */
  leading?: ReactNode;
}

export function Select({ className, children, multiple, leading, ...rest }: SelectProps) {
  return (
    <span className="relative flex min-w-0">
      {leading ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground"
        >
          {leading}
        </span>
      ) : null}
      <select
        multiple={multiple}
        className={cn(baseClasses, leading ? "pl-10" : "pl-3", className)}
        {...rest}
      >
        {children}
      </select>
      {!multiple && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground"
        >
          <svg
            viewBox="0 0 12 8"
            className="h-2 w-2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M1 1.5 6 6.5l5-5" />
          </svg>
        </span>
      )}
    </span>
  );
}
