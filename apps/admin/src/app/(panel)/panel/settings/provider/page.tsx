import Link from "next/link";
import { t } from "@027apps/i18n/t.js";
import { ProviderConsumptionPanel } from "@/components/provider-consumption-panel";
import { PanelError } from "@/components/panel-error";
import { PanelForbidden } from "@/components/panel-forbidden";
import { calendarDayInTimeZone } from "@/lib/format-date";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { requirePanel } from "@/lib/panel-guard";
import { panelLocale } from "@/lib/panel-locale";
import { loadPanelTimeZone } from "@/lib/panel-settings";
import { loadProviderConsumption } from "@/lib/provider-consumption";

/**
 * The page reads the session and the provider cache while rendering; the
 * layout's opt-out is not inherited, so this segment opts out of the static
 * shell too.
 */
export const instant = false;

export default async function ProviderSettingsPage() {
  const gate = await requirePanel("super_admin");

  const locale = panelLocale(gate.user);
  const messages = await loadPanelMessages(locale);

  // Generic refusal: it never reveals which routes or roles exist.
  if ("denied" in gate) {
    return <PanelForbidden locale={locale} messages={messages} user={gate.user} />;
  }

  const [data, timeZone] = await Promise.all([
    loadProviderConsumption(),
    loadPanelTimeZone(),
  ]);
  const now = new Date();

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
        <span aria-current="page">{t("Provider usage", messages)}</span>
      </nav>

      <header className="flex flex-col gap-1">
        <h1 className="text-base font-bold">{t("Provider usage", messages)}</h1>
        <p className="text-xs text-muted-foreground">
          {t(
            "See what the server consumes and whether live updates are worth keeping on. Only a super admin sees this section.",
            messages,
          )}
        </p>
      </header>

      {data.ok ? (
        <ProviderConsumptionPanel
          view={data.view}
          locale={locale}
          timeZone={timeZone}
          today={calendarDayInTimeZone(now, timeZone)}
          now={now.toISOString()}
          messages={messages}
        />
      ) : (
        <PanelError
          error={data}
          heading={t("We couldn't load provider consumption.", messages)}
          retryHref="/panel/settings/provider"
          messages={messages}
        />
      )}
    </div>
  );
}
