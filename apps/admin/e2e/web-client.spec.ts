import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { devices, expect, test } from "@playwright/test";
import { fixtures, type Fixtures } from "./global-setup";
import { E2E_BASE_URL } from "./target";

/**
 * The installable web client on a phone, end to end: `/` is the public landing
 * for every platform and session, `/app` is the app (the PWA on iPhone and
 * desktop, the signed APK on Android), the offline shell loads without a
 * session, and no screen scrolls sideways at 390 px. A unit test can prove the
 * layout contract; only a real browser can prove the redirect, the cookie and
 * the rendered manifest.
 */

const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";


let view: Fixtures;
test.beforeAll(() => {
  view = fixtures();
});

async function signIn(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(view.admin.email);
  await page.getByLabel("Password", { exact: true }).fill(view.admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/panel/);
}

/**
 * Evidence for the pull request: only written when a directory is configured,
 * so a CI run never creates files. The route matrix below is the real check.
 */
async function capture(page: import("@playwright/test").Page, name: string): Promise<void> {
  const directory = process.env.E2E_EVIDENCE_DIR;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  await page.screenshot({ path: join(directory, `${name}.png`), fullPage: true });
}

test("the landing and the panel never offer installation", async ({ page }) => {
  for (const path of ["/", "/panel"]) {
    await page.goto(path);
    await expect(
      page.locator('link[rel="manifest"]'),
      `${path} must not emit the web app manifest`,
    ).toHaveCount(0);
  }
});

test("/app installs with a manifest scoped to /app/", async ({ page }) => {
  await signIn(page);
  await page.goto("/app");

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/app/manifest.webmanifest",
  );

  const response = await page.request.get("/app/manifest.webmanifest");
  expect(response.status()).toBe(200);
  const manifest = (await response.json()) as {
    scope?: string;
    start_url?: string;
    id?: string;
    icons?: unknown[];
  };
  expect(manifest.scope).toBe("/app");
  expect(manifest.start_url).toBe("/app");
  expect(manifest.id).toBe("/app");
  expect(manifest.icons?.length ?? 0).toBeGreaterThanOrEqual(2);

  // The worker is served from /app with the widened scope, and it actually
  // controls the page the manifest starts at: `/app/` is a 308 Next answers.
  const worker = await page.request.get("/app/sw.js");
  expect(worker.headers()["service-worker-allowed"]).toBe("/app");
  await page.waitForFunction(
    () => navigator.serviceWorker.controller?.scriptURL.endsWith("/app/sw.js") ?? false,
  );
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? null)).toMatch(
    /\/app\/sw\.js$/,
  );
  const redirect = await page.request.get("/app/", { maxRedirects: 0 });
  expect(redirect.status()).toBe(308);
});

test("desktop is offered no install entry: only iOS installs the web client", async ({ page }) => {
  await signIn(page);
  await page.goto("/app");

  // The Chromium entry is gone for good; Safari's guide is iOS-only and the
  // server cannot see the agent, so a desktop session shows neither.
  await expect(page.locator("[data-pwa-install-entry]")).toHaveCount(0);
  await expect(page.locator(".app-install-guide")).toHaveCount(0);
  expect(
    await page.evaluate(() => "__027appsInstallPrompt" in window),
  ).toBe(false);

  // The manifest stays: an iPhone installs from Safari with it.
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/app/manifest.webmanifest",
  );
});

const LANDING_SECTIONS = ["modulos", "panel", "android", "iphone", "faq"] as const;

/** The two profiles the owner asked to see, anonymous and signed in. */
const PROFILES = [
  { name: "iphone-13", device: devices["iPhone 13"] },
  { name: "pixel-8", device: devices["Pixel 8"] },
] as const;

