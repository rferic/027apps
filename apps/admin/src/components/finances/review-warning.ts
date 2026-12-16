type Translate = (text: string, params?: Record<string, string | number>) => string;

/**
 * Maps the extraction warning codes to user-facing copy. Unknown warnings
 * (for example a note returned by the AI model) are shown verbatim so nothing
 * is silently hidden from the reviewer.
 */
export function reviewWarningText(warning: string, tr: Translate): string {
  switch (warning) {
    case "deterministic_fallback":
      return tr("The AI could not interpret the statement; the deterministic parser was used instead.");
    case "row_errors_skipped":
      return tr("Some rows could not be read and were skipped.");
    case "ambiguous_date_format":
      return tr("The date format was ambiguous.");
    case "ambiguous_amount_format":
      return tr("The amount format was ambiguous.");
    default: {
      const dropped = /^ai_rows_dropped:(\d+)$/.exec(warning);
      if (dropped) {
        return tr("The AI returned {count} rows that could not be used and were dropped.", {
          count: dropped[1] ?? "0",
        });
      }
      return warning;
    }
  }
}
