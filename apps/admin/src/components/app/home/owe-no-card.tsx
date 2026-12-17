import Link from "next/link";
import type { Locale } from "@027apps/i18n/types.js";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import { balanceTone, formatMoney } from "@/lib/app/format";
import type { OweHomeSummary } from "@/lib/app/owe-no";
import type { AppModule, Translator } from "@/lib/app/types";

function Chevron() {
  return (
    <svg
      className="app-widget-chevron"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

/** The module's own icon and tone, or the euro glyph when it ships no icon. */
function OweNoTile({ appModule }: { appModule: AppModule | undefined }) {
  return (
    <span
      className="app-tile app-tile--xs"
      aria-hidden="true"
      style={moduleToneStyle(appModule?.color)}
    >
      {appModule?.iconSvg ? (
        <ModuleGlyph svg={appModule.iconSvg} size={18} />
      ) : appModule ? (
        moduleFallback(appModule)
      ) : (
        "€"
      )}
    </span>
  );
}

/**
 * OweNo on Inicio: the two numbers that matter, the groups that move them and
 * the newest movement, as `OweNoHomeCard` paints them in the app. The card is
 * a server render of the same use cases the group screens read; the browser
 * never fetches `/api/v1`.
 */
export function OweNoCard({
  summary,
  appModule,
  name,
  href,
  addHref,
  locale,
  tr,
}: {
  summary: OweHomeSummary;
  /** The active module, for its packaged icon and branding tone. */
  appModule: AppModule | undefined;
  /** The instance's resolved module name; the factory one is the fallback. */
  name: string;
  href: string;
  addHref: string;
  locale: Locale;
  tr: Translator;
}) {
  // Two currencies with a balance are never one number: each keeps its own.
  const multi = summary.totals.length > 1;
  const main = summary.totals[0];
  return (
    <div className="app-widget app-owe-home">
      <div className="app-widget-head">
        <OweNoTile appModule={appModule} />
        <Link className="app-widget-title app-owe-home-title" href={href}>
          {name}
        </Link>
        <Link className="app-owe-home-add" href={addHref}>
          + {tr("Add")}
        </Link>
        <span className="app-widget-chevron" aria-hidden="true">
          <Chevron />
        </span>
      </div>

      {main ? (
        multi ? (
          <div className="app-owe-home-totals">
            {summary.totals.map((total) => (
              <div key={total.currency} className="app-owe-home-total">
                <span className="app-widget-label">{total.currency}</span>
                <span className={`app-owe-home-value app-balance--${balanceTone(total.netMinor)}`}>
                  {formatMoney(total.netMinor, total.currency, locale)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="app-owe-home-totals">
            <div className="app-owe-home-total">
              <span className="app-widget-label">{tr("Owed to you")}</span>
              <span
                className={`app-owe-home-value app-balance--${
                  main.owedToYouMinor > 0 ? "positive" : "zero"
                }`}
              >
                {formatMoney(main.owedToYouMinor, main.currency, locale)}
              </span>
            </div>
            <div className="app-owe-home-total">
              <span className="app-widget-label">{tr("You owe")}</span>
              <span
                className={`app-owe-home-value app-balance--${
                  main.youOweMinor > 0 ? "negative" : "zero"
                }`}
              >
                {formatMoney(main.youOweMinor, main.currency, locale)}
              </span>
            </div>
          </div>
        )
      ) : null}

      {summary.groups.length === 0 ? (
        <p className="app-widget-detail">{tr("No movements yet.")}</p>
      ) : (
        <ul role="list" className="app-owe-home-groups">
          {summary.groups.slice(0, 3).map((group) => (
            <li key={group.id} className="app-owe-home-group">
              <span className="app-owe-home-group-name">{group.name}</span>
              <span className={`app-balance app-balance--${balanceTone(group.amountMinor)}`}>
                {formatMoney(group.amountMinor, group.currency, locale)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {summary.last ? (
        <p className="app-owe-home-last">
          <span className="app-owe-home-last-text">
            {tr("Latest: {description}", { description: summary.last.description })}
          </span>
          <span className="app-balance">
            {formatMoney(summary.last.amountMinor, summary.last.currency, locale)}
          </span>
        </p>
      ) : null}
    </div>
  );
}
