'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
require('../src/tracks.js');

const red=[225,48,20],blue=[36,66,220];
function disc(x,y,r=6,c=red) {return {x,y,r,c};}
function scene(n,objects,{w=240,h=150,fps=20,background=()=>100,noise=0}={}) {
  let seed=1;
  return Array.from({length:n},(_,i)=>{
    const data=new Uint8ClampedArray(w*h*4);
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const k=4*(y*w+x);
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const v=background(x,y,i)+noise*(seed/2147483648-1);
      data[k]=data[k+1]=data[k+2]=v;
      data[k+3]=255;
    }
    for (const {x,y,r,c,box} of objects(i)) {
      for (let v=Math.max(0,Math.floor(y-r));v<Math.min(h,y+r);v++) {
        for (let u=Math.max(0,Math.floor(x-r));u<Math.min(w,x+r);u++) {
          if (box || (u+.5-x)**2+(v+.5-y)**2<=r*r) data.set(c,(v*w+u)*4);
        }
      }
    }
    return {t:i/fps,width:w,height:h,data};
  });
}
function accurate(tracks,frames,expected,minCount,tolerance=1) {
  const track=tracks.find(({points})=>points.length>=minCount && points.every((p,j)=>{
    const i=frames.findIndex(f=>f.t===p.t);
    if (i<0 || (j && frames[i-1]?.t!==points[j-1].t)) return false;
    const o=expected(i);
    return o && Math.hypot(p.x-o.x,p.y-o.y)<tolerance && Math.abs(p.r-o.r)<tolerance;
  }));
  assert.ok(track,'No matching path. Observed lengths '+tracks.map(t=>t.points.length));
  assert.ok(Number.isFinite(track.score) && track.score>0);
  return track;
}

for (const [name,n,position] of [
  ['fast roll',11,i=>disc(18+20*i,88,4)],
  ['accelerated slide',35,i=>disc(20+.17*i*i,90)],
  ['projectile',32,i=>disc(18+6*i,30+.4*(i-15)**2)],
  ['bounce',42,i=>disc(15+5*i,128-95*Math.abs(Math.sin(i*.125)))],
  ['pendulum',90,i=>disc(120+80*Math.sin(Math.cos(i*.13)),15+80*Math.cos(Math.cos(i*.13)))],
  ['repeated circular motion',100,i=>disc(120+55*Math.cos(i*.17),75+55*Math.sin(i*.17))],
  ['faint small marble',31,i=>disc(15+6*i,90,2.4,[119,119,119])]
]) {
  test(name,()=>{
    const frames=scene(n,i=>[position(i)]);
    const tracks=extractTracks(frames);
    assert.equal(tracks.length,1);
    accurate(tracks,frames,position,n-2);
  });
}

test('motion survives a moving hand with a different colour',()=>{
  const ball=i=>disc(20+5*i,74);
  const frames=scene(40,i=>[
    {...disc(70+2*i,49,21,[229,181,139]),box:true},ball(i)
  ]);
  const tracks=extractTracks(frames);
  accurate(tracks.slice(0,1),frames,ball,40);
});
test('simultaneous crossing paths preserve identity',()=>{
  const a=i=>disc(20+6*i,80,6),b=i=>disc(220-6*i,80,6,blue);
  const frames=scene(34,i=>[a(i),b(i)]);
  const tracks=extractTracks(frames);
  for (const target of [a,b]) accurate(tracks,frames,target,34,3);
});
test('two visually identical subjects remain distinct',()=>{
  const a=i=>disc(20+6*i,70),b=i=>disc(220-6*i,86);
  const frames=scene(34,i=>[a(i),b(i)]);
  const tracks=extractTracks(frames);
  for (const target of [a,b]) accurate(tracks,frames,target,34);
});
test('missing observations split paths without invented points',()=>{
  const ball=i=>disc(20+5*i,100);
  const frames=scene(36,i=>i===16?[]:[ball(i)]);
  const tracks=extractTracks(frames);
  assert.equal(tracks.length,2);
  for (const track of tracks) accurate([track],frames,i=>i===16?null:ball(i),16);
});
test('cuts split concurrent motion',()=>{
  const ball=i=>disc(20+5*i,100);
  const frames=scene(36,i=>[ball(i)],{background:(x,y,i)=>i<18?90:180});
  const tracks=extractTracks(frames);
  assert.equal(tracks.length,2);
  for (const track of tracks) accurate([track],frames,ball,18);
});
test('static scenes, random sensor noise and pans abstain',()=>{
  const empty=()=>[];
  for (const options of [
    {},{noise:21},{noise:65},
    {background:(x,y,i)=>(Math.floor((x+i)/13)+Math.floor(y/15))%2?60:130}
  ]) assert.deepEqual(extractTracks(scene(24,empty,options)),[]);
});
test('invalid input abstains',()=>{
  const frames=scene(9,()=>[]);
  for (const input of [undefined,[],[...frames,null],[...frames,frames[0]],
    [...frames,{...frames[0],t:9,width:333}],[...frames,{...frames[0],t:NaN}]])
    assert.deepEqual(extractTracks(input),[]);
});
test('one-pixel string stays separate from a pendulum bob',()=>{
  const bob=i=>disc(120+80*Math.sin(Math.cos(i*.13)),15+80*Math.cos(Math.cos(i*.13)),8);
  const frames=scene(90,i=>[bob(i)]);
  for (const [i,f] of frames.entries()) {
    const {x,y}=bob(i);
    for (let j=0;j<=100;j++) {
      const u=Math.floor(120+(x-120)*j/100),v=Math.floor(15+(y-15)*j/100);
      f.data.set(red,(v*f.width+u)*4);
    }
  }
  accurate(extractTracks(frames),frames,bob,86);
});
test('periodic subject sampled over eight complete cycles',()=>{
  const orbit=i=>disc(120+35*Math.cos(i*Math.PI/10),75+35*Math.sin(i*Math.PI/10));
  const frames=scene(161,i=>[orbit(i)]);
  accurate(extractTracks(frames),frames,orbit,161);
});
test('actual timestamps survive uneven sampling',()=>{
  const ball=i=>disc(24+7*i+2*(i%2),75,5);
  const frames=scene(27,i=>[ball(i)]);
  frames.forEach((f,i)=>{f.t=5+ball(i).x/145;});
  accurate(extractTracks(frames),frames,ball,27);
});
test('large timestamp gap separates contiguous observations',()=>{
  const ball=i=>disc(24+7*i,75,5);
  const frames=scene(27,i=>[ball(i)]);
  frames.forEach((f,i)=>{if (i>=12) f.t+=.5;});
  const tracks=extractTracks(frames);
  assert.deepEqual(tracks.map(t=>t.points.length).sort((a,b)=>a-b),[12,15]);
});
test('resampling across supported capture rates and portrait orientation',()=>{
  for(const fps of [10,16,24,30]){
    const ball=i=>disc(64,20+190*i/fps,4);
    const frames=scene(fps,i=>[ball(i)],{fps,w:120,h:240,noise:3});
    accurate(extractTracks(frames),frames,ball,fps);
  }
});
test('trim static lead-in and tail without cutting a turnaround',()=>{
  const ball=i=>disc(30+7*Math.max(0,24-Math.abs(i-45)),76,6);
  const frames=scene(91,i=>[ball(i)],{noise:3});
  const path=accurate(extractTracks(frames),frames,ball,44);
  assert.ok(path.points[0].t>=21/20 && path.points.at(-1).t<=69/20);
});

