import Link from "next/link";
import { AndroidAppLink } from "@/components/landing/android-app-link";
import { DownloadButton } from "@/components/landing/download-button";
import { AiIcon, ServerIcon } from "@/components/landing/action-icons";
import { GitHubIcon } from "@/components/landing/github-icon";
import { CookieNotice } from "@/components/cookie-notice";
import { ModuleLogo, moduleLogoMarkup, type LandingModuleKey, type ModuleLogoMarkup } from "@/components/landing/module-logo";
import { HeroTabs } from "@/components/landing/hero-tabs";
import { CaptureFigure, ModuleShowcase } from "@/components/landing/module-showcase";
import { LocaleSync } from "@/components/landing/locale-sync";
import { PublicFooter } from "@/components/landing/public-footer";
import { PublicNav } from "@/components/landing/public-nav";
import { landingModules } from "@/lib/landing-content";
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

/** The module's mark for a hero tab, or nothing when its package has no logo. */
function tabLogo(moduleKey: LandingModuleKey): ModuleLogoMarkup | undefined {
  return moduleLogoMarkup(moduleKey) ?? undefined;
}

/** Static landing ported from the approved mockup (docs/mockups/landing). */
export function AppLanding({ locale, version, platform = "desktop" }: AppLandingProps) {
  const t = translator(locale);
  const modules = landingModules(t);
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
              ...modules.flatMap((module) =>
                module.showcase
                  ? [
                      {
                        id: module.heroTabId,
                        label: module.name,
                        logo: tabLogo(module.key),
                        light: module.showcase.hero.light,
                        dark: module.showcase.hero.dark,
                        alt: module.showcase.hero.alt,
                      },
                    ]
                  : [],
              ),
              {
                id: "members",
                label: t("Members"),
                light: "/showcase/admin-people-light.png",
                dark: "/showcase/admin-people-dark.png",
                alt: `027Apps · ${t("Members")}`,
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
            <span className="index">{t("01–07 / WHAT'S INSIDE")}</span>
          </div>
          <p>
            <span className="note-pill">
              <b>●</b>{" "}{t("Five modules today: OweNo, NotNow, Finances, Dates and Papers, plus Routines in development. Categories, members and module management are core.")}</span>
          </p>

          <div className="feature-rows">
            {modules.map((module, index) => (
              <article
                key={module.key}
                className={index % 2 === 1 ? "feature-row flip" : "feature-row"}
              >
                <div className="copy">
                  <p className="eyebrow" style={s("display: flex; align-items: center; gap: 8px")}>
                    <ModuleLogo moduleKey={module.key} size={16} />
                    <strong>{String(module.order).padStart(2, "0")}</strong>{" / "}
                    {module.name.toUpperCase()}
                  </p>
                  <h3>{module.tagline}</h3>
                  <p>{module.description}{" "}</p>
                  <ul className="check-list">
                    {module.features.map((feature) => (
                      <li key={feature}>
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="m3 8.5 3 3 7-7" />
                        </svg>
                        {feature}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="visual">
                  {module.showcase ? (
                    <ModuleShowcase
                      hero={module.showcase.hero}
                      shots={module.showcase.shots}
                    />
                  ) : (
                    <p>
                      <span className="note-pill">
                        <b>●</b>{" "}{t("In development")}
                      </span>
                    </p>
                  )}
                </div>
              </article>
            ))}

            <article className="feature-row flip">
              <div className="copy">
                <p className="eyebrow">
                  <strong>07</strong>{" / "}{t("MEMBERS")}
                </p>
                <h3>{t("A private club, not an open signup.")}</h3>
                <p>{t("The admin invites the first people; each member can bring a few more, with a level and a live quota. Access is a rotating QR or a shareable link.")}{" "}</p>
                <ul className="check-list"><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Levels with a live quota")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Rotating QR or shareable link")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Ask the admin for more seats")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Categories with their own members and permissions")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Modules on and off, with only active ones in the app")}</li></ul>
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
