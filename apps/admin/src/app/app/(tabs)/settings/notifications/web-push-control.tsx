"use client";

import { useEffect, useState } from "react";
import {
  currentWebPushEndpoint,
  subscribeWebPush,
  unsubscribeWebPush,
  type PushEnvironment,
} from "@/lib/pwa/push";
import { subscribeWebPushAction, unsubscribeWebPushAction } from "./actions";

export interface WebPushControlLabels {
  enable: string;
  disable: string;
  enabled: string;
  disabled: string;
  denied: string;
  unsupported: string;
  error: string;
  working: string;
}

type ControlState = "unsubscribed" | "subscribed" | "denied" | "unsupported" | "working";

/** Builds the push surface from the live browser; null when it has none. */
async function readEnvironment(): Promise<PushEnvironment | null> {
  if (
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return null;
  }
  const registration = await navigator.serviceWorker.ready;
  return {
    permission: Notification.permission,
    requestPermission: () => Notification.requestPermission(),
    pushManager: registration.pushManager ?? null,
  };
}

/**
 * Enables or removes this browser's Web Push subscription. The button asks for
 * notification permission first: without it nothing is subscribed and nothing
 * is registered on the server. Disabling removes the device after the server
 * confirms, so a failed request leaves the subscription retryable.
 */
export function WebPushControl({
  vapidPublicKey,
  labels,
}: {
  vapidPublicKey: string;
  labels: WebPushControlLabels;
}) {
  const [state, setState] = useState<ControlState>("unsubscribed");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const env = await readEnvironment();
        if (cancelled) return;
        if (!env) {
          setState("unsupported");
          return;
        }
        if (env.permission === "denied") {
          setState("denied");
          return;
        }
        const endpoint = await currentWebPushEndpoint(env);
        if (!cancelled) setState(endpoint ? "subscribed" : "unsubscribed");
      } catch {
        if (!cancelled) setState("unsupported");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    setFailed(false);
    setState("working");
    try {
      const env = await readEnvironment();
      if (!env) {
        setState("unsupported");
        return;
      }
      const subscription = await subscribeWebPush(env, vapidPublicKey);
      if (!subscription) {
        setState(env.permission === "denied" ? "denied" : "unsubscribed");
        return;
      }
      const result = await subscribeWebPushAction(subscription);
      if (!result.ok) {
        await unsubscribeWebPush(env).catch(() => null);
        setState("unsubscribed");
        setFailed(true);
        return;
      }
      setState("subscribed");
    } catch {
      setState("unsubscribed");
      setFailed(true);
    }
  }

  async function disable() {
    setFailed(false);
    setState("working");
    try {
      const env = await readEnvironment();
      if (!env) {
        setState("unsupported");
        return;
      }
      const endpoint = await currentWebPushEndpoint(env);
      if (!endpoint) {
        setState("unsubscribed");
        return;
      }
      const result = await unsubscribeWebPushAction(endpoint);
      if (!result.ok) {
        setState("subscribed");
        setFailed(true);
        return;
      }
      await unsubscribeWebPush(env);
      setState("unsubscribed");
    } catch {
      setState("subscribed");
      setFailed(true);
    }
  }

  if (state === "unsupported") {
    return <p className="app-settings-muted">{labels.unsupported}</p>;
  }
  if (state === "denied") {
    return <p className="app-settings-muted">{labels.denied}</p>;
  }

  const subscribed = state === "subscribed";
  return (
    <div className="app-settings-action">
      <p className="app-settings-muted">{subscribed ? labels.enabled : labels.disabled}</p>
      <button
        type="button"
        className={`app-btn ${subscribed ? "app-btn--danger-soft" : "app-btn--primary"}`}
        onClick={subscribed ? disable : enable}
        disabled={state === "working"}
      >
        {state === "working" ? labels.working : subscribed ? labels.disable : labels.enable}
      </button>
      {failed ? (
        <p role="alert" className="app-settings-error">
          {labels.error}
        </p>
      ) : null}
    </div>
  );
}
