import { getDictionary } from "@027apps/i18n/dictionary.js";
import { t } from "@027apps/i18n/t.js";
import type { Locale } from "@027apps/i18n/types.js";
import type { Translator } from "@/lib/app/types";

/**
 * `t()` bound to one language for the web client. The English text is the key,
 * so a missing translation renders English instead of a placeholder. Params
 * fill `{name}`-style placeholders for counts, amounts and people.
 */
export function pwaTranslator(locale: Locale): Translator {
  const messages = getDictionary(locale);
  return (text, params) => t(text, messages, params);
}
