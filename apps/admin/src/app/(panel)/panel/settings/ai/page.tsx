import Link from "next/link";
import { t } from "@027apps/i18n/t.js";
import { AiConnectorsManager } from "@/components/ai-connectors-manager";
import { PanelError } from "@/components/panel-error";
import { PanelForbidden } from "@/components/panel-forbidden";
import { loadAiConnectors } from "@/lib/ai-connectors";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { requirePanel } from "@/lib/panel-guard";
import { panelLocale } from "@/lib/panel-locale";
import { loadPanelTimeZone } from "@/lib/panel-settings";

/**
 * The page reads the session and connectors while rendering; the layout's
 * opt-out is not inherited, so this segment opts out of the static shell too.
 */
export const instant = false;

export default async function AiSettingsPage() {
  const gate = await requirePanel("admin");
  const locale = panelLocale(gate.user);
  const messages = await loadPanelMessages(locale);

  if ("denied" in gate) {
    return <PanelForbidden locale={locale} messages={messages} user={gate.user} />;
  }

  const [data, timeZone] = await Promise.all([
    loadAiConnectors(),
    loadPanelTimeZone(),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <nav
        aria-label={t("Breadcrumb", messages)}
        className="text-xs text-muted-foreground"
      >
        <Link
          href="/panel/settings"
          className="font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {t("Settings", messages)}
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{t("AI", messages)}</span>
      </nav>

      <header className="flex flex-col gap-1">
        <h1 className="text-base font-bold">{t("AI", messages)}</h1>
        <p className="text-xs text-muted-foreground">
          {t(
            "AI connectors are instance infrastructure: modules use them and individual users never configure AI. Only administrators see this page.",
            messages,
          )}
        </p>
      </header>

      {data.ok ? (
        <AiConnectorsManager
          connectors={data.connectors}
          locale={locale}
          timeZone={timeZone}
          messages={messages}
        />
      ) : (
        <PanelError
          error={data}
          heading={t("We couldn't load the AI connectors.", messages)}
          retryHref="/panel/settings/ai"
          messages={messages}
        />
      )}
    </div>
  );
}
