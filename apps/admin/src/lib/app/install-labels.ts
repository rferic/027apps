import type { Locale } from "@027apps/i18n/types.js";
import type { InstallGuideLabels } from "@/components/app/install-guide";
import { pwaTranslator } from "@/lib/pwa/i18n";

/**
 * The iOS install guide's copy for one locale.
 *
 * The last step says the truth about an installed PWA: it opens from its icon,
 * like any app. It does not promise a chrome-less window — iOS 27.2 still draws
 * a compact bar with the origin and Share (backlog entry 3).
 */
export function installGuideLabels(locale: Locale): InstallGuideLabels {
  const tr = pwaTranslator(locale);
  return {
    title: tr("Install 027Apps"),
    intro: tr("In Safari, open the Share menu and choose Add to Home Screen."),
    steps: [
      { title: tr("Share"), detail: tr("In Safari's bottom bar.") },
      {
        title: tr("Add to Home Screen"),
        detail: tr("Swipe the sheet until you find it."),
      },
      {
        title: tr("Open 027Apps from its icon"),
        detail: tr("It opens from its icon, like any app."),
      },
    ],
    dismiss: tr("Got it"),
  };
}
