'use strict';
const assert=require('node:assert/strict');
require('../src/ramp.js');

function close(a,b,tol=1e-6) {
  assert.ok(Math.abs(a-b)<=tol,`expected ${b} ± ${tol}, got ${a}`);
}
function path(fn,count=61) {
  return Array.from({length:count},(_,i) => {
    const t=i/(count-1);
    const [x,y]=fn(t);
    return {t:t+5,x,y,r:6};
  });
}
function accept(points) {
  const model=inferRamp(points);
  assert.equal(model?.kind,'ramp');
  assert.equal(model.trainCount+model.testCount,points.length);
  assert.equal(model.split,points[model.trainCount-1].t);
  assert.ok(model.turnTime>model.start && model.turnTime<model.split);
  const squared=points.slice(model.trainCount).map(p => {
    const q=model.forecast(p.t);
    return (q.x-p.x)**2+(q.y-p.y)**2;
  });
  close(model.error,Math.sqrt(squared.reduce((a,b)=>a+b)/squared.length));
  return model;
}

// Pure incline with the uphill direction reversed between trials.
for (const sign of [-1,1]) {
  const points=path(t => {
    const d=180*t-250*t*t;
    return [100+sign*.8*d,80-.6*d];
  });
  const m=accept(points);
  close(m.error,0);
  close(m.turnTime,5.36);
  close(m.speed,180);
  close(m.parameters.acceleration,500);
  assert.equal(m.exitTime,null);
  for (const speed of [0,.5,1.2]) {
    const dt=.36*speed;
    const top=m.forecast(5+dt,{speed,angle:2});
    close(top.x,100+sign*.8*32.4*speed**2);
    close(top.y,80-.6*32.4*speed**2);
    close(m.forecast(5+2*dt,{speed}).x,100);
    close(m.forecast(5+2*dt,{speed}).y,80);
  }
  assert.throws(() => m.forecast(6,{speed:-1}),RangeError);
  assert.throws(() => m.forecast(Infinity),RangeError);
}

// A flat approach, an uphill section, then a flat return. The transitions
// and turn occur on the training side. Perturb the future independently.
const mixed=path(t => {
  if (t<.15) return [20+400*t,120];
  if (t>.55) return [80-270*(t-.55),120];
  const z=t-.15,d=300*z-750*z*z;
  return [80+.8*d,120-.6*d];
},101);
const model=accept(mixed);
close(model.entryTime,5.15);
close(model.exitTime,5.55);
close(model.turnTime,5.35);
close(model.error,0);
close(model.forecast(5.3,{speed:.5}).x,80);
close(model.forecast(5.4,{speed:.5}).y,120-.6*30*.25);
close(model.forecast(5.6,{speed:.5}).x,80-135*.1);
close(model.forecast(7,{speed:0}).x,20);
const edited=accept(mixed.map((p,i) => i<model.trainCount ? p : {...p,x:p.x+24,y:p.y+7}));
assert.deepEqual(edited.parameters,model.parameters);
close(edited.error,25);

for (const invalid of [
  null, [], mixed.slice(0,10), [...mixed,mixed.at(-1)], [...mixed,null],
  path(t => [t*200,50]), path(t => [50,200*t*t-100*t]),
  path(t => [120-200*Math.abs(t-.3),80+50*Math.abs(t-.3)]),
  path(t => [200*t-100*t*t,80-60*t+30*t*t]), // no reversal yet
  path(t => [100+120*t-180*t*t,80+50*t-75*t*t]), // upward acceleration
  mixed.map((p,i) => i===19 ? {...p,x:p.x+35} : p),
  mixed.map((p,i) => i===19 ? {...p,r:15} : p)
]) assert.equal(inferRamp(invalid),null);

let seed=89654;
const random=() => (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
for(let j=0;j<48;j++) {
  const angle=.18+random()*.9, sign=j%2 ? -1 : 1;
  const span=.3+random()*2.8, turn=.29+random()*.12, acceleration=650;
  const n=24+Math.floor(random()*35);
  const pts=Array.from({length:n},(_,i) => {
    const t=(i+(i===0||i===n-1 ? 0 : (random()-.5)*.4))/(n-1);
    const d=acceleration*(t*turn-.5*t*t);
    return {t:13+t*span,x:130+sign*Math.cos(angle)*d+random()-.5,
      y:85-Math.sin(angle)*d+random()-.5,r:5+random()};
  });
  const m=accept(pts);
  close(m.turnTime,13+turn*span,.01*span);
  assert.ok(m.error<2 && m.error<m.baseline);
}
console.log('Ramp tests passed, including 48 noisy irregular tracks.');

// Optional integration test. Decode the distributed example without changing frame rate.
if (process.argv.includes('--video')) {
  const path=require('node:path');
  const {execFileSync}=require('node:child_process');
  require('../src/tracks.js');
  const video=path.join(__dirname,'../examples/0020.mp4');
  const data=execFileSync('ffmpeg',['-v','error','-i',video,'-vf','scale=320:180',
    '-pix_fmt','rgba','-f','rawvideo','pipe:1'],{maxBuffer:64*1024*1024});
  const size=320*180*4;
  assert.equal(data.length,240*size);
  const frames=Array.from({length:240},(_,i) => ({width:320,height:180,t:i/30,
    data:data.subarray(i*size,(i+1)*size)}));
  const tracks=extractTracks(frames);
  const m=accept(tracks[0].points);
  close(m.turnTime,3.56,.1);
  assert.ok(m.error<m.radius && m.error<m.baseline);
  console.log('0020.mp4',JSON.stringify({train:m.trainCount,test:m.testCount,turnTime:m.turnTime,
    split:m.split,fitError:m.fitError,error:m.error,baseline:m.baseline}));
}
