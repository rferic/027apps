/**
 * Module cards of the public landing (`/` and `/self-host`). Single source of
 * truth for each module's status, copy, features and real captures; see
 * docs/ai/landing.md. No database and no client JavaScript: the page builds
 * the cards with its translator, so every string goes through `t()` and the
 * nine languages keep working.
 *
 * `scripts/check-landing-content.mjs` fails when a packaged module has no card
 * or when a card uses a string missing from the catalog or any locale.
 */

export type LandingModuleKey =
  | "owe-no"
  | "todo"
  | "finances"
  | "dates"
  | "papers"
  | "routines";

export type LandingModuleStatus = "available" | "in-development" | "planned";

export type LandingSurface = "app" | "panel" | "both";

export type LandingTranslator = (
  text: string,
  params?: Record<string, string | number>,
) => string;

export interface LandingShot {
  light: string;
  dark: string;
  alt: string;
  label: string;
}

export interface LandingShowcase {
  hero: {
    light: string;
    dark: string;
    alt: string;
    caption: string;
  };
  shots: LandingShot[];
}

export interface LandingModule {
  key: LandingModuleKey;
  status: LandingModuleStatus;
  surface: LandingSurface;
  order: number;
  /** Module name, already translated. */
  name: string;
  /** Hero tab id on `/`: NotNow's is `notnow`, not its package key. */
  heroTabId: string;
  tagline: string;
  description: string;
  features: string[];
  /** Real captures; `in-development`/`planned` cards have none. */
  showcase?: LandingShowcase;
  /** One-line summary of the module card on `/self-host`. */
  selfHost: string;
}

