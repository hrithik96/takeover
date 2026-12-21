'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  try {
    const page = await browser.newPage({ offline: true, hasTouch: true, viewport: { width: 1200, height: 850 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
    page.setDefaultTimeout(25000);
    await page.goto(pathToFileURL(resolve(__dirname, '../dist/index.html')).href);
    const file = { name: 'private-test-recording.mp4', mimeType: 'video/mp4',
      buffer: readFileSync(resolve(__dirname, '../examples/0011.mp4')) };
    const dialog = page.locator('#challenge');
    const area = dialog.locator('.ch-image');
    const result = dialog.locator('.ch-result');
    const act = dialog.locator('.ch-act');
    const phase = mode => dialog.locator('[data-mode="' + mode + '"]').waitFor();
    const fit = async () => assert.ok(await dialog.evaluate(d => {
      const { left, top, right, bottom } = d.getBoundingClientRect();
      return d.matches(':modal') && d.scrollWidth <= d.clientWidth && left >= 0 && top >= 0 &&
        right <= innerWidth && bottom <= innerHeight;
    }), 'dialog should fit without horizontal scrolling');

    // Observe the actual tracker output before rendering. Never supply a test track.
    await page.evaluate(() => {
      const open = TakeoverForecastUI.open;
      TakeoverForecastUI.open = (frames, track) => {
        window.measured = { width: frames[0].width, height: frames[0].height, ...structuredClone(track) };
        return open(frames, track);
      };
    });
    await page.setInputFiles('#file', file);
    await page.click('#forecast');
    await phase('predict');
    await fit();
    assert.ok(!(await page.innerText('body')).includes(file.name));
    const { points, stop, start, end, width, height } = await page.evaluate(() => window.measured);
    const first = points[0], target = points.at(-1), pivot = points.find(p => p.t === stop);
    const error = (x, y) => 100 * Math.hypot((target.x - x) * width, (target.y - y) * height) / Math.hypot(width, height);
    const checkScore = async (x, y) => {
      await phase('answer');
      const miss = error(x, y);
      if (miss < .5) assert.match(await result.textContent(), /^Within 0.5%/);
      else assert.equal(parseFloat(await result.textContent()), +miss.toFixed(1));
      const ratio = (end - stop) / (stop - start);
      const baseline = error(pivot.x + (pivot.x - first.x) * ratio, pivot.y + (pivot.y - first.y) * ratio);
      const lesson = await dialog.locator('.ch-lesson').textContent();
      assert.equal(parseFloat(lesson.match(/([\d.]+)%/)[1]), +baseline.toFixed(1));
      const times = await dialog.locator('.ch-times span').allTextContents();
      assert.ok(times.every(t => t.includes(end.toFixed(2))));
    };

    // Use real Chromium touch cancellation, including pointer capture release.
    const cdp = await page.context().newCDPSession(page);
    const box = await area.boundingBox();
    const marks = area.locator('canvas').last();
    const pixels = () => marks.evaluate(c => c.toDataURL());
    const clue = await pixels();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ x: box.x + 50, y: box.y + 40 }] });
    assert.ok(await pixels() !== clue, 'drag preview missing');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await page.waitForFunction(before => document.querySelector('#challenge .ch-image canvas:last-child').toDataURL() === before, clue);
    await cdp.detach();
    assert.equal(await result.textContent(), 'Your prediction');

    // Check the score against the release position, not the initial press.
    const x = Math.round(box.x + box.width * .35), y = Math.round(box.y + box.height * .75);
    await page.mouse.move(box.x + 20, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 6 });
    await page.mouse.up();
    const mouseScore = () => checkScore((x - box.x) / box.width, (y - box.y) / box.height);
    await mouseScore();
    await dialog.locator('.ch-extra').click();
    await phase('reveal');
    await mouseScore();
    await act.click();
    await phase('predict');
    assert.ok(await pixels() === clue, 'retry must clear the previous guess');
    await act.click();
    await phase('clue');
    await phase('predict');
    await area.focus();
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('ArrowDown');
    assert.match(await result.textContent(), /^Across \d+% · Down \d+%$/);
    await page.keyboard.press('Enter');
    await checkScore(pivot.x - .1, pivot.y + .01);
    await page.keyboard.press('Escape');
    assert.equal(await dialog.count(), 0);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.tap('#forecast');
    assert.equal(await area.getAttribute('data-mode'), 'predict');
    await fit();
    const small = await area.boundingBox();
    await page.touchscreen.tap(small.x + small.width * target.x, small.y + small.height * target.y);
    assert.equal(await area.getAttribute('data-mode'), 'answer');
    await checkScore(target.x, target.y);
    await fit();
    await page.setViewportSize({ width: 568, height: 320 });
    await fit();
    await dialog.locator('.ch-close').tap();
    assert.equal(await dialog.count(), 0);

    // Clear can run during playback when a clip is replaced or the player resets.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.click('#forecast');
    await phase('clue');
    await page.evaluate(() => document.getElementById('clear').click());
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await dialog.count(), 0);
    assert.equal(await page.isVisible('#forecast'), false);
    assert.equal(await page.inputValue('#file'), '');
    assert.equal(await page.getAttribute('#clip', 'src'), null);
    assert.deepEqual(errors, []);
    console.log('Forecast upload, cancellation, drag, replay, scoring, keyboard, touch, small screens, reduced motion and Clear passed offline');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
