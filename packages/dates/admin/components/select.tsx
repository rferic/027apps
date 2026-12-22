import type { SelectHTMLAttributes } from "react";

/**
 * Native `<select>` with the same shape and decorative chevron as the panel's
 * shared `Select`. Module packages cannot import the admin app's UI module, so
 * this local copy keeps the Dates panel controls visually consistent and
 * accessible.
 */
const BASE =
  "min-h-11 w-full appearance-none rounded-control border border-border bg-background pl-3 pr-8 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50";

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export function Select({ className, children, multiple, ...rest }: SelectProps) {
  return (
    <span className="relative flex min-w-0">
      <select multiple={multiple} className={`${BASE}${className ? ` ${className}` : ""}`} {...rest}>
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
