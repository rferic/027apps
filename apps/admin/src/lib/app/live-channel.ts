/**
 * Live channel client for the web screens (sprint 22, task 14).
 *
 * The channel is one Server-Sent Events connection per visible screen. There
 * is no Supabase client and no websocket in the browser: the server owns the
 * session and pushes a signal with no business data, and the screen revalidates
 * with the route it already has.
 *
 * Two rules shape the code:
 * - The channel only exists while the document is visible. A hidden screen
 *   closes it, so a background tab never holds a server function open.
 * - Every change carries the server's opaque revision. A reconnection that
 *   replays the same revision refreshes nothing, and a reconnect that missed a
 *   change refreshes once with the last one.
 */

export type LiveScreen = "owe-no" | "todo";

/** The screens that may open a channel; anything else is a client error. */
export function parseLiveScreen(value: string | null | undefined): LiveScreen | null {
  return value === "owe-no" || value === "todo" ? value : null;
}

/** The channel URL for a screen, with the last seen revision when there is one. */
export function liveStreamUrl(
  screen: LiveScreen,
  id: string,
  since: string | null = null,
): string {
  const params = new URLSearchParams({ screen, id });
  if (since !== null && since.length > 0) params.set("since", since);
  return `/app/api/stream?${params.toString()}`;
}

/** The part of `document` the channel reads; `visibilityState` may not exist. */
export interface LiveVisibilitySource {
  readonly visibilityState?: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

/** The SSE message the server sends: a revision, never movement data. */
export interface LiveEvent {
  readonly lastEventId?: string;
  readonly data?: string;
}

/** What the channel needs from an `EventSource`. */
export interface LiveSourceHandle {
  onmessage: ((event: LiveEvent) => void) | null;
  /** The source closed for good (a non-200 answer); `EventSource` cannot retry. */
  onerror: (() => void) | null;
  close(): void;
}

/**
 * A closed channel is retried with exponential backoff, and after a few failed
 * attempts the screen falls back to the focus revalidation the app had before
 * the live channel. A 401/404/503 never leaves a dead handle behind.
 */
export const LIVE_RETRY_BASE_MS = 2_000;
export const LIVE_RETRY_MAX_MS = 30_000;
export const LIVE_MAX_RETRIES = 3;

export interface LiveChannelOptions {
  source: LiveVisibilitySource;
  createSource: (url: string) => LiveSourceHandle;
  screen: LiveScreen;
  id: string;
  refresh: () => void;
  /** Injectables for tests: the backoff schedule. */
  retryBaseMs?: number;
  retryMaxMs?: number;
  maxRetries?: number;
}

/**
 * Opens the channel only while the document is visible and closes it on the
 * way out. Returns the cleanup an effect calls on unmount (navigating away).
 */
export function startLiveChannel({
  source,
  createSource,
  screen,
  id,
  refresh,
  retryBaseMs = LIVE_RETRY_BASE_MS,
  retryMaxMs = LIVE_RETRY_MAX_MS,
  maxRetries = LIVE_MAX_RETRIES,
}: LiveChannelOptions): () => void {
  let handle: LiveSourceHandle | null = null;
  let lastRevision: string | null = null;
  let openedBefore = false;
  let stopped = false;
  let failures = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let fallback = false;

  // A missing `visibilityState` must not break the screen: unknown is visible.
  const isVisible = () => source.visibilityState !== "hidden";

  const close = () => {
    if (!handle) return;
    handle.onmessage = null;
    handle.onerror = null;
    handle.close();
    handle = null;
  };

  const clearRetry = () => {
    if (retryTimer === null) return;
    clearTimeout(retryTimer);
    retryTimer = null;
  };

  const scheduleRetry = () => {
    if (stopped || fallback || !isVisible() || retryTimer !== null) return;
    if (failures >= maxRetries) {
      // The channel is not coming back: keep the screen fresh on focus, the
      // behavior the app had before the live channel existed.
      fallback = true;
      refresh();
      return;
    }
    const delay = Math.min(retryBaseMs * 2 ** (failures - 1), retryMaxMs);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      open();
    }, delay);
  };

  const onError = () => {
    close();
    failures += 1;
    scheduleRetry();
  };

  const open = () => {
    if (stopped || handle !== null || fallback || !isVisible()) return;
    // Without a revision there is nothing to compare against on the server, so
    // the screen revalidates once when it comes back and starts fresh.
    if (openedBefore && lastRevision === null) refresh();
    openedBefore = true;
    const next = createSource(liveStreamUrl(screen, id, lastRevision));
    next.onmessage = (event) => {
      // A delivered change proves the channel works: the next failure starts
      // its backoff from the bottom again.
      failures = 0;
      const revision = event.lastEventId ?? "";
      // A reconnection may replay the last revision; refreshing once per
      // revision keeps a screen from rendering twice for the same change.
      if (revision.length > 0 && revision === lastRevision) return;
      if (revision.length > 0) lastRevision = revision;
      refresh();
    };
    next.onerror = onError;
    handle = next;
  };

  const onVisibilityChange = () => {
    if (!isVisible()) {
      close();
      clearRetry();
      return;
    }
    if (fallback) refresh();
    else open();
  };

  source.addEventListener("visibilitychange", onVisibilityChange);
  open();

  return () => {
    stopped = true;
    source.removeEventListener("visibilitychange", onVisibilityChange);
    clearRetry();
    close();
  };
}
