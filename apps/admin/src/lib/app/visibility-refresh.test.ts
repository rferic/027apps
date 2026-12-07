import { describe, expect, it, vi } from "vitest";
import { refreshWhenVisible, type VisibilitySource } from "./visibility-refresh";

function fakeDocument(initial: string) {
  let state = initial;
  const listeners = new Set<() => void>();
  const source: VisibilitySource & { setState: (next: string) => void; size: () => number } = {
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

describe("refreshWhenVisible", () => {
  it("refreshes only when the document becomes visible", () => {
    const refresh = vi.fn();
    const { source, emit } = fakeDocument("hidden");
    const unsubscribe = refreshWhenVisible(source, refresh);

    emit();
    expect(refresh).not.toHaveBeenCalled();

    source.setState("visible");
    emit();
    expect(refresh).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it("removes its listener on unsubscribe", () => {
    const { source } = fakeDocument("visible");
    const unsubscribe = refreshWhenVisible(source, vi.fn());

    expect(source.size()).toBe(1);
    unsubscribe();
    expect(source.size()).toBe(0);
  });
});
