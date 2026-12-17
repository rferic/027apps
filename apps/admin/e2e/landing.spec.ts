import { expect, test } from "@playwright/test";

/**
 * The public landing on a phone: no hidden horizontal scroll anywhere, and the
 * hero's tab strip usable with a tap and with the keyboard.
 *
 * A unit test cannot prove layout, and the owner reported a sideways scroll the
 * document itself did not show (`documentElement.scrollWidth` equalled
 * `clientWidth` while the tab strip and the command block scrolled inside).
 */

const PHONE_WIDTHS = [320, 360, 375, 390, 412, 430];
const PAGES = ["/", "/self-host"];

/** Dismisses the cookie notice so it never counts as page content. */
async function openLanding(page: import("@playwright/test").Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(path);
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.isVisible().catch(() => false)) await gotIt.click();
  await page.evaluate(() => document.fonts.ready);
}

test.describe("public landing on a phone", () => {
  for (const path of PAGES) {
    test(`${path} never scrolls sideways`, async ({ page }) => {
      for (const width of PHONE_WIDTHS) {
        await openLanding(page, path, width);

        const measured = await page.evaluate(() => {
          const root = document.documentElement;
          // Every box wider than the space it was given, except a code block
          // that is meant to scroll inside its own frame.
          const overflowing = [...document.querySelectorAll("body *")]
            .filter((element) => {
              const style = getComputedStyle(element);
              if (style.display === "none" || style.position === "fixed") return false;
              if (element.closest("pre") && style.overflowX !== "visible") return false;
              return element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1;
            })
            .map((element) => ({
              box: element.className || element.tagName,
              scrollWidth: element.scrollWidth,
              clientWidth: element.clientWidth,
            }));
          return {
            documentWidth: root.scrollWidth,
            viewportWidth: root.clientWidth,
            overflowing,
          };
        });

        expect(measured.documentWidth, `${path} at ${width}px overflows the viewport`).toBe(
          measured.viewportWidth,
        );
        expect(measured.overflowing, `${path} at ${width}px has a scrolling box`).toEqual([]);
      }
    });
  }

  test("the seven hero tabs fit, select and move with the keyboard", async ({ page }) => {
    await openLanding(page, "/", 390);

    const tabs = page.locator('[role="tab"]');
    await expect(tabs).toHaveCount(7);
    const labels = ["Overview", "OweNo", "NotNow", "Finances", "Categories", "Members", "Modules"];
    await expect(tabs).toHaveText(labels.map((label) => new RegExp(label)));

    // The strip itself is not a horizontal scroller, and every tab is inside it.
    const strip = page.locator(".hero-tablist");
    const stripBox = await strip.boundingBox();
    const scrolls = await strip.evaluate((element) => element.scrollWidth > element.clientWidth + 1);
    expect(scrolls).toBe(false);
    for (let index = 0; index < labels.length; index++) {
      const box = await tabs.nth(index).boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(stripBox!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(stripBox!.x + stripBox!.width + 1);
    }

    // A tap shows that tab's panel and hides the others.
    for (let index = 0; index < labels.length; index++) {
      await tabs.nth(index).click();
      await expect(tabs.nth(index)).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toHaveCount(1);
    }

    // Arrow keys, Home and End walk the strip and take the focus with them.
    await tabs.first().click();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(tabs.last()).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.first()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(tabs.first()).toBeFocused();

    // The module tabs keep their package logo.
    await expect(page.locator(".hero-tab-logo svg")).toHaveCount(3);
  });
});

/**
 * The AI integration page explains each client behind a card. The guide is a
 * native modal dialog: it must open with the chosen client, switch its variant
 * without closing, and close with Escape and with a backdrop click, handing the
 * focus back to the card that opened it.
 */
test.describe("AI integration guide", () => {
  test("opens the chosen client, switches the variant and closes with Escape or a backdrop click", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/integrations/ai");
    const gotIt = page.getByRole("button", { name: "Got it" });
    if (await gotIt.isVisible().catch(() => false)) await gotIt.click();

    await expect(page.locator(".client-card")).toHaveCount(7);
    const claudeCard = page.locator(".client-card", { hasText: "Claude" });
    const dialog = page.getByRole("dialog");

    // The keyboard opens the guide, like a tap.
    await claudeCard.focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Connect Claude" })).toBeVisible();
    await expect(
      dialog.getByText("Open Settings → Connectors → Add custom connector."),
    ).toBeVisible();

    // The selector swaps the steps without closing the dialog.
    await dialog.getByRole("button", { name: "Claude Code" }).click();
    await expect(dialog.getByText(/claude mcp add --transport http 027apps/)).toBeVisible();
    await expect(
      dialog.getByText("Open Settings → Connectors → Add custom connector."),
    ).toHaveCount(0);

    // Escape closes and hands the focus back to the card.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(claudeCard).toBeFocused();

    // A click on the backdrop (outside the box) also closes.
    await page.locator(".client-card", { hasText: "Cursor" }).click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(4, 4);
    await expect(dialog).toBeHidden();

    // Orca keeps Cursor and opens its own inherited-servers guide.
    await page.locator(".client-card", { hasText: "Orca" }).click();
    await expect(dialog.getByRole("heading", { name: "Connect Orca" })).toBeVisible();
    await expect(dialog.getByText(/Open Settings → MCP servers/)).toBeVisible();
    await expect(dialog.getByText(/claude mcp add --transport http 027apps/)).toBeVisible();
    await expect(dialog.getByText(/orca mcp list/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
});