test("Android /app hands the navigation to the signed APK, never back to /", async ({
  browser,
}) => {
  const context = await browser.newContext({ userAgent: ANDROID, baseURL: E2E_BASE_URL });
  const page = await context.newPage();

  const response = await page.request.get("/app", {
    headers: { "user-agent": ANDROID },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(307);
  const target = new URL(response.headers()["location"], E2E_BASE_URL);
  expect(target.pathname).toBe("/download/android");
  expect(target.pathname).not.toBe("/");

  // `/` keeps answering the public landing: the hand-off is not a loop.
  const landing = await page.request.get("/", { headers: { "user-agent": ANDROID } });
  expect(landing.status()).toBe(200);

  // The worker and the manifest are not pages: they keep answering.
  expect((await page.request.get("/app/sw.js", { maxRedirects: 0 })).status()).toBe(200);
  expect((await page.request.get("/app/manifest.webmanifest", { maxRedirects: 0 })).status()).toBe(
    200,
  );

  await context.close();
});

test("iOS without a session asks for one on /app and comes back to /app", async ({
  browser,
}) => {
  const context = await browser.newContext({
    ...devices["iPhone 13"],
    baseURL: E2E_BASE_URL,
  });
  const iphone = await context.newPage();
  await iphone.goto("/app");

  const login = new URL(iphone.url());
  expect(login.pathname).toBe("/login");
  expect(login.searchParams.get("redirect")).toBe("/app");

  await iphone.getByLabel("Email").fill(view.admin.email);
  await iphone.getByLabel("Password", { exact: true }).fill(view.admin.password);
  await iphone.getByRole("button", { name: "Sign in" }).click();
  await iphone.waitForURL((url) => url.pathname === "/app");
  await expect(iphone.getByRole("navigation", { name: "Main navigation" })).toBeVisible();

  await context.close();
});

for (const { name, device } of PROFILES) {
  test(`${name}: / is the public landing for an anonymous visitor`, async ({ browser }) => {
    const context = await browser.newContext({ ...device, baseURL: E2E_BASE_URL });
    const page = await context.newPage();
    await page.goto("/");

    expect(new URL(page.url()).pathname).toBe("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("The app for");
    for (const id of LANDING_SECTIONS) {
      await expect(page.locator(`#${id}`), `#${id} is missing`).toBeVisible();
    }
    await expect(page.getByText("Made for your family.")).toBeVisible();

    await capture(page, `${name}-anonymous`);
    await context.close();
  });

  test(`${name}: / is the public landing for a signed-in member`, async ({ browser, page }) => {
    await signIn(page);
    const storageState = await page.context().storageState();

    const context = await browser.newContext({
      ...device,
      storageState,
      baseURL: E2E_BASE_URL,
    });
    const member = await context.newPage();
    await member.goto("/");

    // A member sees the public site too; the session never changes the route.
    expect(new URL(member.url()).pathname).toBe("/");
    await expect(member.getByRole("heading", { level: 1 })).toContainText("The app for");
    for (const id of LANDING_SECTIONS) {
      await expect(member.locator(`#${id}`), `#${id} is missing`).toBeVisible();
    }
    await expect(member.getByText("Made for your family.")).toBeVisible();

    await capture(member, `${name}-signed-in`);
    await context.close();
  });
}

test("from the iPhone landing a member reaches /app", async ({ browser, page }) => {
  await signIn(page);
  const storageState = await page.context().storageState();

  const context = await browser.newContext({
    ...devices["iPhone 13"],
    storageState,
    baseURL: E2E_BASE_URL,
  });
  const iphone = await context.newPage();
  await iphone.goto("/");

  await Promise.all([
    iphone.waitForURL((url) => url.pathname === "/app"),
    iphone.getByRole("link", { name: "Open /app and install it" }).click(),
  ]);
  await expect(iphone.getByRole("navigation", { name: "Main navigation" })).toBeVisible();

  await context.close();
});

test("from the Android landing the native app is reachable and never goes back to /", async ({
  browser,
}) => {
  const context = await browser.newContext({
    ...devices["Pixel 8"],
    baseURL: E2E_BASE_URL,
  });
  const page = await context.newPage();
  await page.goto("/");

  // The landing carries the native app call to action: the signed APK and the
  // deep link, not the web client.
  await expect(page.locator('a[href="/download/android"]').first()).toBeVisible();
  await expect(page.locator('a[href="zero27apps://open"]').first()).toBeVisible();

  const handOff = await page.request.get("/app", {
    headers: { "user-agent": ANDROID },
    maxRedirects: 0,
  });
  expect(handOff.status()).toBe(307);
  expect(new URL(handOff.headers()["location"], E2E_BASE_URL).pathname).toBe("/download/android");

  await context.close();
});

test("the offline shell loads without a session", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app/offline");

  await expect(page.getByText("No connection").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/app");
});

const APP_VIEWS = [
  "/app",
  "/app/modules",
  "/app/owe-no",
  "/app/todo",
  "/app/todo/my",
  "/app/todo/new",
  "/app/todo/requests",
  "/app/settings",
  "/app/settings/notifications",
  "/app/settings/devices",
  "/app/settings/changelog",
];

test("every /app view fits 390 px without a sideways scroll", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });

  for (const path of APP_VIEWS) {
    const response = await page.goto(path);
    expect(response?.status(), `${path} should render`).toBe(200);

    const measured = await page.evaluate(() => {
      const root = document.documentElement;
      // The page itself must not scroll sideways, and no box that owns a
      // horizontal scrollbar may be scrolling. A negative margin into the
      // page's own padding is optical alignment, not a scroll.
      const scrollers = [...document.querySelectorAll("body *")]
        .filter((element) => {
          const style = getComputedStyle(element);
          if (style.display === "none" || style.position === "fixed") return false;
          if (style.overflowX !== "auto" && style.overflowX !== "scroll") return false;
          return element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1;
        })
        .map((element) => ({
          box: element.className || element.tagName,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
        }));
      return { documentWidth: root.scrollWidth, viewportWidth: root.clientWidth, scrollers };
    });

    expect(measured.documentWidth, `${path} overflows the viewport`).toBeLessThanOrEqual(
      measured.viewportWidth + 1,
    );
    expect(measured.scrollers, `${path} has a horizontal scroller`).toEqual([]);
  }
});

