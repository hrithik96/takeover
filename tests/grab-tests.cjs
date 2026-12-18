'use strict';
// node grab-tests.cjs [--real] [--phases]
// Default: synthetic checks only. --real uses the named local development
// footage and FFmpeg. --phases repeats the positive Physics samples shifted.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
require('../src/grab.js');
const find=globalThis.findGrab;

function make(count,kind='linear',w=192,h=112) {
  return Array.from({length:count},(_,i)=>{
    const data=new Uint8ClampedArray(w*h*4);
    const phase=i/(count-1);
    const x=w*(.13+.74*phase),y=h*(.36+(kind==='arc'?.27*Math.sin(Math.PI*phase):0)),r=6;
    for(let j=0;j<h;j++) for(let k=0;k<w;k++) {
      const p=(j*w+k)*4;
      let c=kind==='cut' && phase>=.5?165:35;
      if(kind==='flash' && i%2)c=198;
      if(kind==='pan') c=((k+4*i)%19<4||(j+i)%23<3)?210:35;
      if(kind==='noise')c+=((p*29+i*5)%9);
      data[p]=c; data[p+1]=c+10; data[p+2]=c+20; data[p+3]=255;
    }
    const disk=(x,y)=>{
      for(let j=Math.floor(y-r);j<=y+r;j++) for(let k=Math.floor(x-r);k<=x+r;k++) {
        if((j+.5-y)**2+(k+.5-x)**2>r*r)continue;
        const p=(j*w+k)*4;
        data[p]=230; data[p+1]=140; data[p+2]=16;
      }
    };
    if(!['static','noise'].includes(kind))disk(x,y);
    if(kind==='ambiguous')disk(x,h*.70);
    if(kind==='crossing')disk(w-x,y);
    return {width:w,height:h,t:i*.1,data,x,y,r};
  });
}

function valid(frames,r) {
  assert.ok(r && Number.isFinite(r.score) && r.score>0);
  assert.ok(Number.isInteger(r.i) && Number.isInteger(r.j) && r.i>=0 && r.j<frames.length);
  assert.ok(frames[r.j].t-frames[r.i].t>=.8-1e-6);
  assert.equal(r.points.length,r.j-r.i+1);
  for(const [x,y,radius] of r.points) {
    assert.ok(x>0 && x<frames[0].width && y>0 && y<frames[0].height && radius>0);
  }
}
for(const [kind,w,h] of [['linear',192,112],['linear',112,192],['arc',192,112]]) {
  const frames=make(25,kind,w,h);
  const r=find(frames);valid(frames,r);assert.deepEqual(find(frames),r);
  assert.ok(r.points.length>=22);
  r.points.forEach(([x,y,radius],i)=>{
    const f=frames[r.i+i];
    assert.ok(Math.hypot(x-f.x,y-f.y)<.6);
    assert.ok(Math.abs(radius-f.r)<1);
  });
}
for(const kind of ['static','flash','noise','pan','cut','ambiguous','crossing'])
  assert.equal(find(make(15,kind)),null,kind+' requires abstention');
for(const f of [null,[],make(8),[...make(7),null],make(15).map(f=>({...f,t:0})),
    make(15).map(f=>({...f,width:1})),make(15).map(f=>({...f,data:new Uint8Array(10)}))])
  assert.equal(find(f),null);
console.log('PASS synthetic: 3 tracked paths, 7 adverse clips, 7 malformed or too short.');

if(!process.argv.includes('--real')&&!process.argv.includes('--phases'))process.exit(0);
function readFrames(file,h=180,offset=0) {
  const w=320, stride=w*h*4;
  const shift=offset?'setpts=PTS-('+offset+')/TB,':'';
  const data=execFileSync('ffmpeg',['-nostdin','-loglevel','error','-i',path.join(__dirname,file),
    '-t','10.1','-vf',shift+'fps=10:start_time=0,scale='+w+':'+h,'-pix_fmt','rgba','-f','rawvideo','-'],
    {maxBuffer:50000000});
  return Array.from({length:data.length/stride},(_,i)=>({t:i/10,width:w,height:h,
    data:data.subarray(stride*i,stride*(i+1))}));
}
// Approximate centres read from 320 × 180 development contact sheets.
// This is a regression check, not an independent estimate of accuracy.
const labels={
  '0008':[35,2,[[228,61],[235,62],[247,57],[253,53],[256,49],[256,45],[255,42],[256,39],[257,37]]],
  '0023':[25,1,[[26,145],[75,147],[98,147],[142,147],[187,146],[198,146],[238,145],[257,145],[293,143]]],
  '0095':[32,5,[[151,69],[153,65],[157,61],[163,58],[171,55],[179,54],[188,54],[196,54],[205,56]]]
};
let errors=[],timings=[];
function inspect(file,height,offset=0) {
  const frames=readFrames(file,height,offset);
  const start=performance.now(),track=find(frames),ms=performance.now()-start;
  timings.push(ms);
  const name=path.basename(file).slice(0,4);
  let description='abstained';
  if(track) {
    valid(frames,track);
    description=frames[track.i].t+' to '+frames[track.j].t+' s';
  }
  if(labels[name]) {
    assert.ok(track,'Expected a path on '+file);
    if(!offset) {
      const [first,step,truth]=labels[name];
      const deltas=[];
      truth.forEach(([x,y],k)=>{
        const p=track.points[first+k*step-track.i];
        if(p)deltas.push(Math.hypot(p[0]-x,p[1]-y));
      });
      assert.ok(deltas.length>=7 && Math.max(...deltas)<8,'Check '+file+' sample alignment');
      errors.push(...deltas);
    }
  }
  if(name==='0062'||name==='0155')assert.equal(track,null,'Static or reflected subject');
  console.log(path.basename(file),offset,description,Math.round(ms)+' ms');
  return track;
}
// Explicit allowlist. Other clips are reserved for separate evaluation.
for(const file of ['0002-ball-and-block-fall','0008-ball-hits-duck','0023-ball-rolls-off','0035-block-domino',
                   '0062-duck-static','0095-magnet-domino','0104-marble-run-x','0155-rolling-reflection']) {
  const source=path.relative(__dirname,path.resolve(process.env.SAMPLES||'physics_samples',file+'.mp4'));
  inspect(source,180);
  if(labels[file.slice(0,4)] && process.argv.includes('--phases'))
    for(const shift of [-.05,-.017,.017,.05])inspect(source,180,shift);
}
for(const file of ['blocked.mp4','example.mp4','second.mp4','movement.mp4'])
  assert.ok(inspect('../examples/'+file,180),'Expected a path on '+file);
console.log('Development centre checks:',errors.length,'mean absolute distance:',
  (errors.reduce((s,v)=>s+v,0)/errors.length).toFixed(2),'px, max:',Math.max(...errors).toFixed(2),'px.');
console.log('Node planning, decode excluded, median:',Math.round(timings.sort((a,b)=>a-b)[Math.floor(timings.length/2)]),
  'ms, max:',Math.round(Math.max(...timings)),'ms.');
