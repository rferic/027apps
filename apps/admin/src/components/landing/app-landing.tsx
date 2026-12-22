import Link from "next/link";
import { AndroidAppLink } from "@/components/landing/android-app-link";
import { DownloadButton } from "@/components/landing/download-button";
import { AiIcon, ServerIcon } from "@/components/landing/action-icons";
import { GitHubIcon } from "@/components/landing/github-icon";
import { CookieNotice } from "@/components/cookie-notice";
import { ModuleLogo, moduleLogoMarkup } from "@/components/landing/module-logo";
import { HeroTabs } from "@/components/landing/hero-tabs";
import { CaptureFigure, ModuleShowcase } from "@/components/landing/module-showcase";
import { LocaleSync } from "@/components/landing/locale-sync";
import { PublicFooter } from "@/components/landing/public-footer";
import { PublicNav } from "@/components/landing/public-nav";
import { landingHref, translator } from "@/lib/landing/i18n";
import { s } from "@/lib/landing-style";
import type { Locale } from "@027apps/i18n/types.js";

interface AppLandingProps {
  locale: Locale;
  version?: string | null;
  /**
   * The public site is the same on every platform; only the call to action
   * changes. Android installs the native app (APK + deep link), iOS opens
   * `/app` to install the web client, desktop offers the Android app.
   */
  platform?: "android" | "ios" | "desktop";
}

