"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { APP_SCOPE, APP_SERVICE_WORKER_PATH } from "@/lib/pwa/constants";
import { shouldRegisterServiceWorker } from "@/lib/pwa/register";

interface PwaRegisterProps {
  updateMessage: string;
  updateAction: string;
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

    container
      .register(APP_SERVICE_WORKER_PATH, { scope: APP_SCOPE })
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

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-50 flex items-center gap-3 border-t border-border bg-surface px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      <span className="min-w-0 flex-1 text-[12px] leading-4 font-semibold text-foreground">
        {updateMessage}
      </span>
      <button
        type="button"
        onClick={applyUpdate}
        className="inline-flex min-h-11 shrink-0 items-center rounded-control px-3 text-[12px] font-bold text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {updateAction}
      </button>
    </div>
  );
}
