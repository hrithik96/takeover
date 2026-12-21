'use strict';
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
for (const name of ['moments', 'tracks', 'shorttrack', 'flow', 'forecast']) require('../src/' + name + '.js');
const find = TakeoverForecast.find;
const event = { kind: 'localized', x: .5, y: .5, t: .8, start: 0, end: 1.6 };

function synthetic(mode = 'single', width = 240, height = 135) {
  return Array.from({ length: 17 }, (_, i) => {
    const data = new Uint8ClampedArray(width * height * 4);
    const x = width * (mode === 'step' ? (i < 8 ? .3 : .7) : .14 + .045 * i);
    const y = height * .5 - (mode === 'twinned' ? width * .05 : 0);
    const visible = !(mode === 'hidden' && i >= 6 && i <= 10)
      && !['still', 'pan', 'exposure', 'blank'].includes(mode);
    const offset = mode === 'cut' && i >= 8 ? 130 : mode === 'exposure' ? i * 5 : mode === 'blank' ? -150 : 0;
    for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
      const p = (row * width + col) * 4;
      const a = col + (mode === 'pan' ? i * 6 : 0), b = row + (mode === 'pan' ? i * 4 : 0);
      const shade = 45 + 24 * Math.sin(.29 * a) * Math.sin(.21 * b) + 12 * Math.cos(.2 * a + .31 * b);
      const disc = (cx, cy) => (col - cx) ** 2 + (row - cy) ** 2 < (width * .035) ** 2;
      const ball = visible && (disc(x, y) || (mode === 'twinned' && disc(x, y + width * .1))
        || (mode === 'twins' && disc(width - x, y)));
      data[p] = (ball ? 235 : shade) + offset;
      data[p + 1] = (ball ? 200 : shade + 5) + offset;
      data[p + 2] = (ball ? 90 : shade + 10) + offset;
      data[p + 3] = 255;
    }
    return { width, height, t: i / 10, data, x, y };
  });
}

function check(frames, path, centre, tolerance) {
  assert.ok(path, 'expected a measured path');
  const { points, start, stop, end, radius } = path;
  assert.equal(start, points[0].t);
  assert.equal(end, points.at(-1).t);
  const pivot = points.findIndex(p => p.t === stop);
  assert.ok(pivot >= 3 && points.length - pivot >= 4);
  assert.ok(end - stop >= .299999 && end - stop <= .700001);
  assert.ok(radius > 0 && radius < 1);
  const first = frames.findIndex(f => f.t === start);
  let worst = 0;
  for (const [i, point] of points.entries()) {
    const frame = frames[first + i];
    assert.equal(point.t, frame.t);
    assert.ok(point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1);
    const { x, y } = centre(frame);
    const error = Math.hypot(point.x * frame.width - x, point.y * frame.height - y);
    assert.ok(error <= tolerance, 'missed centre at ' + point.t + 's by ' + error + ' px');
    worst = Math.max(worst, error);
  }
  return worst;
}

for (const [w, h] of [[240, 135], [144, 256], [320, 180], [192, 108]]) {
  const frames = synthetic('single', w, h);
  check(frames, find(frames, event), f => f, 1.5);
}
const frames = synthetic();
const original = structuredClone(frames);
const path = find(frames, event);
assert.deepEqual(find(frames, event), path);
const interior = { ...event, start: .1, end: 1.5 };
const cropped = find(frames.slice(1, -1), interior);
check(frames, cropped, f => f, 1.5);
assert.deepEqual(find(frames, interior), cropped);
assert.deepEqual(frames, original);
const irregular = frames.map((f, i) => ({ ...f, t: f.t + .007 * (i % 2) }));
check(irregular, find(irregular, event), f => f, 1.5);
for (const mode of ['twinned', 'hidden', 'step', 'pan', 'cut', 'blank', 'still', 'exposure']) {
  assert.equal(find(synthetic(mode), event), null, mode);
}
const crossing = find(synthetic('twins'), event);
assert.ok(!crossing || crossing.end < .8 || crossing.start > .8, 'identity ambiguous at the crossing');
for (const bad of [null, {}, { ...event, kind: 'distributed' }, { ...event, x: -1 },
  { ...event, t: NaN }, { ...event, end: .4 }, { ...event, start: 1 }]) {
  assert.equal(find(frames, bad), null);
}
for (const bad of [null, [], frames.slice(0, 6), frames.toReversed(), frames.with(3, null),
  frames.with(3, frames[2]), frames.filter((_, i) => i !== 8),
  frames.with(4, { ...frames[4], width: 300 }), frames.with(4, { ...frames[4], data: new Uint8Array(4) })]) {
  assert.equal(find(bad, event), null);
}
console.log('Forecast synthetic and input validation passed');

// Independent colour masks for the orange and lime balls in these two recordings.
// They are specific to the fixtures and never used by the runtime.
function ballCentre({ width, data }, orange) {
  let x = 0, y = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (orange ? r > 173 && g > 83 && g < 165 && r - g > 32 : g > 152 && g - b > 78 && g - r > 4) {
      n++;
      x += (i / 4) % width + .5;
      y += Math.floor(i / 4 / width) + .5;
    }
  }
  assert.ok(n > 90 && n < 360, 'mask did not isolate a ball');
  return { x: x / n, y: y / n };
}

if (process.argv.includes('--real')) for (const id of ['0011', '0020']) {
  const width = 320, height = 180, size = width * height * 4;
  const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', join(__dirname, '../examples', id + '.mp4'),
    '-vf', 'fps=10,scale=320:180', '-t', '10', '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'], { maxBuffer: 32e6 });
  assert.equal(pixels.length % size, 0);
  const samples = Array.from({ length: pixels.length / size }, (_, i) => ({
    t: i / 10, width, height, data: new Uint8ClampedArray(pixels.buffer, pixels.byteOffset + i * size, size)
  }));
  const peak = TakeoverMoments.detect(samples)[0];
  const track = find(samples, peak);
  const worst = check(samples, track, f => ballCentre(f, id === '0011'), 3);
  // A second valid component can win on the same ball. Verify both against
  // the independent colour mask, including the exact frames used for scoring.
  const window = samples.filter(f => f.t >= peak.start && f.t <= peak.end);
  const local = find(window, peak);
  const localWorst = check(window, local, f => ballCentre(f, id === '0011'), 3);
  assert.equal(local.stop, track.stop);
  assert.equal(local.end, track.end);
  assert.ok(Math.abs(local.start - track.start) <= .100001, 'lead differs by more than one sample');
  for (const point of local.points) {
    const other = track.points.find(p => p.t === point.t);
    if (other) assert.ok(Math.hypot((point.x-other.x)*width, (point.y-other.y)*height) <= 3,
      'window changed the measured centre at ' + point.t);
  }
  console.log(id, 'window maximum distance to mask centre', localWorst.toFixed(2), 'px');
  if (id === '0020') {
    const pivot = track.points.find(p => p.t === track.stop);
    assert.ok(pivot.x > track.points[0].x && pivot.x > track.points.at(-1).x, 'missed direction reversal');
  }
  console.log(id, track.points.length, 'samples, maximum distance to mask centre', worst.toFixed(2), 'px');
}