/** The module cards in display order, translated for one language. */
export function landingModules(t: LandingTranslator): LandingModule[] {
  return [
    {
      key: "owe-no",
      status: "available",
      surface: "both",
      order: 1,
      name: t("OweNo"),
      heroTabId: "owe-no",
      tagline: t("Shared expenses, clear balances."),
      description: t(
        "For the house, a trip or any shared plan: split each expense, record who paid and settle up without spreadsheets.",
      ),
      features: [
        t("Equal or exact split"),
        t("Settle up and record the payment"),
        t("History, filters and monthly summary"),
        t("Categories and Splitwise import"),
      ],
      showcase: {
        hero: {
          light: "/showcase/owe-no-activity-light.png",
          dark: "/showcase/owe-no-activity-dark.png",
          alt: `${t("OweNo")} · ${t("The group, day by day")}`,
          caption: t("The group, day by day"),
        },
        shots: [
          {
            light: "/showcase/owe-no-groups-light.png",
            dark: "/showcase/owe-no-groups-dark.png",
            alt: `${t("OweNo")} · ${t("Groups")}`,
            label: t("Groups"),
          },
          {
            light: "/showcase/owe-no-balances-light.png",
            dark: "/showcase/owe-no-balances-dark.png",
            alt: `${t("OweNo")} · ${t("Balances")}`,
            label: t("Balances"),
          },
          {
            light: "/showcase/owe-no-settlement-light.png",
            dark: "/showcase/owe-no-settlement-dark.png",
            alt: `${t("OweNo")} · ${t("Settlement")}`,
            label: t("Settlement"),
          },
        ],
      },
      selfHost: t("Shared expenses, balances, settlements and Splitwise import."),
    },
    {
      key: "todo",
      status: "available",
      surface: "both",
      order: 2,
      name: t("NotNow"),
      heroTabId: "notnow",
      tagline: t("Post-its that live in a group."),
      description: t(
        "For the everyday: lists of tasks, somebody takes one, and whoever does it earns power. Plan it, set a deadline or repeat it — not a kanban and not a project manager.",
      ),
      features: [
        t("Free or held: only its holder completes it"),
        t("Ask for a task and the holder answers"),
        t("Plan the day, set a deadline or repeat it"),
        t("Power by season, with ranking and archive"),
      ],
      showcase: {
        hero: {
          light: "/showcase/todo-tasks-light.png",
          dark: "/showcase/todo-tasks-dark.png",
          alt: `${t("NotNow")} · ${t("The list, with everything happening")}`,
          caption: t("The list, with everything happening"),
        },
        shots: [
          {
            light: "/showcase/todo-lists-light.png",
            dark: "/showcase/todo-lists-dark.png",
            alt: `${t("NotNow")} · ${t("Lists")}`,
            label: t("Lists"),
          },
          {
            light: "/showcase/todo-power-light.png",
            dark: "/showcase/todo-power-dark.png",
            alt: `${t("NotNow")} · ${t("Power")}`,
            label: t("Power"),
          },
          {
            light: "/showcase/todo-requests-light.png",
            dark: "/showcase/todo-requests-dark.png",
            alt: `${t("NotNow")} · ${t("Requests")}`,
            label: t("Requests"),
          },
        ],
      },
      selfHost: t("Lists of shared tasks with planning, deadlines, requests and power seasons."),
    },
    {
      key: "finances",
      status: "available",
      surface: "both",
      order: 3,
      name: t("Finances"),
      heroTabId: "finances",
      tagline: t("Know where the money goes."),
      description: t(
        "Shared groups and bank accounts, AI-read CSV, XLSX and PDF statements, and a two-step review kept in memory until you confirm. Nothing from the statement is stored.",
      ),
      features: [
        t("AI interprets CSV, XLSX and PDF statements, with a deterministic parser fallback"),
        t(
          "Two-step in-memory review with statement check, duplicate hiding and explicit confirmation",
        ),
        t("Automatic categories and attributes with confidence, learned rules and variable concepts"),
        t(
          "Reports by category share, 12-month evolution, envelopes, CSV export and monthly budgets with 80 % and 100 % warnings",
        ),
        t(
          "Bulk reclassification, group data reset, panel, Android app, PWA and read-only MCP tools",
        ),
      ],
      showcase: {
        hero: {
          light: "/showcase/finances-budgets-light.png",
          dark: "/showcase/finances-budgets-dark.png",
          alt: `${t("Finances")} · ${t("Monthly budgets")}`,
          caption: t("Monthly budgets"),
        },
        shots: [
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
            light: "/showcase/finances-bank-accounts-light.png",
            dark: "/showcase/finances-bank-accounts-dark.png",
            alt: `${t("Finances")} · ${t("Bank accounts")}`,
            label: t("Bank accounts"),
          },
        ],
      },
      selfHost: t("Shared groups, AI-read statements, rules, reports and monthly budgets."),
    },
    {
      key: "dates",
      status: "available",
      surface: "both",
      order: 4,
      name: t("Dates"),
      heroTabId: "dates",
      tagline: t("Never forget a family date."),
      description: t(
        "The family calendar: birthdays, anniversaries and one-off events with push reminders before they happen. Shared only with the people you add who have access to the module.",
      ),
      features: [
        t("All-day, timed or ranged events with optional yearly recurrence"),
        t("Push reminders hours or days before, once per reminder"),
        t("Any audience member edits, deletes and leaves; the creator manages participants"),
        t("Panel, PWA, Android app, dashboard widgets and MCP tools"),
      ],
      showcase: {
        hero: {
          light: "/showcase/dates-upcoming-light.png",
          dark: "/showcase/dates-upcoming-dark.png",
          alt: `Dates · ${t("Upcoming")}`,
          caption: t("Birthdays, anniversaries and push reminders."),
        },
        shots: [
          {
            light: "/showcase/dates-calendar-light.png",
            dark: "/showcase/dates-calendar-dark.png",
            alt: `Dates · ${t("Calendar")}`,
            label: t("Calendar"),
          },
          {
            light: "/showcase/dates-january-light.png",
            dark: "/showcase/dates-january-dark.png",
            alt: `Dates · ${t("Linked events")}`,
            label: t("Linked events"),
          },
          {
            light: "/showcase/dates-detail-light.png",
            dark: "/showcase/dates-detail-dark.png",
            alt: `Dates · ${t("Event details")}`,
            label: t("Event details"),
          },
        ],
      },
      selfHost: t("Birthdays, anniversaries and events with push reminders and shared access."),
    },
    {
      key: "papers",
      status: "available",
      surface: "both",
      order: 5,
      name: t("Papers"),
      heroTabId: "papers",
      tagline: t("Every paper, and when it expires."),
      description: t(
        "Personal papers and when each one expires: on the panel, PWA, Android app, dashboard widgets and MCP tools.",
      ),
      features: [
        t("Closed catalogue of 10 groups and 39 categories and owner-only access"),
        t("Optional expiry date with 60/30/7-day bands, due-soon list and renewal history"),
        t("Opt-in alerts through Dates; reminders belong to the linked event"),
        t("Photos and PDFs encrypted only on the Android app; panel and PWA keep metadata"),
      ],
      showcase: {
        hero: {
          light: "/showcase/papers-list-light.png",
          dark: "/showcase/papers-list-dark.png",
          alt: `Papers · ${t("Expiring soon")}`,
          caption: t("Every paper, and when it expires."),
        },
        shots: [
          {
            light: "/showcase/papers-categories-light.png",
            dark: "/showcase/papers-categories-dark.png",
            alt: `Papers · ${t("By category")}`,
            label: t("By category"),
          },
          {
            light: "/showcase/papers-detail-light.png",
            dark: "/showcase/papers-detail-dark.png",
            alt: `Papers · ${t("Renewal history")}`,
            label: t("Renewal history"),
          },
          {
            light: "/showcase/papers-expiry-light.png",
            dark: "/showcase/papers-expiry-dark.png",
            alt: `Papers · ${t("Expiry and alerts")}`,
            label: t("Expiry and alerts"),
          },
          {
            light: "/showcase/papers-qr-light.png",
            dark: "/showcase/papers-qr-dark.png",
            alt: `Papers · ${t("Encrypted QR")}`,
            label: t("Encrypted QR"),
          },
        ],
      },
      selfHost: t(
        "Personal papers with closed categories, expiry dates, opt-in alerts and files encrypted only on Android.",
      ),
    },
    {
      key: "routines",
      status: "in-development",
      surface: "both",
      order: 6,
      name: t("Routines"),
      heroTabId: "routines",
      tagline: t("Several times a day, marked together."),
      description: t(
        "Medication, baby care or household chores with several daily times and weekdays, shared marking and history. The Android app sounds an alarm; the web app only sends a push notification.",
      ),
      features: [
        t("Several daily times and weekdays, with start date and optional end date"),
        t("Done or not done for everyone, with personal snooze and dismiss"),
        t("History with audited corrections and who marked each take"),
        t("Android alarm; best-effort push on the web app"),
        t("Panel, PWA, Android app, dashboard widgets and MCP tools"),
      ],
      selfHost: t("Shared routines with several daily times, take history and Android alarms."),
    },
  ];
}
