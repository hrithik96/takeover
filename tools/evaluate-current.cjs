#!/usr/bin/env node
'use strict';

// The solver receives only frame objects. Reference marks are used after selection.
const {readFileSync} = require('node:fs');
const {join, resolve} = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const W = 320, H = 180, FPS = 16, stride = W * H * 4;
const valid = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const count = (xs, condition) => xs.filter(condition).length;

function decode(file, frames) {
  const data = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', file,
    '-map', '0:v:0', '-vf', 'scale=320:180:flags=bicubic', '-fps_mode', 'passthrough',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], {maxBuffer: stride * (frames + 2)});
  if (data.length !== frames * stride) throw Error('Decoded frame count mismatch');
  return Array.from({length: frames}, (_, i) => ({
    t: i / FPS, width: W, height: H,
    data: new Uint8ClampedArray(data.buffer, data.byteOffset + i * stride, stride)
  }));
}

function errors(rows, field) {
  const vals = rows.map(r => r[field]).filter(Number.isFinite).sort((a,b) => a - b);
  const n = vals.length;
  return {
    marks: rows.length, compared: n, missing: rows.length - n,
    withinRadius: count(rows, r => Number.isFinite(r[field]) && r[field] <= r.radiusPx),
    withinUncertainty: count(rows, r => Number.isFinite(r[field]) && r[field] <= r.uncertaintyPx),
    medianPx: n ? (vals[Math.floor((n-1)/2)] + vals[Math.floor(n/2)]) / 2 : null,
    meanPx: n ? vals.reduce((a,b) => a+b, 0) / n : null
  };
}

function score(ref, answer) {
  const model = answer?.model;
  const record = {
    id: ref.id, group: ref.kind, selected: !!model,
    internal: model ? {
      kind: model.kind, start: model.start, split: model.split, end: model.end,
      error: model.error ?? null, baseline: model.baseline ?? null
    } : null
  };
  if (ref.kind !== 'positive') return record;
  const marks = ref.points.map(p => {
    const distance = a => valid(a) ? Math.hypot(
      (a.x / W - p.x) * ref.width, (a.y / H - p.y) * ref.height
    ) : null;
    const raw = answer?.points.find(a => Math.abs(a.t - p.t) < 1e-6);
    const future = !!model && p.t > model.split && p.t >= model.start && p.t <= model.end;
    return {
      frame: p.frame, t: p.t, radiusPx: ref.radius_px, uncertaintyPx: p.uncertainty_px,
      rawPx: distance(raw), future, forecastPx: future ? distance(model.forecast(p.t)) : null
    };
  });
  const track = errors(marks, 'rawPx');
  return {...record, track, localized: track.withinRadius >= Math.max(3, Math.ceil(marks.length / 2)),
    forecast: errors(marks.filter(m => m.future), 'forecastPx'), marks};
}

function evaluate(root, allowReencode) {
  const ids = ['tracks','dynamics','impact','periodic','ramp','analysis','shorttrack','brief','evidence','orbit','descent','drop','selection'];
  const sources = {};
  for (const id of ids) {
    const src = join(__dirname, '..', 'src', id + '.js');
    sources[id] = hash(readFileSync(src));
    require(src);
  }
  const labels = readFileSync(join(root, 'labels.json'));
  const manifest = readFileSync(join(root, 'manifest.json'));
  const suite=['benchmark','confirmation','replication'].find(folder=>
    [['labels.json',labels],['manifest.json',manifest]].every(([name,bytes])=>
      bytes.equals(readFileSync(join(__dirname,'..',folder,name)))));
  if(!suite)throw Error('Unknown metadata pair');
  const refs = JSON.parse(labels).cases;
  const clips = JSON.parse(manifest);
  const results = refs.map(ref => {
    const meta = clips.find(c => c.id === ref.id);
    const file = join(root, ref.file);
    const sha256 = hash(readFileSync(file));
    const exact = meta.sha256 === sha256;
    if (!exact && !allowReencode) throw Error(ref.id + ' media hash mismatch');
    if (meta.file !== ref.file || ref.fps !== FPS || meta.fps !== FPS)
      throw Error('Invalid media reference ' + ref.id);
    const frames = decode(file, meta.frames);
    const answer = globalThis.selectMotion(frames);
    return {...score(ref, answer), sha256, exact};
  });
  const positives = results.filter(r => r.group === 'positive');
  const marks = positives.flatMap(r => r.marks);
  const groups = {};
  for (const name of ['positive','negative','ambiguous']) {
    const group = results.filter(r => r.group === name);
    groups[name] = {total: group.length, selected: count(group, r => r.selected),
      abstained: count(group, r => !r.selected)};
  }
  return {
    protocol: 1, suite, labelsSha256: hash(labels), manifestSha256: hash(manifest), sources,
    scorerSha256: hash(readFileSync(__filename)), node: process.version,
    ffmpeg: execFileSync('ffmpeg', ['-version'], {encoding:'utf8'}).split('\n')[0],
    groups, localizedPositives: count(positives, r => r.localized),
    raw: errors(marks, 'rawPx'), forecast: errors(marks.filter(m => m.future), 'forecastPx'),
    results
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const allowReencode = args[1] === '--allow-reencode';
  if (args.length !== (allowReencode ? 2 : 1))
    throw Error('Usage: node tools/evaluate-current.cjs <benchmark-directory> [--allow-reencode]');
  process.stdout.write(JSON.stringify(evaluate(resolve(args[0]), allowReencode), null, 2) + '\n');
}

module.exports={score,errors};
