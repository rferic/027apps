import { getDictionary } from "@027apps/i18n/dictionary.js";
import { t } from "@027apps/i18n/t.js";
import type { Locale } from "@027apps/i18n/types.js";

/**
 * `t()` bound to one language for the web client. The English text is the key,
 * so a missing translation renders English instead of a placeholder.
 */
export function pwaTranslator(locale: Locale): (text: string) => string {
  const messages = getDictionary(locale);
  return (text: string) => t(text, messages);
}
