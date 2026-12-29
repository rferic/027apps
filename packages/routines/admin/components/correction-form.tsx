import type { CorrectionLabels } from "../shared";

/**
 * Explicit correction confirmation: the person sees the current result and the
 * new one, can leave a short reason and must submit to apply it. Rendered as a
 * two-step confirmation card by the list and detail pages.
 */
export function CorrectionForm({
  action,
  fields,
  labels,
  cancelHref,
}: {
  action: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  labels: CorrectionLabels;
  cancelHref: string;
}) {
  return (
    <section
      aria-labelledby="correction-title"
      data-correction-form="true"
      className="flex w-full flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <h2 id="correction-title" className="text-sm font-bold">
        {labels.title}
      </h2>
      <p className="text-xs text-muted-foreground">{labels.question}</p>
      <form action={action} className="flex flex-col gap-3">
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
          {labels.note}
          <textarea
            name="note"
            rows={2}
            maxLength={280}
            placeholder={labels.notePlaceholder}
            className="min-h-11 w-full rounded-control border border-border bg-background px-2 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
        </label>
        <div className="action-dock">
          <div className="action-dock__start">
            <a
              href={cancelHref}
              className="inline-flex min-h-11 items-center rounded-control px-2 text-xs font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {labels.cancel}
            </a>
          </div>
          <div className="action-dock__actions">
            <button
              type="submit"
              className="inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {labels.save}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
