"use client";

import { useId } from "react";
import { DOCUMENT_NUMBER_MAX_LENGTH } from "@027apps/documents/numbers.js";
import type { DocumentNumberLabels } from "@/lib/document-numbers";

/** The optional full number field of the PWA document forms. */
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
    <div className="app-field">
      <label className="app-field-label" htmlFor={id}>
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
        className="app-input"
      />
      <p id={hintId} className="app-member-note">
        {labels.hint}
      </p>
    </div>
  );
}
