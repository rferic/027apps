import Link from "next/link";
import { DownloadButton } from "@/components/landing/download-button";
import { PanelIcon, ServerIcon } from "@/components/landing/action-icons";
import { GitHubIcon } from "@/components/landing/github-icon";
import { CookieNotice } from "@/components/cookie-notice";
import { LanguageMenu } from "@/components/landing/language-menu";
import { ModuleLogo } from "@/components/landing/module-logo";
import { LocaleSync } from "@/components/landing/locale-sync";
import { landingHref, translator } from "@/lib/landing/i18n";
import { s } from "@/lib/landing-style";
import type { Locale } from "@027apps/i18n/types.js";

/** Static landing ported from the approved mockup (docs/mockups/landing). */
export function AppLanding({ locale, version }: { locale: Locale; version?: string | null }) {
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
        <nav className="nav">
          <a className="brand lockup" href={landingHref(locale, "app")}>
            <svg
              className="pulse"
              viewBox="0 0 48 26"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline
                points="2,14 9,14 11.5,10 14,14 17,14 18.5,16.5 20.5,1.5 22.5,23 25,14 27,10.5 29.5,14 46,14"
                transform="translate(0,-1)"
              />
            </svg>
            <img
              src="/brand/wordmark-bare-dark.svg"
              alt="027Apps"
              height="22"
            />
          </a>
          <div className="links">
            <a href="#modulos">{t("Modules")}</a>
            <Link href={landingHref(locale, "selfhost")}>{t("Self-host")}</Link>
            <a href="#android">{t("Android")}</a>
          </div>
          <div className="actions">
            <LanguageMenu locale={locale} label={t("Language")} />
            <a
              className="btn ghost icon-btn"
              href="https://github.com/rferic/027apps"
              aria-label="GitHub"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2C6.48 2 2 6.58 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-.87-.01-1.71-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.7 0 0 .84-.28 2.75 1.05a9.4 9.4 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.4.2 2.44.1 2.7.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.81-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.6.69.49A10.02 10.02 0 0 0 22 12.25C22 6.58 17.52 2 12 2Z" />
              </svg>
            </a>
            <Link className="btn primary" href="/panel" prefetch={false}>
              <PanelIcon />{" "}{t("Open panel")}
            </Link>
          </div>
        </nav>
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
            <DownloadButton label={t("Download for Android")} version={version} />
            <a className="btn ghost" href="https://github.com/rferic/027apps">
              <GitHubIcon />{" "}{t("View on GitHub")}{" "}</a>
          </div>
          <p style={s("margin-top: 14px")}>
            <span className="note-pill">
              <b>●</b>{" "}{t("Android app published · the screens are simulated with sample data")}{" "}</span>
          </p>

          <div className="tabs">
            <span className="on">{t("Overview")}</span>
            <span>OweNo</span>
            <span>NotNow</span>
            <span>{t("Categories")}</span>
            <span>{t("Members")}</span>
            <span>{t("Modules")}</span>
          </div>

          <div className="phones">
            <div className="phone lg">
              <div className="notch"></div>
              <div className="screen">
                <div className="ph-head">
                  <span>OweNo</span>
                  <span>ER</span>
                </div>
                <div className="ph-card">
                  <div className="k">{t("Group balance")}</div>
                  <div className="v teal">0,00 €</div>
                </div>
                <div className="ph-card">
                  <div className="k">{t("This month")}</div>
                  <div className="ph-bars">
                    <i style={s("height: 42%")}></i>
                    <i style={s("height: 68%")}></i>
                    <i className="hi" style={s("height: 92%")}></i>
                    <i style={s("height: 50%")}></i>
                    <i style={s("height: 74%")}></i>
                    <i style={s("height: 34%")}></i>
                  </div>
                </div>
                <div className="ph-list">
                  <div className="ph-item">
                    <span className="ph-dot">D</span>
                    <span className="who">{t("Dinner")}</span>
                    <span className="amt neg">−48,00 €</span>
                  </div>
                  <div className="ph-item">
                    <span className="ph-dot">G</span>
                    <span className="who">{t("Groceries")}</span>
                    <span className="amt neg">−62,30 €</span>
                  </div>
                  <div className="ph-item">
                    <span className="ph-dot">A</span>
                    <span className="who">{t("Ana settled")}</span>
                    <span className="amt pos">+32,10 €</span>
                  </div>
                </div>
                <div className="ph-tabs">
                  <b>{t("Activity")}</b>
                  <span>{t("Balances")}</span>
                  <span>{t("Members")}</span>
                  <span>{t("Summary")}</span>
                </div>
              </div>
            </div>
            <div className="phone lg">
              <div className="notch"></div>
              <div className="screen">
                <div className="ph-head">
                  <span>{t("Members")}</span>
                  <span>4</span>
                </div>
                <div className="ph-list">
                  <div className="ph-item">
                    <span className="mini-avatar">ER</span>
                    <span className="who">Eric</span>
                    <span className="amt">super_admin</span>
                  </div>
                  <div className="ph-item">
                    <span className="mini-avatar">MR</span>
                    <span className="who">Marta</span>
                    <span className="amt">admin</span>
                  </div>
                  <div className="ph-item">
                    <span className="mini-avatar">LR</span>
                    <span className="who">Lucas</span>
                    <span className="amt">user</span>
                  </div>
                  <div className="ph-item">
                    <span className="mini-avatar">NR</span>
                    <span className="who">Nora</span>
                    <span className="amt">user</span>
                  </div>
                </div>
                <div className="ph-card" style={s("margin-top: 10px")}>
                  <div className="k">{t("Categories")}</div>
                  <div className="v">3</div>
                </div>
                <div className="ph-tabs">
                  <span>{t("Home")}</span>
                  <span>{t("Categories")}</span>
                  <b>{t("Members")}</b>
                  <span>{t("Modules")}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="section" id="modulos">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display">{t("The app,")}{" "}<br />
              <span className="dim">{t("inside.")}</span>
            </h2>
            <span className="index">{t("01–05 / WHAT'S INSIDE")}</span>
          </div>
          <p>
            <span className="note-pill">
              <b>●</b>{" "}{t("Two modules today: OweNo and NotNow. Categories, members and module management are core.")}</span>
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
                <div className="phone">
                  <div className="notch"></div>
                  <div className="screen">
                    <div className="ph-head">
                      <span>{t("This month")}</span>
                      <span>ER</span>
                    </div>
                    <div className="ph-card">
                      <div className="k">{t("Group balance")}</div>
                      <div className="v teal">0,00 €</div>
                    </div>
                    <div className="ph-card">
                      <div className="k">{t("Food · 62%")}</div>
                      <div className="ph-bars">
                        <i className="hi" style={s("height: 62%")}></i>
                        <i style={s("height: 26%")}></i>
                        <i style={s("height: 18%")}></i>
                        <i style={s("height: 12%")}></i>
                      </div>
                    </div>
                    <div className="ph-list">
                      <div className="ph-item">
                        <span className="ph-dot">D</span>
                        <span className="who">{t("Dinner")}</span>
                        <span className="amt neg">−48,00 €</span>
                      </div>
                      <div className="ph-item">
                        <span className="ph-dot">G</span>
                        <span className="who">{t("Groceries")}</span>
                        <span className="amt neg">−64,20 €</span>
                      </div>
                    </div>
                    <div className="ph-tabs">
                      <b>{t("Activity")}</b>
                      <span>{t("Balances")}</span>
                      <span>{t("Members")}</span>
                      <span>{t("Summary")}</span>
                    </div>
                  </div>
                </div>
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
                <div className="phone">
                  <div className="notch"></div>
                  <div className="screen">
                    <div className="ph-head">
                      <span>NotNow</span>
                      <span>ER</span>
                    </div>
                    <div className="ph-card">
                      <div className="k">{t("Demo family · season 1")}</div>
                      <div className="v teal">{t("Eric 5 power")}</div>
                    </div>
                    <div className="ph-list">
                      <div className="ph-item">
                        <span className="ph-dot">🛒</span>
                        <span className="who">{t("Buy for the week")}</span>
                        <span className="amt">Eric</span>
                      </div>
                      <div className="ph-item">
                        <span className="ph-dot">🧾</span>
                        <span className="who">{t("Pay the community")}</span>
                        <span className="amt">{t("Free")}</span>
                      </div>
                      <div className="ph-item">
                        <span className="ph-dot">💡</span>
                        <span className="who">{t("Change the bulb")}</span>
                        <span className="amt pos">{t("Done")}</span>
                      </div>
                    </div>
                    <div className="ph-tabs">
                      <b>{t("Home")}</b>
                      <span>{t("Categories")}</span>
                      <span>{t("Members")}</span>
                      <span>{t("Modules")}</span>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article className="feature-row">
              <div className="copy">
                <p className="eyebrow">
                  <strong>03</strong>{" / "}{t("CATEGORIES")}
                </p>
                <h3>{t("Every group, with its permissions.")}</h3>
                <p>{t("Home, school, leisure — whatever you need. Each category groups its members and decides what each one sees.")}{" "}</p>
              <ul className="check-list"><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Groups with their own members")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Permissions per category")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Shared budgets")}</li></ul>
              </div>
              <div className="visual">
                <div className="phone">
                  <div className="notch"></div>
                  <div className="screen">
                    <div className="ph-head">
                      <span>{t("Categories")}</span>
                      <span>+</span>
                    </div>
                    <div className="ph-card">
                      <div className="k">{t("Home")}</div>
                      <div className="v">{t("3 members")}</div>
                    </div>
                    <div className="ph-card">
                      <div className="k">{t("School")}</div>
                      <div className="v">{t("2 members")}</div>
                    </div>
                    <div className="ph-card">
                      <div className="k">{t("Leisure")}</div>
                      <div className="v">{t("4 members")}</div>
                    </div>
                    <div className="ph-tabs">
                      <span>{t("Home")}</span>
                      <b>{t("Categories")}</b>
                      <span>{t("Members")}</span>
                      <span>{t("Modules")}</span>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article className="feature-row">
              <div className="copy">
                <p className="eyebrow">
                  <strong>04</strong>{" / "}{t("MEMBERS")}
                </p>
                <h3>{t("A private club, not an open signup.")}</h3>
                <p>{t("The admin invites the first people; each member can bring a few more, with a level and a live quota. Access is a rotating QR or a shareable link.")}{" "}</p>
                <ul className="check-list"><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Levels with a live quota")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Rotating QR or shareable link")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Ask the admin for more seats")}</li></ul>
              </div>
              <div className="visual">
                <div className="phone">
                  <div className="notch"></div>
                  <div className="screen">
                    <div className="ph-head">
                      <span>{t("Members")}</span>
                      <span>4</span>
                    </div>
                    <div className="ph-list">
                      <div className="ph-item">
                        <span className="mini-avatar">ER</span>
                        <span className="who">Eric</span>
                        <span className="amt">super_admin</span>
                      </div>
                      <div className="ph-item">
                        <span className="mini-avatar">MR</span>
                        <span className="who">Marta</span>
                        <span className="amt">admin</span>
                      </div>
                      <div className="ph-item">
                        <span className="mini-avatar">LR</span>
                        <span className="who">Lucas</span>
                        <span className="amt">user</span>
                      </div>
                      <div className="ph-item">
                        <span className="mini-avatar">NR</span>
                        <span className="who">Nora</span>
                        <span className="amt">user</span>
                      </div>
                    </div>
                    <div className="ph-tabs">
                      <span>{t("Home")}</span>
                      <span>{t("Categories")}</span>
                      <b>{t("Members")}</b>
                      <span>{t("Modules")}</span>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article className="feature-row flip">
              <div className="copy">
                <p className="eyebrow">
                  <strong>05</strong>{" / "}{t("MODULES")}
                </p>
                <h3>{t("Turn on only what you use.")}</h3>
                <p>{t("OweNo, categories, API… Modules switch on and off without touching the rest. The app shows only what is active.")}{" "}</p>
              <ul className="check-list"><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Turn modules on and off")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Only active modules in the app")}</li><li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8.5 3 3 7-7" /></svg>{t("Access per member")}</li></ul>
              </div>
              <div className="visual">
                <div className="phone">
                  <div className="notch"></div>
                  <div className="screen">
                    <div className="ph-head">
                      <span>{t("Modules")}</span>
                      <span>4/6</span>
                    </div>
                    <div className="ph-toggle">
                      <span className="who">OweNo</span>
                      <span className="ph-switch on"></span>
                    </div>
                    <div className="ph-toggle">
                      <span className="who">{t("Categories")}</span>
                      <span className="ph-switch on"></span>
                    </div>
                    <div className="ph-toggle">
                      <span className="who">{t("Members")}</span>
                      <span className="ph-switch on"></span>
                    </div>
                    <div className="ph-toggle">
                      <span className="who">API v1</span>
                      <span className="ph-switch"></span>
                    </div>
                    <div className="ph-toggle">
                      <span className="who">{t("Notifications")}</span>
                      <span className="ph-switch"></span>
                    </div>
                    <div className="ph-tabs">
                      <span>{t("Home")}</span>
                      <span>{t("Categories")}</span>
                      <span>{t("Members")}</span>
                      <b>{t("Modules")}</b>
                    </div>
                  </div>
                </div>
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
          <div className="window">
            <div className="bar">
              <i></i>
              <i></i>
              <i></i>
            </div>
            <div
              className="screen"
              style={s("grid-template-columns: 110px 1fr; min-height: 300px")}
            >
              <div className="side" style={s("padding: 10px 8px")}>
                <div className="dot on"></div>
                <div className="dot"></div>
                <div className="dot"></div>
                <div className="dot"></div>
              </div>
              <div className="main" style={s("padding: 14px")}>
                <div className="topbar">
                  <span className="title">{t("Home")}</span>
                  <span className="pill">{t("Everything ready")}</span>
                  <span className="avatar">ER</span>
                </div>
                <div className="kpis">
                  <div className="card">
                    <div className="k">{t("Members")}</div>
                    <div className="v">4</div>
                  </div>
                  <div className="card">
                    <div className="k">{t("Invitations")}</div>
                    <div className="v">1</div>
                  </div>
                </div>
                <div className="card">
                  <div className="k">{t("Active modules")}</div>
                  <div className="v">6</div>
                </div>
              </div>
            </div>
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
              <a className="btn ghost" href="https://github.com/rferic/027apps">
                <GitHubIcon />{" "}{t("Code on GitHub")}{" "}</a>
            </div>
          </div>
          <div className="phone">
            <div className="notch"></div>
            <div className="screen">
              {/* Simulated screen: every visual on the site is drawn, not a
                  capture, so the page keeps one style and one theme. */}
              <div className="ph-head">
                <span>{t("OweNo · Home")}</span>
                <span>ER</span>
              </div>
              <div className="ph-card">
                <div className="k">{t("Balances")}</div>
                <div className="ph-list">
                  <div className="ph-item">
                    <span className="mini-avatar">A</span>
                    <span className="who">{t("Ana")}</span>
                    <span className="amt pos">+32,10 €</span>
                  </div>
                  <div className="ph-item">
                    <span className="mini-avatar">L</span>
                    <span className="who">{t("Luis")}</span>
                    <span className="amt neg">−32,10 €</span>
                  </div>
                </div>
              </div>
              <div className="ph-card">
                <div className="k">{t("This month")}</div>
                <div className="v teal">18,75 €</div>
              </div>
              <div className="ph-tabs">
                <b>{t("Activity")}</b>
                <span>{t("Balances")}</span>
                <span>{t("Members")}</span>
                <span>{t("Summary")}</span>
              </div>
            </div>
          </div>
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
              <p>{t("Download the signed APK from this page and open it on an Android phone. No account is needed to download; to use it you need an invitation from your instance.")}{" "}</p>
            </details>
            <details>
              <summary>{t("In which languages?")}</summary>
              <p>{t("Nine: English, Spanish, Catalan, Galician, Basque, Portuguese, French, Italian and German.")}{" "}</p>
            </details>
          </div>
        </div>
      </section>

      <footer className="wrap footer">
        <div className="row">
          <span className="lockup footer-brand">
            <svg
              className="pulse"
              viewBox="0 0 48 26"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline
                points="2,14 9,14 11.5,10 14,14 17,14 18.5,16.5 20.5,1.5 22.5,23 25,14 27,10.5 29.5,14 46,14"
                transform="translate(0,-1)"
              />
            </svg>
            <img
              src="/brand/wordmark-bare-dark.svg"
              alt="027Apps"
              height="17"
            />
          </span>
          <span>
            <a href="https://github.com/rferic/027apps">GitHub</a> ·{" "}
            <Link href={landingHref(locale, "selfhost")}>{t("Self-host")}</Link> ·{" "}
            <Link href="/panel" prefetch={false}>{t("Open panel")}</Link> ·{" "}
            <Link href="/cookies">{t("Cookies")}</Link> · MIT
          </span>
        </div>
        <div className="row" style={s("margin-top: 14px; opacity: .8")}>
          <span>{t("Your group, your apps, your data.")}</span>
          <span>{t("Made for your family.")}</span>
        </div>
      </footer>
    </div>
  );
}
