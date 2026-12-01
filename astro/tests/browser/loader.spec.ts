import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) =>
    new URL(route.request().url()).hostname === "127.0.0.1"
      ? route.continue()
      : route.abort()
  );
});

test("loader keeps focus out of the covered homepage and Escape releases it", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const loader = page.locator(".site-loader");
  const skip = loader.getByRole("button", { name: "Skip animation" });
  await expect(loader).toHaveJSProperty("open", true);
  await expect(skip).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => {
    const focused = document.activeElement;
    return focused === document.body || Boolean(focused?.closest(".site-loader"));
  })).toBe(true);
  await page.keyboard.press("Escape");
  await expect(loader).toHaveJSProperty("open", false);
  await expect(page.locator("#main-content")).toBeFocused();
});

test("the mobile skip button releases the loader", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Skip animation" }).click();
  await expect(page.locator(".site-loader")).toHaveJSProperty("open", false);
  await expect(page.locator("#main-content")).toBeFocused();
});

test("reduced motion keeps the loader artwork static and releases automatically", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const loader = page.locator(".site-loader");
  await expect(loader).toHaveJSProperty("open", true);
  await expect(loader.locator("svg #butterfly")).toHaveCSS("animation-name", "none");
  await expect(loader).toHaveJSProperty("open", false, { timeout: 2500 });
  await expect(page.getByRole("link", { name: "Start the Conversation" }).first()).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the loader leaves the homepage usable", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".site-loader")).not.toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  });
});
