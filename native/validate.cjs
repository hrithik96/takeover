const assert = require('node:assert/strict');
const {execFileSync, spawnSync} = require('node:child_process');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');

const temp = mkdtempSync(join(tmpdir(), 'vision-test-'));
const bin = join(temp, 'pose');
try {
  execFileSync('swiftc', [join(__dirname, 'Pose.swift'), '-o', bin], {stdio: 'inherit'});
  const usage = spawnSync(bin, [], {encoding: 'utf8'});
  assert.equal(usage.status, 1);
  assert.match(usage.stderr, /Usage/);
  assert.equal(usage.stdout, '');
  for (const [name, width, height, count, dt] of [
    ['jump', 640, 360, 83, 1/30],
    ['example', 1000, 528, 339, 1001/30000],
    ['second', 1000, 528, 210, 1001/30000],
  ]) {
    const input = join(__dirname, '../examples', `${name}.mp4`);
    const data = JSON.parse(execFileSync(bin, [input], {maxBuffer: 16*1024*1024}));
    assert.deepEqual([data.width, data.height, data.frames.length], [width, height, count]);
    let upright = 0, bodies = 0, hands = 0, tips = 0;
    data.frames.forEach(({t, body, hands: observations}, i) => {
      assert.ok(Math.abs(t - i*dt) < 0.0001, `${name} timestamp ${i}`);
      assert.ok(Array.isArray(observations) && observations.length <= 2);
      for (const pose of [body, ...observations]) {
        assert.equal(Object.getPrototypeOf(pose), Object.prototype);
        for (const point of Object.values(pose)) {
          assert.equal(point.length, 3);
          assert.ok(point.every(v => Number.isFinite(v) && v >= 0 && v <= 1));
          assert.ok(point[2] > 0);
        }
      }
      if (Object.keys(body).length) bodies++;
      if (observations.length) hands++;
      if (body.nose?.[1] < body.leftAnkle?.[1]) upright++;
      if (observations.some(h => h.indexTip?.[2] >= 0.5)) tips++;
    });
    console.log(`${name} (${count} frames) body ${bodies}, hand ${hands}, index tip >= 0.5 ${tips}`);
    if (name === 'jump') assert.ok(upright > count/2, 'Expected nose above ankle in jump');
    else assert.ok(tips > 0, 'Expected an index fingertip in carom');
  }
} finally {
  rmSync(temp, {recursive: true, force: true});
}
