"use client";

import { useId } from "react";
import { DOCUMENT_NUMBER_MAX_LENGTH } from "@027apps/documents/numbers.js";
import type { DocumentNumberLabels } from "@/lib/document-numbers";

/** The optional full number field of the panel and PWA document forms. */
export function DocumentNumberField({
  labels,
  defaultValue,
  name = "number",
  disabled = false,
}: {
  labels: Pick<DocumentNumberLabels, "field" | "hint">;
  defaultValue?: string | null;
  name?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const hintId = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex flex-wrap items-center gap-2 text-xs font-semibold">
        {labels.field}
      </label>
      <input
        id={id}
        name={name}
        type="text"
        defaultValue={defaultValue ?? ""}
        maxLength={DOCUMENT_NUMBER_MAX_LENGTH}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        aria-describedby={hintId}
        className="min-h-11 rounded-control border border-border bg-background px-2.5 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm"
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        {labels.hint}
      </p>
    </div>
  );
}
