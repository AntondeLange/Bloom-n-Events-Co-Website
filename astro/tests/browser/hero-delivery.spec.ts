import { expect, test } from "@playwright/test";

const isHeroVideo = (url: string) => /\/assets\/(?:videos|images)\/bloomn-hero[^/]*\.(?:webm|mp4)$/.test(new URL(url).pathname);

test.use({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75 });

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => {
    const url = route.request().url();
    return new URL(url).hostname === "127.0.0.1" && !isHeroVideo(url)
      ? route.continue()
      : route.abort();
  });
});

for (const closeMode of ["automatic close", "Skip animation"]) {
  test(`home assigns media sources after ${closeMode} and keeps the poster on failure`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "connection", {
        configurable: true, value: { effectiveType: "4g", saveData: false },
      });
      const load = HTMLMediaElement.prototype.load;
      HTMLMediaElement.prototype.load = function () {
        if (this.id === "hero-video") {
          this.dataset.loaderOpenAtLoad = String(Boolean(document.querySelector(".site-loader[open]")));
        }
        return load.call(this);
      };
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (this.id !== "hero-video") return play.call(this);
        this.dataset.autoplayAttempted = "true";
        return Promise.reject(new DOMException("Blocked autoplay in test", "NotAllowedError"));
      };
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });
    const loader = page.locator(".site-loader");
    const video = page.locator("#hero-video");
    await expect(loader).toHaveJSProperty("open", true);
    await expect(video.locator("source[src]")).toHaveCount(0);
    const request = page.waitForRequest((item) => isHeroVideo(item.url()));
    if (closeMode === "Skip animation") await loader.getByRole("button", { name: closeMode }).click();

    await expect(loader).toHaveJSProperty("open", false, { timeout: 6500 });
    await request;
    await expect(video).toHaveAttribute("data-loader-open-at-load", "false");
    await expect(video).toHaveAttribute("data-autoplay-attempted", "true");
    await expect(video).toHaveClass(/opacity-0/);
    await expect(page.locator(".hero-background img")).toBeVisible();
  });
}

for (const preference of ["reduced motion", "data saver"]) {
  test(`home leaves video sources unset with ${preference}`, async ({ page }) => {
    if (preference === "reduced motion") await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript((saveData) => {
      Object.defineProperty(navigator, "connection", {
        configurable: true, value: { effectiveType: "4g", saveData },
      });
    }, preference === "data saver");
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const loader = page.locator(".site-loader");
    if (preference === "data saver") await loader.getByRole("button", { name: "Skip animation" }).click();
    await expect(loader).toHaveJSProperty("open", false, { timeout: 3000 });
    // Let the post-dismiss paint and idle callback (including its timeout) elapse.
    await page.waitForTimeout(1800);
    await expect(page.locator("#hero-video source[src]")).toHaveCount(0);
  });
}

test("About downloads one responsive hero candidate", async ({ page }) => {
  const heroRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("e0293b65-2d54-4611-89fa-b71439ce701d-")) {
      heroRequests.push(request.url());
    }
  });
  await page.goto("/about");
  const hero = page.locator(".hero-image");
  await expect(hero).toHaveJSProperty("complete", true);
  expect(await hero.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const currentSrc = await hero.evaluate((img: HTMLImageElement) => img.currentSrc);
  expect(heroRequests).toEqual([currentSrc]);
});

test("the responsive home poster keeps the full-size lightbox image", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Skip animation" }).click();
  const poster = page.locator(".hero-background img");
  const fallback = await poster.evaluate((img: HTMLImageElement) => img.src);
  await expect(poster).toHaveAttribute("decoding", "async");
  await expect(poster).toHaveAttribute("data-lightbox", "true");
  await poster.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".image-lightbox-img")).toHaveAttribute("src", fallback);
  await page.keyboard.press("Escape");
  await expect(poster).toBeFocused();
});
