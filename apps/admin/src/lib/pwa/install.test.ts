import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearCapturedInstallPrompt,
  INSTALL_PROMPT_EVENT,
  INSTALL_PROMPT_GLOBAL,
  installEntryMode,
  installPromptCaptureScript,
  readCapturedInstallPrompt,
  supportsInstallPrompt,
} from "./install";

interface FakeEvent {
  preventDefault(): void;
  defaultPrevented?: boolean;
  prompt(): Promise<void>;
}

/** Runs the inline script the way a browser would, with fakes for its globals. */
function runCaptureScript(): {
  global: Record<string, unknown>;
  fire(type: string): FakeEvent;
  dispatched: string[];
} {
  const global: Record<string, unknown> = {};
  const listeners = new Map<string, ((event: FakeEvent) => void)[]>();
  const dispatched: string[] = [];

  const addEventListener = (type: string, listener: (event: FakeEvent) => void): void => {
    listeners.set(type, [...(listeners.get(type) ?? []), listener]);
  };
  const dispatchEvent = (event: Event): boolean => {
    dispatched.push((event as unknown as { type: string }).type);
    return true;
  };
  class Event {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  }
  const window = global;

  new Function("window", "addEventListener", "dispatchEvent", "Event", installPromptCaptureScript())(
    window,
    addEventListener,
    dispatchEvent,
    Event,
  );

  return {
    global,
    dispatched,
    fire(type) {
      const event: FakeEvent = {
        preventDefault() {
          this.defaultPrevented = true;
        },
        prompt: async () => undefined,
      };
      for (const listener of listeners.get(type) ?? []) listener(event);
      return event;
    },
  };
}

describe("installPromptCaptureScript", () => {
  it("defers the browser prompt and leaves the event on window", () => {
    const script = runCaptureScript();
    const event = script.fire("beforeinstallprompt");

    expect(event.defaultPrevented).toBe(true);
    expect(script.global[INSTALL_PROMPT_GLOBAL]).toBe(event);
  });

  it("announces a late event to the hydrated entry", () => {
    const script = runCaptureScript();
    script.fire("beforeinstallprompt");

    expect(script.dispatched).toEqual([INSTALL_PROMPT_EVENT]);
    expect(INSTALL_PROMPT_EVENT).not.toBe("beforeinstallprompt");
  });
});

describe("readCapturedInstallPrompt", () => {
  afterEach(() => {
    clearCapturedInstallPrompt();
    vi.unstubAllGlobals();
  });

  it("returns nothing without a browser or a captured event", () => {
    expect(readCapturedInstallPrompt()).toBeNull();
    vi.stubGlobal("window", {});
    expect(readCapturedInstallPrompt()).toBeNull();
  });

  it("returns the deferred event and forgets it on clear", () => {
    const captured = { prompt: async () => undefined };
    vi.stubGlobal("window", { [INSTALL_PROMPT_GLOBAL]: captured });

    expect(readCapturedInstallPrompt()).toBe(captured);
    clearCapturedInstallPrompt();
    expect(readCapturedInstallPrompt()).toBeNull();
  });
});

describe("supportsInstallPrompt", () => {
  it("accepts Chromium browsers", () => {
    expect(
      supportsInstallPrompt(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe(true);
    expect(supportsInstallPrompt("Mozilla/5.0 (Macintosh) Chrome/159.0.0.0 Safari/537.36")).toBe(
      true,
    );
  });

  it("rejects Safari, the Android WebView and a missing agent", () => {
    expect(
      supportsInstallPrompt(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe(false);
    expect(
      supportsInstallPrompt(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/159.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe(false);
    expect(supportsInstallPrompt(null)).toBe(false);
  });
});

describe("installEntryMode", () => {
  it("offers the button only while the deferred prompt exists", () => {
    expect(
      installEntryMode({
        standalone: false,
        isIos: false,
        isAndroid: false,
        chromium: true,
        promptAvailable: true,
      }),
    ).toBe("action");
  });

  it("falls back to the browser-menu copy without a prompt", () => {
    expect(
      installEntryMode({
        standalone: false,
        isIos: false,
        isAndroid: false,
        chromium: true,
        promptAvailable: false,
      }),
    ).toBe("unavailable");
  });

  it("stays hidden inside the installed app and on iOS", () => {
    expect(
      installEntryMode({
        standalone: true,
        isIos: false,
        isAndroid: false,
        chromium: true,
        promptAvailable: true,
      }),
    ).toBe("hidden");
    expect(
      installEntryMode({
        standalone: false,
        isIos: true,
        isAndroid: false,
        chromium: false,
        promptAvailable: false,
      }),
    ).toBe("hidden");
  });

  it("stays hidden on Android, where the native app owns the platform", () => {
    expect(
      installEntryMode({
        standalone: false,
        isIos: false,
        isAndroid: true,
        chromium: true,
        promptAvailable: true,
      }),
    ).toBe("hidden");
  });

  it("stays hidden on a browser that cannot install the app", () => {
    expect(
      installEntryMode({
        standalone: false,
        isIos: false,
        isAndroid: false,
        chromium: false,
        promptAvailable: false,
      }),
    ).toBe("hidden");
  });
});
