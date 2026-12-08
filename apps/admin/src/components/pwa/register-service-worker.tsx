"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { APP_SCOPE, APP_SERVICE_WORKER_PATH } from "@/lib/pwa/constants";
import {
  isSupersededAppRegistration,
  shouldRegisterServiceWorker,
} from "@/lib/pwa/register";

interface PwaRegisterProps {
  updateMessage: string;
  updateAction: string;
}

/**
 * The Material 3 tab bar is 80 px tall plus the bottom safe area (see
 * `app/app.css`). The update notice floats exactly above that edge, so it can
 * never swallow the three tab buttons.
 */
export const TAB_BAR_HEIGHT = "80px";
export const UPDATE_NOTICE_BOTTOM = `calc(${TAB_BAR_HEIGHT} + env(safe-area-inset-bottom))`;

export interface UpdateNoticeProps {
  message: string;
  action: string;
  onApply: () => void;
}

/**
 * The waiting-worker notice. It is `fixed` because the registrar lives in the
 * `/app` root layout (PWA confinement) and `/app/offline` has no tab bar; its
 * bottom edge is the tab bar's top edge, never `0`.
 */
export function UpdateNotice({ message, action, onApply }: UpdateNoticeProps) {
  return (
    <div
      role="status"
      data-pwa-update-notice
      style={{ bottom: UPDATE_NOTICE_BOTTOM }}
      className="fixed inset-x-0 z-50 flex items-center gap-3 border-t border-border bg-surface px-4 py-3"
    >
      <span className="min-w-0 flex-1 text-[12px] leading-4 font-semibold text-foreground">
        {message}
      </span>
      <button
        type="button"
        onClick={onApply}
        className="inline-flex min-h-11 shrink-0 items-center rounded-control px-3 text-[12px] font-bold text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {action}
      </button>
    </div>
  );
}

/**
 * Registers the shell worker only on `/app` routes, and shows the update
 * notice when a new worker is installed and waiting.
 *
 * Nothing reloads on its own: the new worker stays waiting until the user
 * presses the notice. Only then is `SKIP_WAITING` posted and the page reloaded
 * on `controllerchange`.
 */
export function PwaRegister({ updateMessage, updateAction }: PwaRegisterProps) {
  const pathname = usePathname();
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [applying, setApplying] = useState(false);
  const enabled = shouldRegisterServiceWorker(pathname ?? "");

  useEffect(() => {
    if (!enabled) return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const container = navigator.serviceWorker;
    let disposed = false;

    const offer = (registration: ServiceWorkerRegistration) => {
      if (disposed) return;
      if (registration.waiting && container.controller) setWaiting(registration.waiting);
    };

    const register = async (): Promise<ServiceWorkerRegistration> => {
      // Registrations made by early builds used the script's directory
      // (`/app/`), which never covers the canonical `/app` page. A worker
      // cannot change its scope, so the stale one is removed first; otherwise
      // the longer scope keeps winning on `/app/...` pages.
      const scope = new URL(APP_SCOPE, window.location.origin).href;
      const registrations = await container.getRegistrations();
      await Promise.all(
        registrations
          .filter((registration) =>
            isSupersededAppRegistration({
              scope: registration.scope,
              scriptUrls: [
                registration.active?.scriptURL,
                registration.waiting?.scriptURL,
                registration.installing?.scriptURL,
              ],
              origin: window.location.origin,
              appScope: APP_SCOPE,
              serviceWorkerPath: APP_SERVICE_WORKER_PATH,
            }),
          )
          .map((registration) => registration.unregister()),
      );
      return container.register(APP_SERVICE_WORKER_PATH, { scope: scope });
    };

    void register()
      .then((registration) => {
        offer(registration);
        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed") offer(registration);
          });
        });
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
    };
  }, [enabled]);

  useEffect(() => {
    if (!applying) return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const container = navigator.serviceWorker;
    const reload = () => window.location.reload();
    container.addEventListener("controllerchange", reload);
    return () => container.removeEventListener("controllerchange", reload);
  }, [applying]);

  if (!waiting) return null;

  const applyUpdate = () => {
    setApplying(true);
    waiting.postMessage({ type: "SKIP_WAITING" });
  };

  return <UpdateNotice message={updateMessage} action={updateAction} onApply={applyUpdate} />;
}
