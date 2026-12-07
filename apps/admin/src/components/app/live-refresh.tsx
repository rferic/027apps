"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  startLiveChannel,
  type LiveEvent,
  type LiveScreen,
  type LiveSourceHandle,
} from "@/lib/app/live-channel";
import { refreshWhenVisible } from "@/lib/app/visibility-refresh";

/**
 * The browser's `EventSource` adapted to the channel's minimal contract: the
 * channel decides when to open and close, and reads only the revision and the
 * data of each message.
 */
function openEventSource(url: string): LiveSourceHandle {
  const source = new EventSource(url);
  let handler: ((event: LiveEvent) => void) | null = null;
  let error: (() => void) | null = null;
  source.onmessage = (event) => handler?.({ lastEventId: event.lastEventId, data: event.data });
  // `EventSource` reconnects transient network failures by itself. A non-200
  // answer (401/404/503/429) closes it for good; only then does the channel
  // take over, retry with backoff and, if needed, fall back to focus refresh.
  source.onerror = () => {
    if (source.readyState === EventSource.CLOSED) error?.();
  };
  return {
    get onmessage() {
      return handler;
    },
    set onmessage(next) {
      handler = next;
    },
    get onerror() {
      return error;
    },
    set onerror(next) {
      error = next;
    },
    close: () => source.close(),
  };
}

/**
 * Live updates for one screen (sprint 22, task 14). `enabled` is decided by the
 * server from `app.live_updates`; when it is off the component keeps the focus
 * revalidation the app already had and never opens the channel, so the client
 * does not even try.
 *
 * The channel exists only while the document is visible and closes when the
 * screen unmounts; an incoming change revalidates the route with `router.refresh()`.
 * Invisible and data-free.
 */
export function LiveRefresh({
  enabled,
  screen,
  id,
}: {
  enabled: boolean;
  screen: LiveScreen;
  id: string;
}) {
  const router = useRouter();

  useEffect(() => {
    if (enabled) {
      return startLiveChannel({
        source: document,
        createSource: (url) => openEventSource(url),
        screen,
        id,
        refresh: () => router.refresh(),
      });
    }
    return refreshWhenVisible(document, () => router.refresh());
  }, [enabled, screen, id, router]);

  return null;
}
