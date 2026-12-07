"use client";

import { useEffect, useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";
import type { Locale } from "@027apps/i18n/types.js";
import { applyTheme, themeCookie, type Theme } from "@/lib/theme";
import { OfflineNotice } from "./states";

/**
 * Local mirror of `localeCookie` in `lib/locale.ts`. That module pulls the Core
 * settings catalog (and zod) for its validation helpers; the client provider
 * only needs to serialize the cookie, like `PanelAppearance` does.
 */
function localeCookie(locale: Locale): string {
  return `027_locale=${locale}; Path=/; SameSite=Lax; Max-Age=31536000`;
}

/** `useLayoutEffect` warns during SSR; fall back to `useEffect` on the server. */
const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function subscribeToNetwork(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function onlineSnapshot(): boolean {
  return navigator.onLine;
}

/** The server cannot know the network state: render as online and let the client correct it. */
function onlineServerSnapshot(): boolean {
  return true;
}

/** Live `navigator.onLine`, without a poll. */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeToNetwork, onlineSnapshot, onlineServerSnapshot);
}

/**
 * App-wide appearance and network providers.
 *
 * The profile theme and the request locale are applied before the first paint
 * by a blocking script in `AppShell`; this effect re-applies them after a soft
 * navigation and aligns the two public preference cookies, exactly like
 * `PanelAppearance` does for the panel. While the browser is offline a compact
 * notice sits above the shell: the app never paints stale or made-up data,
 * because the pages themselves only render what the request resolved.
 */
export function AppProviders({
  theme,
  locale,
  offlineTitle,
  offlineMessage,
  children,
}: {
  theme: Theme;
  locale: Locale;
  offlineTitle: string;
  offlineMessage: string;
  children: ReactNode;
}) {
  useIsomorphicLayoutEffect(() => {
    applyTheme(document.documentElement, theme);
    document.documentElement.lang = locale;
    document.cookie = themeCookie(theme);
    document.cookie = localeCookie(locale);
  }, [theme, locale]);

  const online = useOnlineStatus();

  return (
    <>
      {online ? null : <OfflineNotice title={offlineTitle} message={offlineMessage} />}
      {children}
    </>
  );
}
