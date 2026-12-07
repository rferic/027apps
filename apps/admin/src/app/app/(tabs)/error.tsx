"use client";

import { getDictionary } from "@027apps/i18n/dictionary.js";
import { t } from "@027apps/i18n/t.js";
import { SUPPORTED_LOCALES, type Locale } from "@027apps/i18n/types.js";
import { ErrorState } from "@/components/app/states";

/**
 * The error boundary is a client component, so it cannot read the request
 * cookie. The layout already set `<html lang>` from the resolved locale; this
 * reads it back and falls back to English. Never render the error message: it
 * may carry internals.
 */
function currentLocale(): Locale {
  if (typeof document === "undefined") return "en";
  const lang = document.documentElement.lang;
  return (SUPPORTED_LOCALES as readonly string[]).includes(lang) ? (lang as Locale) : "en";
}

export default function AppError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const messages = getDictionary(currentLocale());

  return (
    <ErrorState
      title={t("Something went wrong.", messages)}
      message={t("Try again in a moment.", messages)}
      retryLabel={t("Try again", messages)}
      onRetry={retry}
    />
  );
}