/** Static landing ported from the approved mockup (docs/mockups/landing). */
export function AppLanding({ locale, version, platform = "desktop" }: AppLandingProps) {
  const t = translator(locale);
  return (
    <div className="lp dark v2 app-landing">
      <LocaleSync locale={locale} />
      <CookieNotice
        title={t("Cookies")}
        message={t("We only use necessary cookies for the session and preference cookies for language and theme. No analytics or advertising.")}
        policyLabel={t("Cookie policy")}
        dismissLabel={t("Got it")}
      />
      <div className="wrap">
        <PublicNav locale={locale} active="app" />
      </div>

      <header className="center-hero">
        <div className="hero-glow"></div>
        <div className="wrap" style={s("position: relative")}>
          <span
            className="badge"
            style={s(
              "display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--border); border-radius: 999px; padding: 5px 12px; font-size: 11px; color: var(--muted)",
            )}
          >
            <b style={s("color: #1cc29f")}>●</b>{" "}{t("MIT · Self-hostable · 9 languages")}{" "}</span>
          <h1>{t("The app for")}{" "}<br />
            <span style={s("color: #1cc29f")}>{t("your family.")}</span>
          </h1>
          <p className="lead">{t("Shared expenses, balances and settlements on your phone. One instance you own, without ads or a closed platform.")}{" "}</p>
          <div className="hero-actions">
            {platform === "ios" ? (
              // Safari has no install prompt and `/` has no manifest: the app
              // is installed from `/app`, so that is the primary action.
              <Link className="btn primary" href="/app" prefetch={false}>
                {t("Open /app and install it")}
              </Link>
            ) : (
              <>
                <DownloadButton label={t("Download for Android")} version={version} />
                {platform === "android" ? (
                  <AndroidAppLink className="btn ghost">{t("Open the app")}</AndroidAppLink>
                ) : null}
              </>
            )}
            <a className="btn ghost" href="https://github.com/rferic/027apps">
              <GitHubIcon />{" "}{t("View on GitHub")}{" "}</a>
          </div>
          {platform === "ios" ? (
            <p className="sub" style={s("margin-top: 14px")}>
              {t("In Safari, open /app first, then choose Share → Add to Home Screen. Installing from this page only adds a shortcut to the site, not the app.")}
            </p>
          ) : null}
          <p style={s("margin-top: 14px")}>
            <span className="note-pill">
              <b>●</b>{" "}{t("Real captures of the app, with sample data.")}{" "}</span>
          </p>

          <HeroTabs
            label={t("App screens")}
            tabs={[
              {
                id: "overview",
                label: t("Overview"),
                light: "/showcase/home-light.png",
                dark: "/showcase/home-dark.png",
                alt: `027Apps · ${t("Home")}`,
              },
              {
                id: "owe-no",
                label: "OweNo",
                logo: moduleLogoMarkup("owe-no") ?? undefined,
                light: "/showcase/owe-no-activity-light.png",
                dark: "/showcase/owe-no-activity-dark.png",
                alt: `OweNo · ${t("The group, day by day")}`,
              },
              {
                id: "notnow",
                label: t("NotNow"),
                logo: moduleLogoMarkup("todo") ?? undefined,
                light: "/showcase/todo-tasks-light.png",
                dark: "/showcase/todo-tasks-dark.png",
                alt: `NotNow · ${t("The list, with everything happening")}`,
              },
              {
                id: "finances",
                label: t("Finances"),
                logo: moduleLogoMarkup("finances") ?? undefined,
                light: "/showcase/finances-overview-light.png",
                dark: "/showcase/finances-overview-dark.png",
                alt: `${t("Finances")} · ${t("Groups, bank accounts and budgets")}`,
              },
              {
                id: "categories",
                label: t("Categories"),
                light: "/showcase/admin-categories-light.png",
                dark: "/showcase/admin-categories-dark.png",
                alt: `027Apps · ${t("Categories")}`,
              },
              {
                id: "members",
                label: t("Members"),
                light: "/showcase/admin-people-light.png",
                dark: "/showcase/admin-people-dark.png",
                alt: `027Apps · ${t("Members")}`,
              },
              {
                id: "modules",
                label: t("Modules"),
                light: "/showcase/admin-modules-light.png",
                dark: "/showcase/admin-modules-dark.png",
                alt: `027Apps · ${t("Modules")}`,
              },
            ]}
          />
        </div>
      </header>

      <section className="section" id="modulos">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display">{t("The app,")}{" "}<br />
              <span className="dim">{t("inside.")}</span>
            </h2>
            <span className="index">{t("01–08 / WHAT'S INSIDE")}</span>
          </div>
          <p>
            <span className="note-pill">
              <b>●</b>{" "}{t("Five modules today: OweNo, NotNow, Finances, Dates and Papers. Categories, members and module management are core.")}</span>
          </p>

          <div className="feature-rows">
            <article className="feature-row">
              <div className="copy">
                <p className="eyebrow" style={s("display: flex; align-items: center; gap: 8px")}>
                  <ModuleLogo moduleKey="owe-no" size={16} />
                  <strong>01</strong>{" / "}OWENO
                </p>
                <h3>{t("Shared expenses, clear balances.")}</h3>
                <p>{t("For the house, a trip or any shared plan: split each expense, record who paid and settle up without spreadsheets.")}{" "}</p>
              <ul className="check-list"><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Equal or exact split")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Settle up and record the payment")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("History, filters and monthly summary")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Categories and Splitwise import")}</li></ul>
              </div>
              <div className="visual">
                <ModuleShowcase
                  hero={{
                    light: "/showcase/owe-no-activity-light.png",
                    dark: "/showcase/owe-no-activity-dark.png",
                    alt: `OweNo · ${t("The group, day by day")}`,
                    caption: t("The group, day by day"),
                  }}
                  shots={[
                    {
                      light: "/showcase/owe-no-groups-light.png",
                      dark: "/showcase/owe-no-groups-dark.png",
                      alt: `OweNo · ${t("Groups")}`,
                      label: t("Groups"),
                    },
                    {
                      light: "/showcase/owe-no-balances-light.png",
                      dark: "/showcase/owe-no-balances-dark.png",
                      alt: `OweNo · ${t("Balances")}`,
                      label: t("Balances"),
                    },
                    {
                      light: "/showcase/owe-no-settlement-light.png",
                      dark: "/showcase/owe-no-settlement-dark.png",
                      alt: `OweNo · ${t("Settlement")}`,
                      label: t("Settlement"),
                    },
                  ]}
                />
              </div>
            </article>


            <article className="feature-row flip">
              <div className="copy">
                <p className="eyebrow" style={s("display: flex; align-items: center; gap: 8px")}>
                  <ModuleLogo moduleKey="todo" size={16} />
                  <strong>02</strong>{" / "}NOTNOW
                </p>
                <h3>{t("Post-its that live in a group.")}</h3>
                <p>{t("For the everyday: lists of tasks, somebody takes one, and whoever does it earns power. Plan it, set a deadline or repeat it — not a kanban and not a project manager.")}</p>
                <ul className="check-list"><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Free or held: only its holder completes it")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Ask for a task and the holder answers")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Plan the day, set a deadline or repeat it")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Power by season, with ranking and archive")}</li></ul>
              </div>
              <div className="visual">
                <ModuleShowcase
                  hero={{
                    light: "/showcase/todo-tasks-light.png",
                    dark: "/showcase/todo-tasks-dark.png",
                    alt: `NotNow · ${t("The list, with everything happening")}`,
                    caption: t("The list, with everything happening"),
                  }}
                  shots={[
                    {
                      light: "/showcase/todo-lists-light.png",
                      dark: "/showcase/todo-lists-dark.png",
                      alt: `NotNow · ${t("Lists")}`,
                      label: t("Lists"),
                    },
                    {
                      light: "/showcase/todo-power-light.png",
                      dark: "/showcase/todo-power-dark.png",
                      alt: `NotNow · ${t("Power")}`,
                      label: t("Power"),
                    },
                    {
                      light: "/showcase/todo-requests-light.png",
                      dark: "/showcase/todo-requests-dark.png",
                      alt: `NotNow · ${t("Requests")}`,
                      label: t("Requests"),
                    },
                  ]}
                />
              </div>
            </article>

            <article className="feature-row">
              <div className="copy">
                <p className="eyebrow" style={s("display: flex; align-items: center; gap: 8px")}>
                  <ModuleLogo moduleKey="finances" size={16} />
                  <strong>03</strong>{" / "}{t("Finances").toUpperCase()}
                </p>
                <h3>{t("Know where the money goes.")}</h3>
                <p>{t("Shared groups and bank accounts, AI-read CSV, XLSX and PDF statements, and a two-step review kept in memory until you confirm. Nothing from the statement is stored.")}</p>
                <ul className="check-list">
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("AI interprets CSV, XLSX and PDF statements, with a deterministic parser fallback")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Two-step in-memory review with statement check, duplicate hiding and explicit confirmation")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Automatic categories and attributes with confidence, learned rules and variable concepts")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Reports by category share, 12-month evolution, envelopes, CSV export and monthly budgets with 80 % and 100 % warnings")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Bulk reclassification, group data reset, panel, Android app, PWA and read-only MCP tools")}</li>
                </ul>
              </div>
              <div className="visual">
                <ModuleShowcase
                  hero={{
                    light: "/showcase/finances-overview-light.png",
                    dark: "/showcase/finances-overview-dark.png",
                    alt: `${t("Finances")} · ${t("Groups, bank accounts and budgets")}`,
                    caption: t("Groups, bank accounts and budgets"),
                  }}
                  shots={[
                    {
                      light: "/showcase/finances-report-light.png",
                      dark: "/showcase/finances-report-dark.png",
                      alt: `${t("Finances")} · ${t("Report")}`,
                      label: t("Report"),
                    },
                    {
                      light: "/showcase/finances-movements-light.png",
                      dark: "/showcase/finances-movements-dark.png",
                      alt: `${t("Finances")} · ${t("Movements")}`,
                      label: t("Movements"),
                    },
                    {
                      light: "/showcase/finances-review-light.png",
                      dark: "/showcase/finances-review-dark.png",
                      alt: `${t("Finances")} · ${t("Import review")}`,
                      label: t("Import review"),
                    },
                  ]}
                />
              </div>
            </article>

            <article className="feature-row flip">
              <div className="copy">
                <p className="eyebrow" style={s("display: flex; align-items: center; gap: 8px")}>
                  <ModuleLogo moduleKey="dates" size={16} />
                  <strong>04</strong>{" / "}{t("Dates").toUpperCase()}
                </p>
                <h3>{t("Never forget a family date.")}</h3>
                <p>{t("The family calendar: birthdays, anniversaries and one-off events with push reminders before they happen. Shared only with the people you add who have access to the module.")}</p>
                <ul className="check-list">
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("All-day, timed or ranged events with optional yearly recurrence")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Push reminders hours or days before, once per reminder")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Any audience member edits, deletes and leaves; the creator manages participants")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Panel, PWA, Android app, dashboard widgets and MCP tools")}</li>
                </ul>
              </div>
              <div className="visual">
                <div
                  style={s(
                    "display: flex; flex-direction: column; align-items: center; gap: 14px; width: 100%; max-width: 340px; padding: 30px 24px; border: 1px solid var(--border); border-radius: 28px; background: var(--surface); box-shadow: 0 26px 60px -28px rgba(0, 0, 0, 0.65); text-align: center",
                  )}
                >
                  <ModuleLogo moduleKey="dates" size={72} />
                  <strong style={s("font-size: 14px; letter-spacing: -0.01em")}>{t("Dates")}</strong>
                  <span style={s("font-size: 11px; color: var(--muted)")}>{t("Birthdays, anniversaries and push reminders.")}</span>
                </div>
              </div>
            </article>

            <article className="feature-row">
              <div className="copy">
                <p className="eyebrow" style={s("display: flex; align-items: center; gap: 8px")}>
                  <ModuleLogo moduleKey="papers" size={16} />
                  <strong>05</strong>{" / "}{t("Papers").toUpperCase()}
                </p>
                <h3>{t("Every paper, and when it expires.")}</h3>
                <p>{t("Personal papers, their holders and when each one expires: on the panel, PWA, Android app, dashboard widgets and MCP tools.")}</p>
                <ul className="check-list">
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Closed catalogue of 10 groups and 38 categories, holders and owner-only access")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Optional expiry date with 60/30/7-day bands, due-soon list and renewal history")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Opt-in alerts through Dates; reminders belong to the linked event")}</li>
                  <li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Photos and PDFs encrypted only on the Android app; panel and PWA keep metadata")}</li>
                </ul>
              </div>
              <div className="visual">
                <div
                  style={s(
                    "display: flex; flex-direction: column; align-items: center; gap: 14px; width: 100%; max-width: 340px; padding: 30px 24px; border: 1px solid var(--border); border-radius: 28px; background: var(--surface); box-shadow: 0 26px 60px -28px rgba(0, 0, 0, 0.65); text-align: center",
                  )}
                >
                  <ModuleLogo moduleKey="papers" size={72} />
                  <strong style={s("font-size: 14px; letter-spacing: -0.01em")}>{t("Papers")}</strong>
                  <span style={s("font-size: 11px; color: var(--muted)")}>{t("Personal papers, their holders and when each one expires.")}</span>
                </div>
              </div>
            </article>

            <article className="feature-row flip">
              <div className="copy">
                <p className="eyebrow">
                  <strong>06</strong>{" / "}{t("CATEGORIES")}
                </p>
                <h3>{t("Every group, with its permissions.")}</h3>
                <p>{t("Home, school, leisure — whatever you need. Each category groups its members and decides what each one sees.")}{" "}</p>
              <ul className="check-list"><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Groups with their own members")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Permissions per category")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Shared budgets")}</li></ul>
              </div>
              <div className="visual">
                <CaptureFigure
                  shot={{
                    light: "/showcase/admin-categories-light.png",
                    dark: "/showcase/admin-categories-dark.png",
                    alt: `027Apps · ${t("Categories")}`,
                    label: t("Categories"),
                  }}
                />
              </div>
            </article>

            <article className="feature-row">
              <div className="copy">
                <p className="eyebrow">
                  <strong>07</strong>{" / "}{t("MEMBERS")}
                </p>
                <h3>{t("A private club, not an open signup.")}</h3>
                <p>{t("The admin invites the first people; each member can bring a few more, with a level and a live quota. Access is a rotating QR or a shareable link.")}{" "}</p>
                <ul className="check-list"><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Levels with a live quota")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Rotating QR or shareable link")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Ask the admin for more seats")}</li></ul>
              </div>
              <div className="visual">
                <CaptureFigure
                  shot={{
                    light: "/showcase/admin-people-light.png",
                    dark: "/showcase/admin-people-dark.png",
                    alt: `027Apps · ${t("Members")}`,
                    label: t("Members"),
                  }}
                />
              </div>
            </article>

            <article className="feature-row flip">
              <div className="copy">
                <p className="eyebrow">
                  <strong>08</strong>{" / "}{t("MODULES")}
                </p>
                <h3>{t("Turn on only what you use.")}</h3>
                <p>{t("OweNo, NotNow, Finances, Dates, Papers, categories, API… Modules switch on and off without touching the rest. The app shows only what is active.")}{" "}</p>
              <ul className="check-list"><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Turn modules on and off")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Only active modules in the app")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Access per member")}</li></ul>
              </div>
              <div className="visual">
                <CaptureFigure
                  shot={{
                    light: "/showcase/admin-modules-light.png",
                    dark: "/showcase/admin-modules-dark.png",
                    alt: `027Apps · ${t("Modules")}`,
                    label: t("Modules"),
                  }}
                />
              </div>
            </article>
          </div>
          <p style={s("margin-top: 44px")}>
            <span className="note-pill">
              <b>●</b>{" "}{t("Notifications reach the phone like any other app: the amount only shows when the eye is open.")}{" "}</span>
          </p>
        </div>
      </section>

      <section className="section" id="panel">
        <div className="wrap split">
          <div>
            <p className="eyebrow">
              <strong>05</strong>{" / "}{t("THE PANEL")}
            </p>
            <h2 className="display" style={s("margin-top: 16px")}>{t("The desktop")}{" "}<br />
              <span className="dim">{t("side.")}</span>
            </h2>
            <p className="lead" style={s("font-size: 16px")}>{t("Members, invitations, categories, modules, API keys and settings, plus each module's own administration. The panel lives in the browser, and the Android app carries the same administration in its own section.")}{" "}</p>
            <div className="hero-actions">
              <Link className="btn primary" href={landingHref(locale, "selfhost")}>
                <ServerIcon />{" "}{t("Self-host the project")}{" "}
              </Link>
              <a className="btn ghost" href="https://github.com/rferic/027apps">
                <GitHubIcon />{" "}{t("View on GitHub")}{" "}</a>
            </div>
          </div>
          <CaptureFigure
            className="is-panel"
            shot={{
              light: "/showcase/panel-members-light.png",
              dark: "/showcase/panel-members-dark.png",
              alt: `027Apps · ${t("Members")}`,
            }}
          />
        </div>
        <div className="wrap" style={s("margin-top: 44px")}>
          <div className="cta-band">
            <div style={s("display: flex; align-items: center; gap: 14px; min-width: 0")}>
              <span
                style={s(
                  "display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; flex: none; border: 1px solid var(--border); border-radius: 10px; color: #1cc29f",
                )}
              >
                <AiIcon />
              </span>
              <div>
                <h3>{t("AI integration")}</h3>
                <p>{t("Connect Claude, ChatGPT, Gemini, OpenCode or Cursor to your instance with OAuth, no keys.")}</p>
              </div>
            </div>
            <Link className="btn primary" href={landingHref(locale, "ai")}>
              {t("Connect an assistant →")}
            </Link>
          </div>
        </div>
      </section>

      <section className="section" id="android">
        <div className="wrap android-close">
          <div>
            <p className="eyebrow">
              <strong>08</strong>{" / "}{t("ANDROID")}
            </p>
            <h2 className="display" style={s("margin-top: 16px")}>{t("The same app,")}{" "}<br />
              <span className="dim">{t("in your pocket.")}</span>
            </h2>
            <p className="lead" style={s("font-size: 16px")}>{t("Available on Android. Download the signed APK from this page; it installs without an account.")}{" "}</p>
            <div className="hero-actions">
              <DownloadButton label={t("Download for Android")} version={version} />
              {platform === "android" ? (
                <AndroidAppLink className="btn ghost">{t("Open the app")}</AndroidAppLink>
              ) : null}
              <a className="btn ghost" href="https://github.com/rferic/027apps">
                <GitHubIcon />{" "}{t("Code on GitHub")}{" "}</a>
            </div>
            {platform === "android" ? (
              <p className="sub">{t("If nothing opens, download the APK below.")}</p>
            ) : null}
          </div>
          <CaptureFigure
            shot={{
              light: "/showcase/todo-tasks-light.png",
              dark: "/showcase/todo-tasks-dark.png",
              alt: `NotNow · ${t("The list, with everything happening")}`,
            }}
          />
        </div>
      </section>

      <section className="section" id="iphone">
        <div className="wrap android-close">
          <div>
            <p className="eyebrow">
              <strong>09</strong>{" / "}IPHONE
            </p>
            <h2 className="display" style={s("margin-top: 16px")}>{t("The same app,")}{" "}<br />
              <span className="dim">{t("on your iPhone.")}</span>
            </h2>
            <p className="lead" style={s("font-size: 16px")}>{t("Opens the web app. Add it to your home screen to use it like an app.")}</p>
            <div className="hero-actions">
              <Link className="btn primary" href="/app" prefetch={false}>
                {t("Open the web app")}
              </Link>
            </div>
            <p className="sub">{t("In Safari, open /app first, then choose Share → Add to Home Screen. Installing from this page only adds a shortcut to the site, not the app.")}</p>
          </div>
          <CaptureFigure
            shot={{
              light: "/showcase/home-light.png",
              dark: "/showcase/home-dark.png",
              alt: `027Apps · ${t("Home")}`,
            }}
          />
        </div>
      </section>

      <section className="section" id="faq">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display">{t("Questions")}{" "}<br />
              <span className="dim">{t("frequently asked.")}</span>
            </h2>
            <span className="index">{t("07 / FAQ")}</span>
          </div>
          <div className="faq">
            <details open>
              <summary>{t("How much does it cost?")}</summary>
              <p>{t("027Apps is MIT and self-hosted: no subscription. You pay for your hosting (the Vercel and Supabase free tiers are enough for a family).")}{" "}</p>
            </details>
            <details>
              <summary>{t("Where is my data?")}</summary>
              <p>{t("In your instance: your Supabase project and your domain. No ads, no profiles, no server of ours in between.")}{" "}</p>
            </details>
            <details>
              <summary>{t("How do I join?")}</summary>
              <p>{t("With an invitation from the admin. The link opens the app, you choose a password and you are in; there is no public signup.")}{" "}</p>
            </details>
            <details>
              <summary>{t("How do I install the app?")}</summary>
              <p>{t("On Android, download the signed APK from this page and open it on the phone. On iPhone, open /app in Safari, choose Share and then Add to Home Screen: it installs like an app, without an App Store. Either way you need an invitation from your instance.")}{" "}</p>
            </details>
            <details>
              <summary>{t("In which languages?")}</summary>
              <p>{t("Nine: English, Spanish, Catalan, Galician, Basque, Portuguese, French, Italian and German.")}{" "}</p>
            </details>
          </div>
        </div>
      </section>

      <PublicFooter locale={locale} />
    </div>
  );
}
