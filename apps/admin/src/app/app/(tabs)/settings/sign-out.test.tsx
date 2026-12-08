import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SignOutSheet } from "./sign-out";

const LABELS = { signOut: "Sign out", question: "Are you sure?", cancel: "Cancel" };

describe("SignOutSheet", () => {
  it("asks before ending the session and offers a way back", () => {
    const html = renderToStaticMarkup(
      <SignOutSheet action={async () => {}} labels={LABELS} onClose={vi.fn()} />,
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Sign out"');
    expect(html).toContain("Are you sure?");
    expect(html).toContain(">Cancel</button>");
    // The destructive primary is the only submit: one tap on the row is not it.
    expect(html).toContain("app-btn--danger");
    expect(html).toContain('type="submit"');
  });
});
