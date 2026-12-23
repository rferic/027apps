import type { ReactNode } from "react";
import Link from "next/link";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { cn } from "@/lib/cn";
import { panelErrorCodeLabel } from "@/lib/panel-errors";

/**
 * Native control classes shared by the panel forms: 44 px tall, token colours.
 * 16 px on phones (`text-base`) because iOS Safari zooms the page when a
 * smaller field takes focus; it goes back to 14 px from the `sm` breakpoint.
 */
export const inputClass =
  "min-h-11 rounded-control border border-border bg-background px-2.5 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm";

/** Cancel link of a form: same 44 px target and focus ring as its submit. */
export const cancelClass =
  "inline-flex min-h-11 items-center text-xs font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Form primitives shared by page forms and destructive confirmations. They fix
 * the visual and accessibility pattern in one place: a `<label htmlFor>` tied
 * to the control, a muted hint, a destructive error message and a right-aligned
 * action row.
 *
 * The consumer owns the control and its `aria-invalid`/`aria-describedby`, as
 * the ids depend on the field name it reports to the API. Pass `hintId` and
 * `errorId` to keep those references in sync with `FormField`.
 */
export interface FormFieldProps {
  /** Id of the control rendered as `children`. */
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  /** Defaults to `${id}-hint`. */
  hintId?: string;
  /** Defaults to `${id}-error`. */
  errorId?: string;
  children: ReactNode;
}

export function FormField({
  id,
  label,
  hint,
  error,
  hintId = `${id}-hint`,
  errorId = `${id}-error`,
  children,
}: FormFieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex flex-wrap items-center gap-2 text-xs font-semibold">
        {label}
      </label>
      {children}
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      <FieldError id={errorId} message={error} />
    </div>
  );
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs font-semibold text-destructive">
      {message}
    </p>
  );
}

export interface FormAlertProps {
  /** Heading of the failure, already translated. */
  message: string;
  code?: string;
  /** Translated code label when the caller needs a specific catalog. */
  codeLabel?: string;
  /** Extra translated details, such as `error.details.formErrors`. */
  details?: string[];
  requestId?: string;
  retryHref?: string;
  messages: TranslationMap;
  className?: string;
}

/**
 * Mutation failure banner, same pattern as `PanelError`: role alert,
 * translated code, copyable request id and an optional retry link.
 */
export function FormAlert({
  message,
  code,
  codeLabel,
  details,
  requestId,
  retryHref,
  messages,
  className,
}: FormAlertProps) {
  return (
    <div
      role="alert"
      className={cn("rounded-card border border-destructive bg-surface p-4 text-xs", className)}
    >
      <p className="text-sm font-semibold text-destructive">{message}</p>
      {code && (
        <p className="mt-2 text-muted-foreground">{codeLabel ?? panelErrorCodeLabel(code, messages)}</p>
      )}
      {details?.map((detail) => (
        <p key={detail} className="mt-2 text-muted-foreground">
          {detail}
        </p>
      ))}
      {requestId && (
        <p className="mt-2 text-muted-foreground">
          {t("Request ID", messages)}: <code className="select-all font-mono">{requestId}</code>
        </p>
      )}
      {retryHref && (
        <Link
          href={retryHref}
          className="mt-2 inline-block font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {t("Try again", messages)}
        </Link>
      )}
    </div>
  );
}

/** Button row: right aligned, 44 px tall targets, one separation everywhere. */
export function FormActions({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "action-row flex min-h-11 flex-wrap items-center justify-end gap-2",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Groups a form block under a heading and an optional description. */
export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}
