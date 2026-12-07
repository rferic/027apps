"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type AppTab = "home" | "modules" | "settings";

export interface AppTabLabels {
  navigation: string;
  home: string;
  modules: string;
  settings: string;
}

interface TabDefinition {
  id: AppTab;
  href: "/app" | "/app/modules" | "/app/settings";
  label: keyof Omit<AppTabLabels, "navigation">;
}

/**
 * The three destinations. Their order is the mockup's and the Android app's:
 * Inicio, Módulos, Ajustes.
 */
export const APP_TABS: readonly TabDefinition[] = [
  { id: "home", href: "/app", label: "home" },
  { id: "modules", href: "/app/modules", label: "modules" },
  { id: "settings", href: "/app/settings", label: "settings" },
];

/**
 * Which tab a pathname belongs to. It is derived from the URL on every render:
 * no tab is remembered in memory, so a reload, the browser back button and the
 * Safari swipe gesture all land on the route the URL names. Module screens keep
 * the Módulos tab highlighted, and settings sections keep Ajustes.
 */
export function activeTab(pathname: string | null | undefined): AppTab | null {
  const path = (pathname ?? "").replace(/\/+$/, "") || "/";
  if (path === "/app") return "home";
  if (path === "/app/modules" || path.startsWith("/app/modules/")) return "modules";
  if (path === "/app/settings" || path.startsWith("/app/settings/")) return "settings";
  // A module screen (`/app/owe-no`, `/app/todo`, …) is reached from Módulos and
  // keeps that tab highlighted. `/app/offline` lives outside the tabs.
  if (path.startsWith("/app/") && !path.startsWith("/app/offline")) return "modules";
  return null;
}

function TabIcon({ id }: { id: AppTab }) {
  const common = {
    "aria-hidden": true,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (id === "home") {
    return (
      <svg {...common} width="24" height="24">
        <path d="M4 11.5 12 4l8 7.5" />
        <path d="M6.5 10.5V20h11v-9.5" />
        <path d="M10 20v-5h4v5" />
      </svg>
    );
  }

  if (id === "modules") {
    return (
      <svg {...common} width="20" height="20">
        <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
        <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
        <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
        <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
      </svg>
    );
  }

  return (
    <svg {...common} width="24" height="24">
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </svg>
  );
}

/**
 * Material 3 `NavigationBar`: 80 dp tall, a 64 × 32 pill behind the selected
 * icon, an 11 sp label and `accent` for the current tab. Navigation uses real
 * links, so the browser owns the history.
 */
export function AppTabs({ labels }: { labels: AppTabLabels }) {
  const pathname = usePathname();
  const active = activeTab(pathname);

  return (
    <nav className="app-tabs" aria-label={labels.navigation}>
      {APP_TABS.map((tab) => {
        const current = active === tab.id;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            className="app-tab"
            data-tab={tab.id}
            aria-current={current ? "page" : undefined}
          >
            <span className="app-tab-indicator">
              <TabIcon id={tab.id} />
            </span>
            <span className="app-tab-label">{labels[tab.label]}</span>
          </Link>
        );
      })}
    </nav>
  );
}
