import type { ReactNode } from "react";
import type { Locale } from "@027apps/i18n/types.js";
import { DocumentLang } from "@/components/document-lang";
import { profileThemeScript, type Theme } from "@/lib/theme";

/**
 * The `/app` frame: a fixed visual viewport (`100dvh`) padded by the safe areas
 * and the theme applied before paint. It carries no session and no navigation:
 * the protected `(tabs)` layout adds both, so `/app/offline` can render from the
 * cached shell even when Supabase is unreachable.
 */
export function AppShell({
  theme,
  locale,
  children,
}: {
  theme: Theme;
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <div lang={locale} className="app-frame">
      {/* The resolved theme wins over the root cookie script before paint. */}
      <script dangerouslySetInnerHTML={{ __html: profileThemeScript(theme) }} />
      <DocumentLang locale={locale} />
      <div className="app-column">{children}</div>
    </div>
  );
}
