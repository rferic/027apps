import { describe, expect, it, vi } from "vitest";
import { liveStreamResponse } from "./live-stream";

/** Reads the whole stream; every test closes it itself with a short lifetime. */
async function readAll(response: Response): Promise<string> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

function frames(text: string): string[] {
  return text.split("\n\n").filter((frame) => frame.trim().length > 0);
}

function changes(text: string): string[] {
  return frames(text).filter((frame) => frame.includes("data: changed"));
}

describe("liveStreamResponse", () => {
  it("announces one data-free signal when the marker moves", async () => {
    const marker = vi.fn().mockResolvedValueOnce("m1").mockResolvedValue("m2");

    const text = await readAll(
      liveStreamResponse({ marker, pollMs: 5, lifetimeMs: 40 }),
    );

    const announced = changes(text);
    expect(announced).toHaveLength(1);
    expect(announced[0]).toContain("id: m2");
    // The signal carries no business data: the client revalidates instead.
    expect(announced[0]).not.toMatch(/description|amount|Weekly shop|settlement/i);
    expect(text).toContain("event: end");
  });

  it("does not announce the baseline read", async () => {
    const marker = vi.fn().mockResolvedValue("m1");

    const text = await readAll(liveStreamResponse({ marker, pollMs: 5, lifetimeMs: 30 }));

    expect(changes(text)).toHaveLength(0);
    expect(text).toContain("event: end");
  });

  it("announces the change the client missed since its revision", async () => {
    const marker = vi.fn().mockResolvedValue("m3");

    const text = await readAll(
      liveStreamResponse({ marker, since: "m2", pollMs: 5, lifetimeMs: 40 }),
    );

    const announced = changes(text);
    expect(announced).toHaveLength(1);
    expect(announced[0]).toContain("id: m3");
  });

  it("stays quiet when the client revision is current", async () => {
    const marker = vi.fn().mockResolvedValue("m2");

    const text = await readAll(
      liveStreamResponse({ marker, since: "m2", pollMs: 5, lifetimeMs: 30 }),
    );

    expect(changes(text)).toHaveLength(0);
  });

  it("closes when the caller loses access while the stream is open", async () => {
    let allowed = true;
    const access = vi.fn(async () => allowed);

    const response = liveStreamResponse({
      marker: vi.fn().mockResolvedValue("m1"),
      access,
      accessEveryMs: 0,
      pollMs: 5,
      lifetimeMs: 400,
    });
    setTimeout(() => {
      allowed = false;
    }, 12);
    const text = await readAll(response);

    expect(access).toHaveBeenCalled();
    expect(text).toContain("event: end");
  });

  it("keeps the channel when an access read fails: the next tick retries", async () => {
    const access = vi
      .fn()
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValue(true);

    const text = await readAll(
      liveStreamResponse({
        marker: vi.fn().mockResolvedValue("m1"),
        access,
        accessEveryMs: 0,
        pollMs: 5,
        lifetimeMs: 40,
      }),
    );

    expect(access.mock.calls.length).toBeGreaterThan(1);
    expect(text).toContain("event: end");
  });

  it("closes without a terminal event when the client disconnects", async () => {
    const controller = new AbortController();
    const response = liveStreamResponse({
      marker: vi.fn().mockResolvedValue("m1"),
      pollMs: 5,
      lifetimeMs: 10_000,
      signal: controller.signal,
    });

    setTimeout(() => controller.abort(), 10);
    const text = await readAll(response);

    expect(text).not.toContain("event: end");
  });

  it("ends itself before the platform cut with a terminal event", async () => {
    const response = liveStreamResponse({
      marker: vi.fn().mockResolvedValue("m1"),
      pollMs: 10,
      lifetimeMs: 25,
    });

    const text = await readAll(response);

    expect(frames(text).at(-1)).toContain("event: end");
  });

  it("declares an uncacheable event stream", () => {
    const response = liveStreamResponse({ marker: vi.fn().mockResolvedValue("m1") });

    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toContain("no-cache");
    expect(response.headers.get("x-accel-buffering")).toBe("no");
  });
});
