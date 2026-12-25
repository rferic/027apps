// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const search = vi.hoisted(() => ({ current: "" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.current),
}));

vi.mock("../actions", () => ({
  signInAction: async () => {},
}));

import { LoginForm } from "./login-form";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  search.current = "";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render() {
  act(() => root.render(<LoginForm messages={{}} />));
}

describe("LoginForm password toggle", () => {
  it("switches the password between hidden and visible text, keeps focus and updates the label", () => {
    render();
    const input = container.querySelector<HTMLInputElement>("#login-password")!;
    const toggle = container.querySelector<HTMLButtonElement>(
      'button[aria-controls="login-password"]',
    )!;

    expect(input.type).toBe("password");
    expect(toggle.getAttribute("aria-label")).toBe("Show password");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    act(() => input.focus());
    act(() => toggle.click());

    expect(input.type).toBe("text");
    expect(toggle.getAttribute("aria-label")).toBe("Hide password");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(input);

    act(() => toggle.click());

    expect(input.type).toBe("password");
    expect(toggle.getAttribute("aria-label")).toBe("Show password");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
  });
});
