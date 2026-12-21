'use strict';
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  try {
    const page = await browser.newPage({ offline: true, hasTouch: true, viewport: { width: 390, height: 790 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
    page.setDefaultTimeout(12000);
    await page.goto(pathToFileURL(resolve(__dirname, '../dist/index.html')).href);
    const dialog = page.locator('#challenge');
    const area = dialog.locator('.ch-image');
    const result = dialog.locator('.ch-result');
    const act = dialog.locator('.ch-act');
    const key = k => page.keyboard.press(k);
    const open = async (action, portrait = false) => {
      assert.ok(await page.evaluate(({ action, portrait }) => {
        const [width, height] = portrait ? [90, 160] : [160, 90];
        // A white right half appears after 800 ms. The synthetic event is
        // deliberately independent of the separate motion detection tests.
        const frames = Array.from({ length: 17 }, (_, i) => {
          const data = new Uint8ClampedArray(width * height * 4);
          for (let p = 0; p < width * height; p++) {
            if (i >= 8 && p % width >= width / 2) data.fill(255, p * 4, p * 4 + 3);
            data[4 * p + 3] = 255;
          }
          return { width, height, t: i / 10, data };
        });
        const event = { start: 0, end: 1.6, t: .8, x: .75, y: .5, kind: 'localized' };
        return TakeoverChallenge.open({
          frames, event, model: 'CLIP', observation: '<button>Never show raw caption</button>',
          plan: { title: 'Light on a surface', question: 'Which part changes brightness?',
            explanation: 'Changing brightness can look like movement.', action }
        });
      }, { action, portrait }));
      assert.ok(await dialog.isVisible());
      assert.ok(await dialog.evaluate(d => d.matches(':modal') && d.scrollWidth <= d.clientWidth));
    };

    await open('compare');
    assert.equal(await dialog.locator('.ch-caption button').count(), 0);
    assert.equal(await dialog.locator('.ch-caption').textContent(), 'CLIP suggested the activity. Check it against the recording.');
    assert.ok(!(await dialog.textContent()).includes('Never show raw caption'));
    assert.equal(await area.getAttribute('role'), 'slider');
    await key('ArrowRight');
    assert.equal(await area.getAttribute('aria-valuenow'), '52');
    await key('End');
    assert.equal(await area.getAttribute('aria-valuenow'), '100');
    const box = await area.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 50);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 4, box.y + 50, { steps: 4 });
    await page.mouse.up();
    assert.ok(Math.abs(+await area.getAttribute('aria-valuenow') - 25) < 1);
    await act.click();
    assert.equal(await result.textContent(), '50.0% of pixels changed');
    const pixel = () => area.locator('canvas').first().evaluate(c => Array.from(c.getContext('2d').getImageData(120, 50, 1, 1).data));
    assert.deepEqual(await pixel(), [255, 190, 60, 255]);
    await act.click();
    assert.deepEqual(await pixel(), [255, 255, 255, 255], 'The overlay must not mutate the decoded frames');
    await key('Escape');
    assert.equal(await dialog.count(), 0);

    await open('locate', true);
    const portrait = await area.boundingBox();
    assert.ok(Math.abs(portrait.width / portrait.height - 9 / 16) < .005);
    await page.touchscreen.tap(portrait.x + .75 * portrait.width, portrait.y + portrait.height / 2);
    assert.match(await result.textContent(), /^Within 0.5%/);
    assert.ok(await dialog.locator('.ch-peak').isVisible());
    await dialog.locator('.ch-extra').click();
    assert.equal(await area.getAttribute('role'), 'slider');
    await act.click();
    await area.focus();
    await key('ArrowLeft');
    await key('Enter');
    assert.match(await result.textContent(), /^13%/);
    await dialog.locator('.ch-close').click();

    await open('timing');
    await key('Space');
    assert.equal(await act.textContent(), 'Stop');
    await key('Space');
    assert.match(await result.textContent(), /ms early/);
    const [mine, target] = (await dialog.locator('.ch-times span').allTextContents()).map(s => +s.match(/[\d.]+/)[0]);
    assert.equal(parseInt(await result.textContent()), Math.round(1000 * (target - mine)));
    assert.equal(await area.getAttribute('role'), 'slider');
    await act.click();
    await area.tap();
    assert.match(await result.textContent(), /ms early/);
    await act.click();
    await page.getByText('Time ran out', { exact: true }).waitFor();
    await act.click();
    await page.evaluate(() => document.getElementById('clear').click());
    assert.equal(await dialog.count(), 0);
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 660 });
      await open('compare');
      assert.equal(await dialog.count(), 1);
    }
    await page.evaluate(() => TakeoverChallenge.close());
    assert.equal(await dialog.count(), 0);
    assert.deepEqual(errors, []);
    console.log('Challenge wipe, difference pixels, touch location, keyboard timing, cancellation and responsive layout passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
