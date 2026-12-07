import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyState, ErrorState, LoadingState, OfflineNotice, OfflineState } from "./states";

describe("app states", () => {
  it("loading announces itself", () => {
    const html = renderToStaticMarkup(<LoadingState label="Loading…" />);

    expect(html).toContain('role="status"');
    expect(html).toContain("Loading…");
  });

  it("empty explains why there is nothing", () => {
    const html = renderToStaticMarkup(
      <EmptyState title="Nothing here yet" message="Your modules will appear here once they are active." />,
    );

    expect(html).toContain("Nothing here yet");
    expect(html).toContain("Your modules will appear here once they are active.");
  });

  it("error offers a retry without leaking the error message", () => {
    const html = renderToStaticMarkup(
      <ErrorState
        title="Something went wrong."
        message="Try again in a moment."
        retryLabel="Try again"
        onRetry={() => undefined}
      />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain("Try again in a moment.");
    expect(html).toContain("<button");
  });

  it("offline is the shell only: no invented data or lists", () => {
    const html = renderToStaticMarkup(
      <OfflineState
        title="No connection"
        message="The shell is saved. Balances, tasks and movements come back when you reconnect."
        retryLabel="Try again"
        retryHref="/app"
      />,
    );

    expect(html).toContain("No connection");
    expect(html).toContain('href="/app"');
    expect(html).not.toContain("<li");
    expect(html).not.toContain("€");
    expect(html).not.toContain("$");
  });

  it("the compact offline notice only carries the notice", () => {
    const html = renderToStaticMarkup(
      <OfflineNotice title="No connection" message="The shell is saved." />,
    );

    expect(html).toContain('role="status"');
    expect(html).toContain("No connection");
    expect(html).toContain("The shell is saved.");
    expect(html).not.toContain("<li");
  });
});