const TARGETS: Record<string, string[]> = {
  "/app": [".app-tabs .app-tab", ".app-fab", ".app-widget"],
  "/app/modules": [".app-tabs .app-tab", ".app-mod-card"],
  "/app/settings": [".app-tabs .app-tab", ".app-settings-link", ".app-settings-select", ".app-btn"],
  "/app/todo": [".app-tabs .app-tab", ".app-todo-task-state", ".app-todo-pill"],
};

test("primary targets reach 44 px and the keyboard focus ring is visible", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });

  for (const [path, selectors] of Object.entries(TARGETS)) {
    await page.goto(path);
    for (const selector of selectors) {
      const targets = page.locator(selector);
      const count = await targets.count();
      for (let index = 0; index < count; index++) {
        const target = targets.nth(index);
        if (!(await target.isVisible())) continue;
        const box = await target.boundingBox();
        expect(box, `${path} ${selector}[${index}] has no box`).not.toBeNull();
        const label = `${path} ${selector}[${index}]`;
        expect(box!.width, `${label} is narrower than 44 px`).toBeGreaterThanOrEqual(44);
        expect(box!.height, `${label} is shorter than 44 px`).toBeGreaterThanOrEqual(44);
      }
    }
  }

  // A keyboard visitor can see where they are: the ring is not removed.
  await page.goto("/app");
  await page.keyboard.press("Tab");
  const focus = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active) return null;
    const style = getComputedStyle(active);
    return {
      tag: active.tagName,
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth) || 0,
      boxShadow: style.boxShadow,
    };
  });
  expect(focus).not.toBeNull();
  expect(
    focus!.outlineStyle !== "none" && (focus!.outlineWidth >= 2 || focus!.boxShadow !== "none"),
    `focused ${focus!.tag} has no visible ring`,
  ).toBe(true);
});
