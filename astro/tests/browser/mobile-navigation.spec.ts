import { test, expect, type Locator, type Page } from '@playwright/test';

const menuLinks = [
  ['Home', '/'],
  ['About Us', '/about'],
  ['Our Team', '/team'],
  ['Events', '/events'],
  ['Displays', '/displays'],
  ['Placemaking', '/visual-storytelling'],
  ['Workshops', '/workshops'],
  ['Our Capabilities', '/capabilities'],
  ['Gallery', '/gallery'],
  ['Blog', '/blog'],
] as const;

const navigation = (page: Page) => page.getByRole('navigation', { name: 'Primary' });
const menuToggle = (page: Page) => navigation(page).getByLabel('Toggle menu');
const menuPanel = (page: Page) => navigation(page).locator('#mobile-menu-panel');

async function waitForNavigationReady(page: Page) {
  await expect(page.locator('dialog.site-loader')).toBeHidden({ timeout: 8_000 });
  const navbarIsland = page.locator('astro-island').filter({ has: navigation(page) });
  await expect(navbarIsland).not.toHaveAttribute('ssr', '');
}

async function openMenu(page: Page) {
  await menuToggle(page).tap();
  await expect(menuToggle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(menuPanel(page)).toBeVisible();
}

async function expectMenuClosed(page: Page) {
  await expect(menuPanel(page)).toBeHidden();
  await expect(menuToggle(page)).toHaveAttribute('aria-expanded', 'false');
}

async function scrollPastHomepageHero(page: Page) {
  await page.locator('#why-us-heading').scrollIntoViewIfNeeded();
  const contactBar = page.locator('#stickyMobileCTA');
  await expect(contactBar).toHaveClass(/\bshow\b/);
  await expect.poll(async () => {
    const rect = await contactBar.boundingBox();
    return rect ? Math.round(rect.y + rect.height) : null;
  }).toBe(page.viewportSize()!.height);
  return contactBar;
}

async function tapToPage(page: Page, link: Locator, path: string) {
  // At short landscape heights the menu must scroll before the last links can be tapped.
  await link.scrollIntoViewIfNeeded();
  await expect(link).toBeInViewport();
  const destination = (url: URL) => url.pathname === path && !url.search && !url.hash;
  const origin = new URL(page.url()).origin;
  const [response] = await Promise.all([
    page.waitForResponse(response => {
      const request = response.request();
      const url = new URL(response.url());
      return request.isNavigationRequest() && request.frame() === page.mainFrame()
        && url.origin === origin && destination(url);
    }, { timeout: 10_000 }),
    link.tap({ timeout: 5_000 }),
  ]);
  expect(response.status()).toBe(200);
  await expect(page).toHaveURL(url => url.origin === origin && destination(url));
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
  await waitForNavigationReady(page);
  await expectMenuClosed(page);
}

test.describe.configure({ mode: 'parallel' });
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', route => {
    const request = route.request();
    return new URL(request.url()).origin === baseURL && request.method() === 'GET'
      ? route.continue()
      : route.abort();
  });
});

for (const [width, height] of [[390, 844], [844, 390]]) {
  for (const position of ['hero', 'scrolled'] as const) {
    test.describe(`homepage ${position} menu at ${width} × ${height}`, () => {
      test.use({ viewport: { width, height } });

      for (const [label, path] of menuLinks.filter(([, path]) => path !== '/')) {
        test(`${label} opens ${path}`, async ({ page }) => {
          await page.goto('/');
          await waitForNavigationReady(page);
          if (position === 'scrolled') {
            await scrollPastHomepageHero(page);
          }
          await expect(navigation(page)).toHaveAttribute('data-nav-pos', position === 'hero' ? 'bottom' : 'top');
          await openMenu(page);
          await expect(menuPanel(page).getByRole('link')).toHaveText(menuLinks.slice(1).map(([name]) => name));
          await tapToPage(page, menuPanel(page).getByRole('link', { name: label, exact: true }), path);
        });
      }
    });
  }
}

test('inner-page menu links, contact button, and browser Back work together', async ({ page }) => {
  await page.goto('/about');
  await waitForNavigationReady(page);
  await openMenu(page);
  await expect(menuPanel(page).getByRole('link', { name: 'About Us', exact: true })).toHaveCount(0);
  await tapToPage(page, menuPanel(page).getByRole('link', { name: 'Our Team', exact: true }), '/team');
  await openMenu(page);
  await tapToPage(page, menuPanel(page).getByRole('link', { name: 'Home', exact: true }), '/');
  await tapToPage(page, navigation(page).getByRole('link', { name: "Let's Create" }), '/contact');

  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname === '/');
  await waitForNavigationReady(page);
  await expectMenuClosed(page);

  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname === '/team');
  await waitForNavigationReady(page);
  await expectMenuClosed(page);
  await openMenu(page);
  await tapToPage(page, menuPanel(page).getByRole('link', { name: 'About Us', exact: true }), '/about');
});

test('homepage skip link and linked events section support fragments and Back', async ({ page }) => {
  await page.goto('/');
  await waitForNavigationReady(page);
  const skipLink = page.getByRole('link', { name: 'Skip to main content' });
  await skipLink.focus();
  await skipLink.press('Enter');
  await expect(page).toHaveURL(url => url.pathname === '/' && url.hash === '#main-content');
  await expect(page.locator('#main-content')).toBeFocused();

  await tapToPage(page, page.getByRole('link', { name: 'Explore Corporate Events', exact: true }), '/events');
  await page.getByRole('link', { name: 'View Success Stories', exact: true }).tap();
  await expect(page).toHaveURL(url => url.pathname === '/events' && url.hash === '#case-studies');
  await expect(page.locator('#case-studies')).toBeInViewport();
  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname === '/events' && !url.hash);
  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname === '/' && url.hash === '#main-content');
  await waitForNavigationReady(page);
  await expectMenuClosed(page);
});

test('homepage menu dismisses on Escape, outside tap and toggle', async ({ page }) => {
  await page.goto('/');
  await waitForNavigationReady(page);
  await openMenu(page);
  await page.keyboard.press('Escape');
  await expectMenuClosed(page);
  await expect(menuToggle(page)).toBeFocused();

  await openMenu(page);
  const viewport = page.viewportSize()!;
  await page.touchscreen.tap(viewport.width - 4, 4);
  await expectMenuClosed(page);

  await openMenu(page);
  await menuToggle(page).tap();
  await expectMenuClosed(page);
  await expect(page).toHaveURL(url => url.pathname === '/' && !url.hash);
});

test('the sticky contact bar works after closing the landscape menu', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  await waitForNavigationReady(page);
  const contactBar = await scrollPastHomepageHero(page);
  await expect(contactBar).toBeVisible();
  await openMenu(page);
  await expect(contactBar).toBeHidden();
  await menuToggle(page).tap();
  await expectMenuClosed(page);
  await expect(contactBar).toBeVisible();

  await tapToPage(page, contactBar.getByRole('link', { name: 'Start the Conversation' }), '/contact');
});
