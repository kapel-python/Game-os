import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

if (!process.env.CHROMIUM_PATH) {
  throw new Error('Set CHROMIUM_PATH to a Chromium or Chrome executable.');
}
const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false } });
let browser;
try {
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--no-proxy-server'] });
  const page = await browser.newPage({ viewport: { width: 393, height: 852 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack));

  for (const path of ['/download', '/download/']) {
    await page.goto(base + path);
    await page.waitForFunction(() => document.querySelector('#status')?.textContent === 'Архив доступен.');
    assert.ok(Number(await page.locator('#count').innerText()) > 40);
    assert.equal(await page.locator('#download').getAttribute('aria-disabled'), null);
  }
  await page.goto(base);
  await page.locator('.lock-hint').waitFor({ state: 'visible', timeout: 20000 });
  await page.locator('.lock-hint').click();
  await page.locator('.pass-key').first().waitFor({ state: 'visible' });
  await page.keyboard.type('1234');
  await page.locator('[data-app-icon="calculator"]').waitFor({ state: 'visible' });
  await page.waitForTimeout(700);

  const apps = ['photos', 'maps', 'calendar', 'health', 'wallet', 'voice', 'calculator', 'settings', 'phone', 'safari', 'messages', 'notes'];
  for (const id of apps) {
    await page.locator(`[data-app-icon="${id}"]`).click();
    const window = page.locator(`.window:has(.app[data-app="${id}"])`);
    await window.waitFor({ state: 'visible' });
    await page.waitForTimeout(500);
    await page.locator('.home-zone').click();
    await window.waitFor({ state: 'hidden' });
    await page.waitForTimeout(150);
  }

  // The weather app is on the second home page.
  await page.getByRole('button', { name: 'Страница 2' }).click();
  await page.waitForTimeout(500);
  await page.locator('[data-app-icon="weather"]').click();
  const weather = page.locator('.window:has(.app[data-app="weather"])');
  await weather.waitFor({ state: 'visible' });
  await page.waitForTimeout(500);
  await page.locator('.home-zone').click();
  await weather.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Страница 1' }).click();
  await page.waitForTimeout(500);

  await page.locator('[data-app-icon="calculator"]').click();
  const calculator = page.locator('.window:has(.app[data-app="calculator"])');
  await calculator.waitFor({ state: 'visible' });
  await page.waitForTimeout(500);
  const zone = await page.locator('.home-zone').boundingBox();
  const x = zone.x + zone.width / 2, y = zone.y + zone.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 65, { steps: 6 });
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, clientX: 196, clientY: 770, bubbles: true })));
  await page.mouse.up();
  await page.waitForTimeout(450);
  assert.equal(await calculator.isVisible(), true, 'cancelled gesture should return to the app');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 100, { steps: 6 });
  await page.mouse.up();
  await calculator.waitFor({ state: 'hidden' });
  await page.locator('[data-app-icon="calculator"]').click();
  await page.waitForTimeout(500);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 100, { steps: 6 });
  await page.waitForTimeout(350);
  await page.mouse.up();
  await page.locator('#L-switcher.on .sw-card').first().waitFor({ state: 'visible' });
  await page.waitForTimeout(450);
  await page.locator('#L-switcher.on .sw-card').first().click();
  await calculator.waitFor({ state: 'visible' });
  await page.waitForTimeout(550);
  await page.locator('.home-zone').click();
  await calculator.waitFor({ state: 'hidden' });

  await page.route('https://r.jina.ai/**', route => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'text/plain', body: 'Title: Reader test\nMarkdown Content:\n# Sample article\n\n[Next](https://example.com/next)' }));
  await page.route('https://example.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Test</title><p>Embedded test page</p>' }));
  await page.locator('[data-app-icon="safari"]').click();
  await page.waitForTimeout(500);
  const search = page.locator('.app[data-app="safari"] input[type="search"]');
  await search.fill('https://example.com/');
  await search.press('Enter');
  const frame = page.locator('.sf-iframe');
  await frame.waitFor({ state: 'visible' });
  assert.equal(await frame.getAttribute('src'), 'https://example.com/');
  await page.frameLocator('.sf-iframe').getByText('Embedded test page').waitFor();
  assert.equal(await page.locator('.sf-web-action').count(), 2);
  await page.getByRole('button', { name: 'Режим чтения' }).click();
  await page.frameLocator('.sf-iframe').getByText('Sample article').waitFor();
  await page.frameLocator('.sf-iframe').getByRole('link', { name: 'Next' }).click();
  await page.waitForFunction(() => document.querySelector('.sf-iframe')?.getAttribute('src') === 'https://example.com/next');

  assert.deepEqual(errors, [], 'Unexpected browser errors');
  console.log(`Browser smoke tests passed: download, ${apps.length + 1} apps, gestures and embedded Safari.`);
} finally {
  await browser?.close();
  await server.close();
}
