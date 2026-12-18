// A browser may decline a fit when its video decoder produces different samples.
// Exercise the actual action offered, and always check a known recorded path.
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ offline: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
    await page.goto(pathToFileURL(resolve(__dirname, '../dist/index.html')).href);
    const click = id => page.click('#' + id);
    const text = id => page.textContent('#' + id);
    for (const id of ['ramp', 'magnet']) {
      await page.waitForSelector('#explore');
      await click('quickLibrary');
      await click(id);
      await page.waitForSelector('#explore');
      const action = await text('primary');
      console.log(browser.version(), id, action);
      await click('primary');
      await page.waitForSelector('#overlay');
      if (id === 'ramp' && action === 'Try a change') {
        await click('primary');
        await page.waitForSelector('#compare');
        assert.equal(await text('flag'), 'Trajectory overlay');
      } else {
        assert.equal(action, 'Drag through time');
        assert.equal(await text('flag'), 'Recorded motion');
        await page.locator('#overlay').press('ArrowRight');
        assert.match(await text('powerRead'), /Sample 2\b/);
        assert.ok(await page.isHidden('#compare'));
      }
      await click('back');
      assert.deepEqual(errors, []);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
