import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const search = vi.hoisted(() => ({ current: "" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.current),
}));

vi.mock("../actions", () => ({
  signInAction: async () => {},
}));

import { LoginForm } from "./login-form";

beforeEach(() => {
  search.current = "";
});

describe("LoginForm", () => {
  it("shows the invitation notice after a redemption", () => {
    search.current = "notice=invitation-redeemed";

    const html = renderToStaticMarkup(<LoginForm />);

    expect(html).toContain(
      "Invitation accepted. Sign in with your email and password. If you already had an account, use your existing password.",
    );
    expect(html).toContain('type="email"');
    expect(html).toContain("Sign in");
  });

  it("does not show the notice without the parameter", () => {
    const html = renderToStaticMarkup(<LoginForm />);

    expect(html).not.toContain("Invitation accepted.");
  });

  it("keeps the invalid credentials error announced and offers a password reveal toggle", () => {
    search.current = "error=invalid_credentials";

    const html = renderToStaticMarkup(<LoginForm />);

    expect(html).toContain('role="alert"');
    expect(html).toContain("Wrong email or password");
    expect(html).toContain('aria-label="Show password"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-controls="login-password"');
    expect(html).not.toContain("Invitation accepted.");
  });

  it("announces the changed password notice in a status region", () => {
    search.current = "notice=password-reset";

    const html = renderToStaticMarkup(<LoginForm />);

    expect(html).toContain('role="status"');
    expect(html).toContain("Your password has been changed. Sign in with the new one.");
  });

  it("can show the notice and an error at the same time", () => {
    search.current = "notice=invitation-redeemed&error=invalid_credentials";

    const html = renderToStaticMarkup(<LoginForm />);

    expect(html).toContain("Invitation accepted.");
    expect(html).toContain("Wrong email or password");
  });

  it("links to the password recovery page", () => {
    const html = renderToStaticMarkup(<LoginForm />);
    expect(html).toContain('href="/forgot-password"');
    expect(html).toContain("Forgot your password?");
  });

  it("carries the app destination through the form so signing in returns to it", () => {
    search.current = "redirect=%2Fapp%2Ftodo";

    const html = renderToStaticMarkup(<LoginForm />);

    expect(html).toContain('name="redirect"');
    expect(html).toContain('value="/app/todo"');
  });

  it("explains a completed password reset and a revoked access", () => {
    search.current = "notice=password-reset";
    expect(renderToStaticMarkup(<LoginForm />)).toContain(
      "Your password has been changed. Sign in with the new one.",
    );

    search.current = "reason=access_revoked";
    expect(renderToStaticMarkup(<LoginForm />)).toContain(
      "Your access has been revoked. Ask an administrator.",
    );
  });
});