test('indistinguishable occlusion breaks both tracks',()=>{
  const a=i=>disc(20+5*i,80), b=i=>disc(220-5*i,80);
  const frames=scene(40,i=>[a(i),b(i)]);
  const tracks=extractTracks(frames);
  for (const track of tracks) assert.ok(track.points.at(-1).t<1 || track.points[0].t>1);
  assert.equal(tracks.length,4);
});

// Optional local smoke check. The standalone tracker never sees filenames.
if (process.argv.includes('--real')) {
  const {execFileSync}=require('node:child_process');
  const {resolve}=require('node:path');
  const dir=process.argv[process.argv.indexOf('--real')+1] || resolve(__dirname,'../physics_samples');
  const clips=[
    '0002-ball-and-block-fall','0008-ball-hits-duck','0023-ball-rolls-off',
    '0035-block-domino','0062-duck-static','0095-magnet-domino',
    '0104-marble-run-x','0155-rolling-reflection'
  ];
  for (const clip of clips) test('development video '+clip,()=>{
    const size=320*180*4;
    const rgba=execFileSync('ffmpeg',['-v','error','-i',resolve(dir,clip+'.mp4'),
      '-vf','scale=320:180','-pix_fmt','rgba','-f','rawvideo','-'],{maxBuffer:180*size});
    assert.equal(rgba.length,128*size);
    const frames=Array.from({length:128},(_,i)=>({
      width:320,height:180,t:i/16,data:rgba.subarray(i*size,(i+1)*size)
    }));
    const tracks=extractTracks(frames);
    console.log(clip,tracks.map(({points:p})=>[16*p[0].t,16*p.at(-1).t]));
    for (const {points} of tracks) {
      for (const [j,p] of points.entries()) {
        assert.equal(p.t,points[0].t+j/16);
        assert.ok(p.x>0 && p.x<320 && p.y>0 && p.y<180 && p.r>0);
      }
    }
    const paths=tracks.map(t=>t.points);
    const span=(p,k)=>Math.max(...p.map(a=>a[k]))-Math.min(...p.map(a=>a[k]));
    switch (clip.slice(0,4)) {
      case '0008': assert.ok(paths.some(p=>span(p,'x')>100)); break;
      case '0023': assert.ok(paths.some(p=>p.length>=12 && span(p,'x')>215 && span(p,'y')<20)); break;
      case '0062': assert.equal(tracks.length,0); break;
      case '0095': assert.ok(paths.some(p=>p.length>95 && span(p,'x')>35 && span(p,'y')>25)); break;
      case '0104': assert.ok(paths.some(p=>p.length>=18 && span(p,'x')>40)); break;
      case '0155': assert.ok(paths.some(p=>span(p,'y')>30) && paths.some(p=>span(p,'x')>30)); break;
      // The fall and domino clips may have no credible compact subject.
      default: assert.ok(paths.every(p=>p.length<40));
    }
  });
}
