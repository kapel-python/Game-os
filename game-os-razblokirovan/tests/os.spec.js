import { test, expect } from '@playwright/test';

async function unlock(page) {
  await page.goto('/');
  await expect(page.locator('#boot-splash')).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page.locator('.pass-title')).toBeVisible();
  await page.keyboard.type('1234');
  await expect(page.locator('[data-app-icon="settings"]').first()).toBeVisible();
}

for (const mobile of [false, true]) {
  test.describe(mobile ? 'touch viewport' : 'desktop', () => {
    test.use(mobile ? { viewport: { width: 393, height: 740 }, hasTouch: true, isMobile: true } : { viewport: { width: 1200, height: 900 } });

    test('battery screen, Home, recent apps and resuming the screen', async ({ page }) => {
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await unlock(page);
      await page.locator('[data-app-icon="settings"]').first().click();
      await page.getByText('Аккумулятор', { exact: true }).click();
      await expect(page.getByText('Режим энергосбережения')).toBeVisible();
      const home = page.getByRole('button', { name: 'Домой', exact: true });
      const box = await home.boundingBox();
      const size = page.viewportSize();
      expect(size.height - (box.y + box.height)).toBeGreaterThanOrEqual(mobile ? 19 : 8);
      await (mobile ? home.tap() : home.press('Enter'));
      await page.getByRole('button', { name: 'Недавние приложения' }).click();
      await page.locator('.sw-card').first().click();
      await expect(page.getByText('Режим энергосбережения')).toBeVisible();
      expect(errors).toEqual([]);
    });
  });
}

test('static Safari keeps game pages and offers a safe external link', async ({ page }) => {
  const apiCalls = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) apiCalls.push(r.url()); });
  await unlock(page);
  await page.locator('[data-app-icon="safari"]').first().click();
  await page.getByRole('button', { name: /Новости$/ }).click();
  await expect(page.getByRole('heading', { name: 'Новости дня' })).toBeVisible();
  await page.getByRole('button', { name: 'Стартовая', exact: true }).click();
  const form = page.locator('.sf-page form');
  const address = form.locator('input');
  await address.fill('https://example.org');
  await address.press('Enter');
  const link = page.getByRole('link', { name: 'Открыть сайт' });
  await expect(link).toHaveAttribute('href', 'https://example.org/');
  await expect(link).toHaveAttribute('target', '_blank');
  expect(apiCalls).toEqual([]);
});

test('a pending story message resumes after reload and is not duplicated', async ({ page }) => {
  await unlock(page);
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('razblokirovan:save'))?.scenario?.pending?.['demo-hello'], { timeout: 10000 });
  await page.reload();
  await expect(page.locator('#boot-splash')).toBeHidden();
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('razblokirovan:save')).chats.unknown?.messages.filter(m => m.text.startsWith('Привет! 👋')).length || 0);
  await expect.poll(count, { timeout: 12000 }).toBe(1);
  await page.reload();
  await expect(page.locator('#boot-splash')).toBeHidden();
  expect(await count()).toBe(1);
});


test('reopening a closing app keeps the latest window visible', async ({ page }) => {
  await unlock(page);
  const icon = page.locator('[data-app-icon="settings"]').first();
  await icon.click();
  await page.getByRole('button', { name: 'Домой', exact: true }).press('Enter');
  const box = await icon.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByText('Аккумулятор', { exact: true })).toBeVisible();
  await page.getByText('Аккумулятор', { exact: true }).click();
  await expect(page.getByText('Режим энергосбережения')).toBeVisible();
});
