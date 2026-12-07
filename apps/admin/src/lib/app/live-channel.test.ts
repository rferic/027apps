import { describe, expect, it, vi } from "vitest";
import {
  liveStreamUrl,
  parseLiveScreen,
  startLiveChannel,
  type LiveEvent,
  type LiveSourceHandle,
  type LiveVisibilitySource,
} from "./live-channel";

/** One fake `EventSource`, so tests decide when a change arrives. */
class FakeSource implements LiveSourceHandle {
  onmessage: ((event: LiveEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(readonly url: string) {}

  close(): void {
    this.closed = true;
  }

  emit(revision: string): void {
    this.onmessage?.({ lastEventId: revision, data: "changed" });
  }

  fail(): void {
    this.onerror?.();
  }
}

function fakeDocument(initial: string | undefined = "visible") {
  let state = initial;
  const listeners = new Set<() => void>();
  const source: LiveVisibilitySource & { setState: (next: string) => void; size: () => number } = {
    get visibilityState() {
      return state;
    },
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
    setState(next: string) {
      state = next;
    },
    size() {
      return listeners.size;
    },
  };
  return {
    source,
    emit() {
      for (const listener of listeners) listener();
    },
  };
}

function channels() {
  const created: FakeSource[] = [];
  return {
    created,
    createSource: (url: string) => {
      const source = new FakeSource(url);
      created.push(source);
      return source;
    },
  };
}

const GROUP = "11111111-1111-4111-8111-111111111111";

describe("parseLiveScreen", () => {
  it("accepts the two screens that open a channel", () => {
    expect(parseLiveScreen("owe-no")).toBe("owe-no");
    expect(parseLiveScreen("todo")).toBe("todo");
  });

  it("refuses anything else", () => {
    expect(parseLiveScreen("panel")).toBeNull();
    expect(parseLiveScreen(null)).toBeNull();
    expect(parseLiveScreen(undefined)).toBeNull();
  });
});

describe("liveStreamUrl", () => {
  it("names the screen and the resource", () => {
    expect(liveStreamUrl("owe-no", GROUP)).toBe(`/app/api/stream?screen=owe-no&id=${GROUP}`);
  });

  it("carries the last revision on a reopen", () => {
    expect(liveStreamUrl("todo", GROUP, "m1")).toContain("since=m1");
  });
});

describe("startLiveChannel", () => {
  it("opens one channel while the screen is visible", () => {
    const doc = fakeDocument();
    const fake = channels();
    const stop = startLiveChannel({
      source: doc.source,
      createSource: fake.createSource,
      screen: "owe-no",
      id: GROUP,
      refresh: vi.fn(),
    });

    expect(fake.created).toHaveLength(1);
    expect(fake.created[0]!.url).toBe(`/app/api/stream?screen=owe-no&id=${GROUP}`);
    stop();
  });

  it("refreshes on a change and ignores the same revision twice", () => {
    const doc = fakeDocument();
    const fake = channels();
    const refresh = vi.fn();
    const stop = startLiveChannel({
      source: doc.source,
      createSource: fake.createSource,
      screen: "owe-no",
      id: GROUP,
      refresh,
    });

    fake.created[0]!.emit("m1");
    fake.created[0]!.emit("m1");
    expect(refresh).toHaveBeenCalledTimes(1);

    fake.created[0]!.emit("m2");
    expect(refresh).toHaveBeenCalledTimes(2);
    stop();
  });

  it("closes the connection when the screen goes to the background", () => {
    const doc = fakeDocument();
    const fake = channels();
    const stop = startLiveChannel({
      source: doc.source,
      createSource: fake.createSource,
      screen: "todo",
      id: GROUP,
      refresh: vi.fn(),
    });

    doc.source.setState("hidden");
    doc.emit();

    expect(fake.created[0]!.closed).toBe(true);
    stop();
  });

  it("reopens with the last revision and does not repeat its change", () => {
    const doc = fakeDocument();
    const fake = channels();
    const refresh = vi.fn();
    const stop = startLiveChannel({
      source: doc.source,
      createSource: fake.createSource,
      screen: "todo",
      id: GROUP,
      refresh,
    });

    fake.created[0]!.emit("m1");
    doc.source.setState("hidden");
    doc.emit();
    doc.source.setState("visible");
    doc.emit();

    expect(fake.created).toHaveLength(2);
    expect(fake.created[1]!.url).toContain("since=m1");
    // The reconnect replays the last revision: it is not a new change.
    fake.created[1]!.emit("m1");
    expect(refresh).toHaveBeenCalledTimes(1);

    // A change missed while hidden arrives once and refreshes once.
    fake.created[1]!.emit("m2");
    expect(refresh).toHaveBeenCalledTimes(2);
    stop();
  });

  it("revalidates once when it returns without a revision to compare", () => {
    const doc = fakeDocument();
    const fake = channels();
    const refresh = vi.fn();
    const stop = startLiveChannel({
      source: doc.source,
      createSource: fake.createSource,
      screen: "todo",
      id: GROUP,
      refresh,
    });

    doc.source.setState("hidden");
    doc.emit();
    doc.source.setState("visible");
    doc.emit();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fake.created).toHaveLength(2);
    expect(fake.created[1]!.url).not.toContain("since=");
    stop();
  });

  it("closes and unsubscribes when the screen is left", () => {
    const doc = fakeDocument();
    const fake = channels();
    const stop = startLiveChannel({
      source: doc.source,
      createSource: fake.createSource,
      screen: "owe-no",
      id: GROUP,
      refresh: vi.fn(),
    });

    expect(doc.source.size()).toBe(1);
    stop();

    expect(fake.created[0]!.closed).toBe(true);
    expect(doc.source.size()).toBe(0);
  });

  it("does not break when visibilityState is missing", () => {
    const doc = fakeDocument(undefined);
    const fake = channels();
    const stop = startLiveChannel({
      source: doc.source,
      createSource: fake.createSource,
      screen: "owe-no",
      id: GROUP,
      refresh: vi.fn(),
    });

    expect(fake.created).toHaveLength(1);
    stop();
  });

  it("retries a closed channel with exponential backoff", () => {
    vi.useFakeTimers();
    try {
      const doc = fakeDocument();
      const fake = channels();
      const stop = startLiveChannel({
        source: doc.source,
        createSource: fake.createSource,
        screen: "owe-no",
        id: GROUP,
        refresh: vi.fn(),
        retryBaseMs: 1_000,
      });

      fake.created[0]!.fail();
      expect(fake.created).toHaveLength(1);
      vi.advanceTimersByTime(1_000);
      expect(fake.created).toHaveLength(2);

      fake.created[1]!.fail();
      vi.advanceTimersByTime(1_999);
      expect(fake.created).toHaveLength(2);
      vi.advanceTimersByTime(1);
      expect(fake.created).toHaveLength(3);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("falls back to focus revalidation after the retries are spent", () => {
    vi.useFakeTimers();
    try {
      const doc = fakeDocument();
      const fake = channels();
      const refresh = vi.fn();
      const stop = startLiveChannel({
        source: doc.source,
        createSource: fake.createSource,
        screen: "todo",
        id: GROUP,
        refresh,
        retryBaseMs: 1_000,
        maxRetries: 2,
      });

      fake.created[0]!.fail();
      vi.advanceTimersByTime(1_000);
      // The retry reopens without a revision, so it revalidates once.
      expect(refresh).toHaveBeenCalledTimes(1);
      fake.created[1]!.fail();

      // The channel is gone: one refresh now, then focus revalidation.
      expect(refresh).toHaveBeenCalledTimes(2);
      const created = fake.created.length;
      vi.advanceTimersByTime(60_000);
      expect(fake.created).toHaveLength(created);

      doc.source.setState("hidden");
      doc.emit();
      doc.source.setState("visible");
      doc.emit();
      expect(refresh).toHaveBeenCalledTimes(3);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not fire a pending retry while the screen is hidden", () => {
    vi.useFakeTimers();
    try {
      const doc = fakeDocument();
      const fake = channels();
      const stop = startLiveChannel({
        source: doc.source,
        createSource: fake.createSource,
        screen: "owe-no",
        id: GROUP,
        refresh: vi.fn(),
        retryBaseMs: 1_000,
      });

      fake.created[0]!.fail();
      doc.source.setState("hidden");
      doc.emit();
      vi.advanceTimersByTime(60_000);
      expect(fake.created).toHaveLength(1);

      doc.source.setState("visible");
      doc.emit();
      expect(fake.created).toHaveLength(2);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
