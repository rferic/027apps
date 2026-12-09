import Link from "next/link";
import { PanelIcon } from "@/components/landing/action-icons";
import { CookieNotice } from "@/components/cookie-notice";
import { GitHubIcon } from "@/components/landing/github-icon";
import { LanguageMenu } from "@/components/landing/language-menu";
import { LocaleSync } from "@/components/landing/locale-sync";
import { landingHref, translator } from "@/lib/landing/i18n";
import { s } from "@/lib/landing-style";
import type { Locale } from "@027apps/i18n/types.js";

interface AiIntegrationProps {
  locale: Locale;
  /**
   * The MCP endpoint of this instance (`https://<host>/mcp`). It comes from the
   * request, so staging shows staging's address and a self-hosted family shows
   * theirs, never production's.
   */
  mcpUrl: string;
}

/**
 * How to connect an assistant, for the people who use the instance: what they
 * can ask, how to add the server in each tested client, what they grant, how to
 * disconnect. API keys stay in the administrators' panel, named at the end and
 * never mixed into this flow.
 */
export function AiIntegration({ locale, mcpUrl }: AiIntegrationProps) {
  const t = translator(locale);

  /** What a family actually types, and the answer it comes from. */
  const examples = [
    t("What tasks do I have pending?"),
    t("Note down a €20 dinner and split it with Alex."),
    t("How much does Alex owe me?"),
  ];

  /** The four clients tested on each release; the address is the same for all. */
  const clients = [
    {
      name: "Claude",
      steps: t(
        "Settings → Connectors → Add custom connector → paste the URL → Connect → sign in to 027apps → Approve.",
      ),
    },
    {
      name: "ChatGPT",
      steps: t("Settings → Connectors → Developer mode → Create → paste the URL → OAuth."),
    },
    {
      name: "Gemini CLI",
      steps: t("Add the server with the URL and answer OAuth when it asks."),
    },
    {
      name: "OpenCode",
      steps: t("Add the remote server with the URL; the sign-in opens in the browser."),
    },
  ];

  const faq = [
    {
      question: t("Can my assistant do more than I can?"),
      answer: t(
        "No. It acts with your account and your permissions: it cannot open a module you lack, change a role or grant itself access.",
      ),
    },
    {
      question: t("Where does my data go?"),
      answer: t(
        "Only where the assistant asks: it queries your instance and receives the answer. 027apps has no servers in between and no analytics.",
      ),
    },
    {
      question: t("Does connecting cost anything?"),
      answer: t("027apps charges nothing. You pay for the assistant's own subscription."),
    },
    {
      question: t("How do I stop it?"),
      answer: t(
        "Revoke it in Settings → Connections. Its next request answers that the access was revoked.",
      ),
    },
    {
      question: t("Can I connect more than one?"),
      answer: t("Yes. Each one gets its own approval, and you revoke them one by one."),
    },
    {
      question: t("What if my client is not on the list?"),
      answer: t(
        "Any client with MCP and OAuth 2.1 works. These four are the ones we check on each release.",
      ),
    },
  ];

  return (
    <div className="lp dark v2">
      <LocaleSync locale={locale} />
      <CookieNotice
        title={t("Cookies")}
        message={t("We only use necessary cookies for the session and preference cookies for language and theme. No analytics or advertising.")}
        policyLabel={t("Cookie policy")}
        dismissLabel={t("Got it")}
      />
      <div className="wrap">
        <nav className="nav">
          <Link className="brand lockup" href={landingHref(locale, "app")}>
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
            <img src="/brand/wordmark-bare-dark.svg" alt="027Apps" height="22" />
          </Link>
          <div className="links">
            <Link href={landingHref(locale, "app")}>{t("Family app")}</Link>
            <Link href={landingHref(locale, "selfhost")}>{t("Self-host")}</Link>
            <Link href={landingHref(locale, "ai")}>{t("AI integration")}</Link>
          </div>
          <div className="actions">
            <LanguageMenu locale={locale} label={t("Language")} />
            <a
              className="btn ghost icon-btn"
              href="https://github.com/rferic/027apps"
              aria-label="GitHub"
            >
              <GitHubIcon />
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
            <b style={s("color: #1cc29f")}>●</b>{" "}{t("OAuth · no keys · nine languages")}{" "}</span>
          <h1>
            {t("Connect your")}{" "}
            <br />
            <span style={s("color: #1cc29f")}>{t("AI assistant.")}</span>
          </h1>
          <p className="lead">
            {t("Ask your assistant about your family's tasks and expenses, and let it note things down. It signs in with your own account, and you decide what it can read or change.")}{" "}
          </p>
        </div>
      </header>

      <section className="section" id="puedes">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display">
              {t("What you can do")}{" "}
              <br />
              <span className="dim">{t("with your assistant.")}</span>
            </h2>
            <span className="index">{t("01 / WHAT YOU CAN DO")}</span>
          </div>
          <div className="grid-3">
            {examples.map((example) => (
              <article className="module" key={example}>
                <div className="ico">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 5.5h16v11H9l-5 3.5v-14Z" />
                  </svg>
                </div>
                <p style={s("margin: 0; color: var(--ink); font-size: 13px")}>“{example}”</p>
              </article>
            ))}
          </div>
          <p style={s("margin-top: 20px")}>
            <span className="note-pill">
              <b>●</b>{" "}
              {t(
                "Answers come from the data you already keep in 027apps, and it only sees what you can see.",
              )}
            </span>
          </p>
        </div>
      </section>

      <section className="section" id="necesitas">
        <div className="wrap split">
          <div>
            <p className="eyebrow">
              <strong>02</strong>
              {" / "}
              {t("WHAT YOU NEED")}
            </p>
            <h2 className="display" style={s("margin-top: 16px")}>
              {t("Two things,")}{" "}
              <br />
              <span className="dim">{t("nothing else.")}</span>
            </h2>
            <ul className="check-list">
              <li>
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="m3 8.5 3 3 7-7" />
                </svg>
                {t("Your 027apps account, with access to the modules you want to use.")}{" "}
              </li>
              <li>
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="m3 8.5 3 3 7-7" />
                </svg>
                {t("A client that speaks MCP: Claude, ChatGPT, Gemini CLI, OpenCode or any other.")}{" "}
              </li>
            </ul>
          </div>
          <div className="panel">
            <p className="eyebrow" style={s("margin: 0 0 10px")}>
              {t("The address of your instance")}
            </p>
            <code style={s("display: block; font-size: 13px; color: #1cc29f; word-break: break-all")}>
              {mcpUrl}
            </code>
            <p className="small" style={s("margin: 10px 0 0")}>
              {t("Same address for every client. Each module also answers on /mcp/<module>.")}
            </p>
          </div>
        </div>
      </section>

      <section className="section" id="conectar">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display">
              {t("Connect.")}{" "}
              <br />
              <span className="dim">{t("Sign in and approve.")}</span>
            </h2>
            <span className="index">{t("03 / CONNECT")}</span>
          </div>
          <p className="lead" style={s("font-size: 15px; max-width: 720px")}>
            {t("Paste the address of your instance, sign in with 027apps and approve what it asks for. There is no key to copy.")}{" "}
          </p>
          <div className="steps">
            {clients.map((client, index) => (
              <div className="step" key={client.name}>
                <b>{index + 1}</b>
                <h3>{client.name}</h3>
                <p>{client.steps}</p>
              </div>
            ))}
          </div>
          <p style={s("margin-top: 20px")}>
            <span className="note-pill">
              <b>●</b>{" "}
              {t(
                "Something not on the list? Any client with MCP and OAuth 2.1 works; these four are the ones we test.",
              )}
            </span>
          </p>
        </div>
      </section>

      <section className="section" id="permisos">
        <div className="wrap split">
          <div>
            <p className="eyebrow">
              <strong>04</strong>
              {" / "}
              {t("WHAT YOU GRANT")}
            </p>
            <h2 className="display" style={s("margin-top: 16px")}>
              {t("Read,")}{" "}
              <br />
              <span className="dim">{t("or read and write.")}</span>
            </h2>
            <p className="lead" style={s("font-size: 15px")}>
              {t(
                "Each module shows its scope on the approval screen: read to consult, or read and write to also add and change. A read-only approval cannot write, even if the client asks.",
              )}{" "}
            </p>
          </div>
          <div className="panel">
            <div className="line">
              <span>{t("Read")}</span>
              <strong>{t("Consult tasks, expenses, balances and people.")}</strong>
            </div>
            <div className="line">
              <span>{t("Read and write")}</span>
              <strong>{t("Also add and change what the module allows you.")}</strong>
            </div>
            <p className="small" style={s("margin: 12px 0 0")}>
              {t(
                "The instance can set a lower ceiling: if a module is exposed as read-only for assistants, no approval makes it writable.",
              )}
            </p>
          </div>
        </div>
      </section>

      <section className="section" id="desconectar">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display">
              {t("Disconnect")}{" "}
              <br />
              <span className="dim">{t("whenever you want.")}</span>
            </h2>
            <span className="index">{t("05 / DISCONNECT")}</span>
          </div>
          <div className="grid-3">
            <article className="module">
              <h3>{t("Settings → Connections")}</h3>
              <p>{t("Lists the assistants connected to your account. Revoke the one you no longer use.")}</p>
            </article>
            <article className="module">
              <h3>{t("Support → Integrate with AI")}</h3>
              <p>{t("The same page, also reachable from Support in the app.")}</p>
            </article>
            <article className="module">
              <h3>{t("At once")}</h3>
              <p>{t("Revoking cuts its access immediately. It can ask again, and you approve again.")}</p>
            </article>
          </div>
        </div>
      </section>

      <section className="section" id="seguridad">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display">
              {t("Security")}{" "}
              <br />
              <span className="dim">{t("by default.")}</span>
            </h2>
            <span className="index">{t("06 / SECURITY")}</span>
          </div>
          <ul className="check-list" style={s("max-width: 780px")}>
            <li>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="m3 8.5 3 3 7-7" />
              </svg>
              {t("Your assistant acts as you: it never sees more than you do and cannot change a permission.")}{" "}
            </li>
            <li>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="m3 8.5 3 3 7-7" />
              </svg>
              {t("You revoke whenever you want, and the access stops working immediately.")}{" "}
            </li>
            <li>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="m3 8.5 3 3 7-7" />
              </svg>
              {t("027apps sends nothing to the assistant by itself: it only answers what it asks for.")}{" "}
            </li>
          </ul>
        </div>
      </section>

      <section className="section" id="faq">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display">
              {t("Questions")}{" "}
              <br />
              <span className="dim">{t("frequently asked.")}</span>
            </h2>
            <span className="index">{t("07 / FAQ")}</span>
          </div>
          <div className="faq">
            {faq.map((item, index) => (
              <details key={item.question} open={index === 0}>
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="administradores">
        <div className="wrap">
          <div className="panel">
            <p className="eyebrow" style={s("margin: 0 0 8px")}>
              {t("For administrators")}
            </p>
            <p className="small" style={s("margin: 0 0 12px")}>
              {t(
                "Users connect with OAuth and no key. The instance owns the next level: API keys, module exposure and optional tools live in the panel.",
              )}{" "}
            </p>
            <Link className="btn ghost" href="/panel/keys" prefetch={false}>
              {t("Open API keys")}
            </Link>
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
            <img src="/brand/wordmark-bare-dark.svg" alt="027Apps" height="17" />
          </span>
          <span>
            <a href="https://github.com/rferic/027apps">GitHub</a> ·{" "}
            <Link href={landingHref(locale, "selfhost")}>{t("Self-host")}</Link> ·{" "}
            <Link href={landingHref(locale, "app")}>{t("App")}</Link> ·{" "}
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
