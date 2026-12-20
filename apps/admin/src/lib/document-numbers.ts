import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import type { Translator } from "@/lib/app/types";

/** Copy of the document number field and the explicit reveal button. */
export interface DocumentNumberLabels {
  field: string;
  hint: string;
  reveal: string;
  hide: string;
  failed: string;
  empty: string;
}

/** What the (server) reveal returns to the button; failures never carry the number. */
export type RevealDocumentNumberResult =
  | { ok: true; number: string }
  | { ok: false; code?: "not_found" | "rate_limited" | "failed" };

/** Panel labels, translated through the panel's core catalogue. */
export function panelDocumentNumberLabels(messages: TranslationMap): DocumentNumberLabels {
  return {
    field: t("Document number", messages),
    hint: t(
      "Stored apart from the rest of the document and shown only when you ask.",
      messages,
    ),
    reveal: t("Reveal number", messages),
    hide: t("Hide number", messages),
    failed: t("The number could not be revealed. Try again.", messages),
    empty: t("No number", messages),
  };
}

/** PWA labels, translated with the app's request-locale translator. */
export function appDocumentNumberLabels(tr: Translator): DocumentNumberLabels {
  return {
    field: tr("Document number"),
    hint: tr("Stored apart from the rest of the document and shown only when you ask."),
    reveal: tr("Reveal number"),
    hide: tr("Hide number"),
    failed: tr("The number could not be revealed. Try again."),
    empty: tr("No number"),
  };
}
