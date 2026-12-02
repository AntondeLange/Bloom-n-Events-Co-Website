import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { viewports } from './viewports';

const sitemap = readFileSync(new URL('../../public/sitemap.xml', import.meta.url), 'utf8');
const publicRoutes = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), ([, url]) => new URL(url).pathname);

test('the sitemap includes the homepage and About page', () => {
  expect(publicRoutes).toEqual(expect.arrayContaining(['/', '/about']));
});

for (const path of [...new Set([...publicRoutes, '/contact-success'])]) {
  test(`${path} has no horizontal overflow across viewports`, async ({ page, baseURL }) => {
    await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    await page.setViewportSize({ width: viewports[0][0], height: viewports[0][1] });
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('dialog.site-loader')).toBeHidden({ timeout: 8_000 });
    await expect(page.locator('astro-island').filter({ has: page.locator('#main-navbar') })).not.toHaveAttribute('ssr', '');
    await page.evaluate(async () => { await document.fonts.ready; });

    for (const [width, height] of viewports) {
      await test.step(`${width} × ${height}`, async () => {
        await page.setViewportSize({ width, height });
        const layout = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          document: document.documentElement.scrollWidth,
          body: document.body.scrollWidth,
        }));
        expect.soft(Math.max(layout.document, layout.body), `${path} at ${width} × ${height}`).toBeLessThanOrEqual(layout.viewport + 1);
      });
    }
  });
}

test('About story grids fit after their carousels load on mobile', async ({ page, baseURL }) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/about');

  for (const id of ['workshopCarousel', 'eventCarousel', 'futureCarousel']) {
    await test.step(id, async () => {
      const carousel = page.locator(`#${id}`);
      await carousel.scrollIntoViewIfNeeded();
      await expect(page.locator('astro-island').filter({ has: carousel })).not.toHaveAttribute('ssr', '');
      await carousel.locator('img').first().evaluate((image: HTMLImageElement) => image.decode());
      const layout = await carousel.evaluate(element => {
        const grid = element.closest('.grid')!;
        return {
          gridWidth: grid.clientWidth,
          gridContentWidth: grid.scrollWidth,
          pageWidth: document.documentElement.clientWidth,
          pageContentWidth: document.documentElement.scrollWidth,
        };
      });
      expect.soft(layout.gridContentWidth, `${id} grid width`).toBeLessThanOrEqual(layout.gridWidth + 1);
      expect.soft(layout.pageContentWidth, `${id} page width`).toBeLessThanOrEqual(layout.pageWidth + 1);
    });
  }
});
