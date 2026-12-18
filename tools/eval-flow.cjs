#!/usr/bin/env node
'use strict';
// Evaluate two independent, ideal center clicks on every positive example.
const {readFileSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
require('../src/flow.js');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const width=320,height=180,stride=width*height*4,fps=16;
const suites=['benchmark','confirmation','replication'];
const modes=['first','middle'];
const roots=process.argv.slice(2);
if(roots.length!==0&&roots.length!==3)
  throw Error('Usage: node tools/eval-flow.cjs [benchmark-root confirmation-root replication-root]');

function decode(file,meta) {
  assert.equal(hash(readFileSync(file)),meta.sha256,`${meta.id} clip hash mismatch`);
  const bytes=execFileSync('ffmpeg',['-nostdin','-v','error','-i',file,'-map','0:v:0',
    '-vf',`scale=${width}:${height}:flags=bicubic`,'-fps_mode','passthrough',
    '-f','rawvideo','-pix_fmt','rgba','pipe:1'],{maxBuffer:stride*(meta.frames+2)});
  assert.equal(bytes.length,stride*meta.frames,`${meta.id} frame count`);
  return Array.from({length:meta.frames},(_,i)=>({width,height,t:i/fps,
    data:new Uint8ClampedArray(bytes.buffer,bytes.byteOffset+i*stride,stride)}));
}

function trial(frames,ref,seed) {
  const path=globalThis.followPoint(frames,seed.frame,seed.x*width,seed.y*height);
  const byTime=new Map(path.map(p=>[p.t,p]));
  const distances=ref.points.map(p=>{
    const q=byTime.get(p.t);
    if(!q)return null;
    const d=Math.hypot((q.x/width-p.x)*ref.width,(q.y/height-p.y)*ref.height);
    assert.ok(Number.isFinite(d));
    return d;
  });
  const marks=distances.length,covered=distances.filter(Number.isFinite).length;
  const hits=distances.filter(d=>d!==null&&d<=ref.radius_px).length;
  const seedReturned=Number(byTime.has(seed.t));
  if(seedReturned)assert.ok(distances[ref.points.indexOf(seed)]<1e-8);
  return {seedFrame:seed.frame,pathFrames:path.length,marks,covered,hits,
    localized:hits>=Math.max(3,Math.ceil(marks/2)),
    otherMarks:marks-1,otherCovered:covered-seedReturned,otherHits:hits-seedReturned,
    errorsPx:distances.map(d=>d===null?null:Number(d.toFixed(3)))};
}

function totals(rows) {
  return Object.fromEntries(modes.map(mode=>{
    const sum=key=>rows.reduce((n,r)=>n+Number(r[mode][key]),0);
    const counts={clips:rows.length,returned:rows.filter(r=>r[mode].pathFrames>0).length};
    for(const key of ['localized','marks','covered','hits','otherMarks','otherCovered','otherHits'])counts[key]=sum(key);
    return [mode,counts];
  }));
}

function evaluate(suite,index) {
  const dir=join(__dirname,'..',suite),root=roots.length?resolve(roots[index]):dir;
  const labels=readFileSync(join(dir,'labels.json')),manifest=readFileSync(join(dir,'manifest.json'));
  const refs=JSON.parse(labels).cases,clips=JSON.parse(manifest);
  const rows=refs.filter(r=>r.kind==='positive').map(ref=>{
    const meta=clips.find(c=>c.id===ref.id);
    for(const key of ['width','height','fps','file'])assert.equal(meta[key],ref[key]);
    assert.equal(ref.fps,fps);
    assert.ok(ref.points.length&&ref.radius_px>0);
    const frames=decode(join(root,ref.file),meta);
    ref.points.forEach((p,i)=>{
      assert.equal(frames[p.frame].t,p.t);
      if(i)assert.ok(p.frame>ref.points[i-1].frame);
    });
    return {id:ref.id,target:ref.target,radiusPx:ref.radius_px,frames:ref.points.map(p=>p.frame),
      first:trial(frames,ref,ref.points[0]),middle:trial(frames,ref,ref.points[Math.floor(ref.points.length/2)])};
  });
  return {suite,cases:refs.length,labelsSha256:hash(labels),manifestSha256:hash(manifest),totals:totals(rows),rows};
}
const results=suites.map(evaluate);
const report={protocol:1,node:process.version,ffmpeg:execFileSync('ffmpeg',['-version'],{encoding:'utf8'}).split('\n')[0],
  trackerSha256:hash(readFileSync(require.resolve('../src/flow.js'))),scorerSha256:hash(readFileSync(__filename)),
  width,height,fps,cases:results.reduce((n,s)=>n+s.cases,0),totals:totals(results.flatMap(s=>s.rows)),results};
process.stdout.write(JSON.stringify(report,null,2)+'\n');
