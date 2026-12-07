/**
 * Server side of the live channel (sprint 22, task 14).
 *
 * The route watches one cheap marker of the screen's resource (a timestamp and
 * a row count read by the caller) and pushes a data-free signal when it moves.
 * No LISTEN/NOTIFY and no new infrastructure: a poll every few seconds is the
 * detector, and the client revalidates with the route it already has.
 *
 * Vercel ends a function at 300 s, so the stream closes itself before that with
 * a terminal event and the browser's `EventSource` reconnects on its own. The
 * `id` of every signal is the resource revision, never movement data: it is
 * what lets a reconnection catch the last change without repeating it.
 */

/** How often the resource marker is read. */
export const LIVE_POLL_MS = 4_000;
/** The stream closes slightly before Vercel's 300 s function ceiling. */
export const LIVE_LIFETIME_MS = 290_000;
/** How often the caller's access is revalidated while the stream stays open. */
export const LIVE_ACCESS_MS = 60_000;

export interface LiveStreamOptions {
  /** Opaque revision of the watched resource; changes on any relevant write. */
  marker: () => Promise<string>;
  /** Revision the client already has (query `since` or `Last-Event-ID`). */
  since?: string | null;
  /**
   * Revalidates the caller's access while the stream is open. Without it a
   * member removed from the group keeps receiving revisions (audit H7).
   */
  access?: () => Promise<boolean>;
  /** Client disconnect: the poll loop stops and the stream closes. */
  signal?: AbortSignal;
  pollMs?: number;
  lifetimeMs?: number;
  accessEveryMs?: number;
  /** Injectables for tests: wait and clock. */
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
}

type Send = (frame: string) => void;

interface Cursor {
  /** Last revision already announced (or the client's initial revision). */
  last: string | null;
  /** Whether the baseline read is done; nothing is announced for it. */
  baseline: boolean;
}

function waitFor(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}

/** The one signal the screen reacts to: it changed, there is nothing to parse. */
function changeFrame(revision: string): string {
  return `id: ${revision}\ndata: changed\n\n`;
}

const END_FRAME = "event: end\ndata: end\n\n";

/** A read failure is not a change: the next tick retries. */
async function readMarker(marker: () => Promise<string>): Promise<string | null> {
  try {
    return await marker();
  } catch {
    return null;
  }
}

/**
 * First read. With a client revision, a difference is a change the screen
 * missed and is announced; without one, the read only becomes the baseline.
 */
async function announceMissed(
  marker: () => Promise<string>,
  cursor: Cursor,
  send: Send,
): Promise<void> {
  const current = await readMarker(marker);
  if (current === null) return;
  if (!cursor.baseline) {
    cursor.last = current;
    cursor.baseline = true;
    return;
  }
  if (current === cursor.last) return;
  cursor.last = current;
  send(changeFrame(current));
}

/** Announces a new revision, if there is one. */
function announceIfChanged(cursor: Cursor, current: string | null, send: Send): void {
  if (current === null || current === cursor.last) return;
  cursor.last = current;
  send(changeFrame(current));
}

interface PollRun {
  options: LiveStreamOptions;
  cursor: Cursor;
  send: Send;
  startedAt: number;
  isStopped: () => boolean;
}

/** A failed access read keeps the channel: the next tick retries. */
async function stillAllowed(access: () => Promise<boolean>): Promise<boolean> {
  try {
    return await access();
  } catch {
    return true;
  }
}

/** Access is re-checked on a slower cadence than the marker. */
interface AccessClock {
  last: number;
}

/** `true` when the caller lost access since the last check. */
async function accessLost(
  options: LiveStreamOptions,
  clock: AccessClock,
  now: () => number,
): Promise<boolean> {
  if (!options.access) return false;
  const current = now();
  const every = options.accessEveryMs ?? LIVE_ACCESS_MS;
  if (current - clock.last < every) return false;
  clock.last = current;
  return !(await stillAllowed(options.access));
}

/** Polls until the client disconnects, loses access, or the lifetime is spent. */
async function pollUntilEnd(run: PollRun): Promise<void> {
  const { options, cursor, send, startedAt, isStopped } = run;
  const pollMs = options.pollMs ?? LIVE_POLL_MS;
  const lifetimeMs = options.lifetimeMs ?? LIVE_LIFETIME_MS;
  const wait = options.wait ?? waitFor;
  const now = options.now ?? Date.now;
  const stopped = () => isStopped() || options.signal?.aborted === true;
  const access: AccessClock = { last: startedAt };

  while (!stopped()) {
    const remaining = lifetimeMs - (now() - startedAt);
    if (remaining <= 0) break;
    await wait(Math.min(pollMs, remaining), options.signal);
    if (stopped()) break;
    if (await accessLost(options, access, now)) break;
    announceIfChanged(cursor, await readMarker(options.marker), send);
  }
}

/**
 * Streams one channel as `text/event-stream`. The first frame is a comment, so
 * proxies flush the headers and the browser opens the connection.
 */
export function liveStreamResponse(options: LiveStreamOptions): Response {
  const encoder = new TextEncoder();
  let cancelled = false;

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send: Send = (frame) => {
        if (cancelled) return;
        try {
          controller.enqueue(encoder.encode(frame));
        } catch {
          cancelled = true;
        }
      };

      send(": open\n\n");
      const startedAt = (options.now ?? Date.now)();
      const clientRevision =
        options.since !== null && options.since !== undefined && options.since.length > 0
          ? options.since
          : null;
      const cursor: Cursor = { last: clientRevision, baseline: clientRevision !== null };

      await announceMissed(options.marker, cursor, send);
      await pollUntilEnd({ options, cursor, send, startedAt, isStopped: () => cancelled });

      // Close before the platform does, with a terminal event: the browser
      // reconnects by itself and sends the last revision, so nothing piles up.
      if (!cancelled && !options.signal?.aborted) send(END_FRAME);
      if (cancelled) return;
      cancelled = true;
      try {
        controller.close();
      } catch {
        // The client closed first; nothing left to release.
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      // A reverse proxy that buffers would never deliver the signal.
      "x-accel-buffering": "no",
    },
  });
}
