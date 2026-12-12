import { expect, test } from "@playwright/test";
import { fixtures, type Fixtures } from "./global-setup";
import { E2E_BASE_URL } from "./target";

/**
 * The installable web client on a phone, end to end: the PWA is confined to
 * `/app`, Android never gets the web app, iOS keeps the public landing and
 * opens `/app` from it, the offline shell loads without a session, and no
 * screen scrolls sideways at 390 px. A unit test can prove the layout contract;
 * only a real browser can prove the redirect, the cookie and the rendered
 * manifest.
 */

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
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

test("Android only sees the app: the deep link and the APK, never /app", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: ANDROID, baseURL: E2E_BASE_URL });
  const page = await context.newPage();
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "027Apps for Android" })).toBeVisible();
  await expect(page.locator('a[href="zero27apps://open"]')).toBeVisible();
  expect(await page.locator('a[href*="/app"]').count()).toBe(0);

  // `/app` is not served to Android either: the edge sends the navigation to
  // this entry before anything renders.
  await page.goto("/app");
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByRole("heading", { name: "027Apps for Android" })).toBeVisible();
  expect(await page.locator('a[href*="/app"]').count()).toBe(0);

  // The worker and the manifest are not pages: they keep answering.
  expect((await page.request.get("/app/sw.js", { maxRedirects: 0 })).status()).toBe(200);
  expect((await page.request.get("/app/manifest.webmanifest", { maxRedirects: 0 })).status()).toBe(
    200,
  );

  await context.close();
});

test("iOS with a session keeps the public landing and opens /app from it", async ({
  browser,
  page,
}) => {
  await signIn(page);
  const storageState = await page.context().storageState();

  const context = await browser.newContext({
    userAgent: IPHONE,
    storageState,
    baseURL: E2E_BASE_URL,
  });
  const iphone = await context.newPage();
  await iphone.goto("/");

  // `/` is the public site for everyone, signed in included: it never sends the
  // visitor to `/app`. The hero is how a member opens the web client.
  expect(new URL(iphone.url()).pathname).toBe("/");
  await expect(iphone.getByRole("heading", { level: 1 })).toContainText("The app for");

  await Promise.all([
    iphone.waitForURL(/\/app$/),
    iphone.getByRole("link", { name: "Open /app and install it" }).click(),
  ]);
  await expect(iphone.getByRole("navigation", { name: "Main navigation" })).toBeVisible();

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
