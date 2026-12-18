#!/usr/bin/env node
'use strict';
// Rebuild the browser classifier with Node and FFmpeg. See MODEL.md for data terms.
const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

const source = process.argv[2] || join(__dirname, 'carom.webm');
const labels = process.argv[3] || join(__dirname, 'study2', 'annotations.json');
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
assert.equal(digest(source), '4400a0b80abfb8fdde97d66adf6af7c891d57a2a11d0f73fea87d6a8e6dd9216',
  'Use the original Carom billiards.webm file. A transcode can shift frame timestamps.');
const annotations = JSON.parse(readFileSync(labels, 'utf8'));
const X = 400, Y = 300, W = 1100, H = 680;
const features = ['r', 'g', 'b', 'r - g', 'r - b', 'g - b'];
const encode = (r, g, b, label) => [r, g, b, r - g, r - b, g - b, label];
const LABEL = features.length, LIMIT = 7, MIN_LEAF = 24;
const counts = () => [0, 0, 0, 0];
const maxIndex = a => a.indexOf(Math.max(...a));
const sum = a => a.reduce((s, x) => s + x, 0);
const rate = (a, b) => b ? (100 * a / b).toFixed(2) + '%' : 'n/a';
const group = t => t < 8 ? 'opening' : t >= 30 && t < 49 ? 'near' :
  t >= 50 && t < 65 ? 'side' : t >= 67 && t < 80 ? 'far' : null;

function samples({t, balls}) {
  assert(group(t) && balls.length === 3, 'Only the four labelled shots can be used.');
  const rgb = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', source,
    '-vf', 'crop=' + [W, H, X, Y].join(':'), '-frames:v', '1', '-f', 'rawvideo',
    '-pix_fmt', 'rgb24', '-'], {maxBuffer: W * H * 3 + 8192});
  assert.equal(rgb.length, W * H * 3);
  const rows = [];
  function add(x, y, c) {
    const i = 3 * ((y - Y) * W + x - X);
    assert(i >= 0 && i + 2 < rgb.length);
    rows.push(encode(rgb[i], rgb[i + 1], rgb[i + 2], c));
  }
  // The lower cushion obscures the bottom of particular balls. Use visible interiors.
  balls.forEach(([u, v, r], j) => {
    const clipped = (j === 2 && group(t) === 'near') ||
      (j === 0 && t === 47) || (j === 1 && t === 63.5);
    for (let y = Math.ceil(v - r); y <= v + r; y++) {
      if (clipped && y > v + .25 * r) continue;
      for (let x = Math.ceil(u - r); x <= u + r; x++)
        if ((x - u) ** 2 + (y - v) ** 2 <= (.72 * r) ** 2) add(x, y, j + 1);
    }
  });
  // A regular grid includes cloth, clothing and cues. Exclude blurred boundaries.
  for (let y = Y + 4; y < Y + H; y += 8) for (let x = X + 4; x < X + W; x += 8) {
    if (balls.every(([u, v, r]) => (x - u) ** 2 + (y - v) ** 2 > (1.7 * r) ** 2))
      add(x, y, 0);
  }
  return {t, rows, shot: group(t)};
}

// A deterministic CART split with integer histograms for raw and signed RGB features.
function tree(rows, depth = 0) {
  const total = counts();
  for (const p of rows) total[p[LABEL]]++;
  const leaf = maxIndex(total), n = rows.length;
  if (depth === LIMIT || n < 2 * MIN_LEAF || total[leaf] === n) return leaf;
  let score = total.reduce((s, c) => s + c * c, 0) / n, feature = -1, threshold;
  for (let f = 0; f < features.length; f++) {
    const hist = new Int32Array(511 * 4);
    for (const p of rows) hist[(p[f] + 255) * 4 + p[LABEL]]++;
    const left = counts();
    let m = 0;
    for (let v = -255; v < 255; v++) {
      let changed = 0;
      for (let k = 0; k < 4; k++) {
        const a = hist[(v + 255) * 4 + k];
        left[k] += a;
        changed += a;
      }
      m += changed;
      if (!changed || m < MIN_LEAF || n - m < MIN_LEAF) continue;
      let value = 0;
      for (let k = 0; k < 4; k++)
        value += left[k] ** 2 / m + (total[k] - left[k]) ** 2 / (n - m);
      if (value > score + 1e-8) {
        score = value;
        feature = f;
        threshold = v;
      }
    }
  }
  if (feature < 0) return leaf;
  const left = [], right = [];
  for (const p of rows) (p[feature] <= threshold ? left : right).push(p);
  const a = tree(left, depth + 1), b = tree(right, depth + 1);
  return a === b ? a : {feature, threshold, a, b};
}

function serialize(node, indent = '  ') {
  if (typeof node === 'number') return indent + 'return ' + node + ';\n';
  const condition = features[node.feature] + ' <= ' + node.threshold;
  return indent + 'if (' + condition + ') {\n' + serialize(node.a, indent + '  ') +
    indent + '}\n' + serialize(node.b, indent);
}
function classify(node, p) {
  while (typeof node !== 'number') node = p[node.feature] <= node.threshold ? node.a : node.b;
  return node;
}

const data = annotations.map(samples);
function experiment(heldOut) {
  const train = data.filter(e => e.shot !== heldOut && e.shot !== 'opening');
  const test = data.filter(e => e.shot === heldOut);
  assert(train.length && test.length);
  const training = train.flatMap(e => e.rows);
  const root = tree(training);
  const confusion = Array.from({length: 4}, counts);
  let correct = 0, weakest = 1;
  for (const {rows} of test) {
    const votes = Array.from({length: 4}, counts);
    for (const p of rows) {
      const actual = p[LABEL], pred = classify(root, p);
      votes[actual][pred]++;
      confusion[actual][pred]++;
    }
    for (let c = 1; c <= 3; c++) {
      if (maxIndex(votes[c]) === c) correct++;
      weakest = Math.min(weakest, votes[c][c] / sum(votes[c]));
    }
  }
  const sizes = training.reduce((a, p) => { a[p[LABEL]]++; return a; }, counts());
  console.log('Held out', heldOut, 'training frames', train.length, 'training samples', sizes);
  console.log('Confusion [truth][prediction]', JSON.stringify(confusion));
  console.log('Ball interior vote', correct + '/' + test.length * 3,
    'lowest correct share', rate(weakest, 1));
  for (let c = 0; c < 4; c++) {
    const hits = confusion[c][c], truth = sum(confusion[c]);
    const predicted = sum(confusion.map(row => row[c]));
    console.log('Class', c, 'precision', rate(hits, predicted), 'recall', rate(hits, truth));
  }
  return root;
}

for (const shot of ['near', 'side', 'far']) experiment(shot);
const finalTree = experiment('opening');
const model = join(__dirname, 'model.js');
const text = '// Generated by train.cjs from Carom billiards by billclub, CC BY 3.0. See MODEL.md.\n' +
  '// RGB bytes in. 0 = background or unknown, 1 = yellow, 2 = white, 3 = red.\n' +
  'globalThis.caromColor = function caromColor(r, g, b) {\n' +
  serialize(finalTree) + '};\n';
writeFileSync(model, text);
require(model);
let checked = 0;
for (const {rows} of data) for (const p of rows) {
  assert.equal(globalThis.caromColor(p[0], p[1], p[2]), classify(finalTree, p));
  checked++;
}
console.log('Verified', checked, 'predictions in model.js. SHA-256', digest(model));
