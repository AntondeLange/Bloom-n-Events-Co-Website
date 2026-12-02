import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const socialSections = [
  { id: 'linkedin', name: 'LinkedIn', profile: 'https://www.linkedin.com/company/bloom-n-events-co/' },
  { id: 'instagram', name: 'Instagram', profile: 'https://www.instagram.com/bloomneventsco/' },
  { id: 'facebook', name: 'Facebook', profile: 'https://www.facebook.com/bloomneventsco/' },
];

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test('Blog section links reach each feed and profile links work when embeds fail', async ({ page, context, baseURL }) => {
  await context.route('**/*', route => {
    const url = route.request().url();
    if (new URL(url).origin === baseURL) return route.continue();
    if (socialSections.some(({ profile }) => profile === url)) {
      return route.fulfill({ contentType: 'text/plain', body: 'Mock social profile' });
    }
    return route.abort();
  });

  await page.goto('/blog');
  const navigation = page.getByRole('navigation', { name: 'Page sections' });
  await expect(page.locator('astro-island').filter({ has: navigation })).not.toHaveAttribute('ssr', '');

  for (const { id, name, profile } of socialSections) {
    await test.step(name, async () => {
      const section = page.getByRole('region', { name, exact: true });
      await navigation.getByRole('link', { name, exact: true }).tap();
      await expect(page).toHaveURL(url => url.hash === `#${id}`);
      await expect(section).toBeFocused();

      const profileLink = section.getByRole('link', { name: new RegExp(name) });
      await expect(profileLink).toHaveAttribute('href', profile);
      const [popup] = await Promise.all([page.waitForEvent('popup'), profileLink.tap()]);
      await expect(popup).toHaveURL(profile);
      await popup.close();
    });
  }
});

test('production CSP allows LinkedIn and Facebook widget stylesheet fetches', async ({ page, baseURL }) => {
  const config = JSON.parse(readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8'));
  const securityHeaders = config.headers.find(({ source }: { source: string }) => source === '/(.*)').headers;
  const policy = securityHeaders.find(({ key }: { key: string }) => key.toLowerCase() === 'content-security-policy').value;

  const widgetStyles = [
    'https://widgets.sociablekit.com/linkedin-page-posts/new/dist/test.css',
    'https://widgets.sociablekit.com/facebook-profile/new/dist/test.css',
  ];
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (widgetStyles.includes(url)) {
      return route.fulfill({
        contentType: 'text/css',
        headers: { 'access-control-allow-origin': '*' },
        body: '.post { color: black; }',
      });
    }
    if (url === `${baseURL}/blog`) {
      const response = await route.fetch();
      return route.fulfill({
        response,
        headers: { ...response.headers(), 'content-security-policy': policy },
      });
    }
    return new URL(url).origin === baseURL ? route.continue() : route.abort();
  });

  await page.goto('/blog');
  for (const url of widgetStyles) {
    const response = await page.evaluate(async stylesheet => {
      const result = await fetch(stylesheet);
      return { status: result.status, contentType: result.headers.get('content-type') };
    }, url);
    expect(response).toEqual({ status: 200, contentType: 'text/css' });
  }
});
