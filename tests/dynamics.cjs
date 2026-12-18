'use strict';
const assert = require('node:assert/strict');
require('../src/dynamics.js');

const close = (actual,expected,eps=1e-5) => assert.ok(Math.abs(actual-expected)<=eps,
  `expected ${expected} ± ${eps}, got ${actual}`);
const path = (xy,n=41) => Array.from({length:n},(_,i) => {
  const t=i/(n-1);
  const [x,y]=xy(t,i);
  return {x,y,t:t+12,r:6};
});
const fit = (points,kind) => {
  const model=inferMotion(points);
  assert.equal(model?.kind,kind);
  assert.equal(model.start,points[0].t);
  assert.equal(model.split,points[model.trainCount-1].t);
  assert.equal(model.end,points.at(-1).t);
  assert.equal(model.testCount+model.trainCount,points.length);
  const mse=points.slice(model.trainCount).reduce((sum,p) => {
    const q=model.forecast(p.t);
    return sum+(q.x-p.x)**2+(q.y-p.y)**2;
  },0)/model.testCount;
  close(model.error,Math.sqrt(mse));
  return model;
};

const linear=path(t => [90+60*t,10],8);
const glide=fit(linear,'glide');
close(glide.error,0);
close(glide.baseline,0);
close(glide.angle,0);
close(glide.speed,60);
assert.equal(glide.impactTime,null);
assert.equal(glide.stopTime,null);
close(glide.forecast(13,{speed:2,angle:Math.PI/2}).y,-110);
close(glide.forecast(13,{speed:0}).x,90);
close(glide.forecast(11).x,90);
assert.throws(() => glide.forecast(NaN),RangeError);
assert.throws(() => glide.forecast(13,{speed:-1}),RangeError);

const arc=path(t => [400-200*t,120-160*t+200*t*t]);
const flight=fit(arc,'flight');
close(flight.parameters.gravity,400);
close(flight.parameters.vx,-200);
close(flight.parameters.vy,-160);
close(flight.forecast(13,{speed:0}).y,320);
close(flight.error,0);
assert.ok(flight.baseline>20);
const drop=fit(path(t => [50,40+100*t*t]),'flight');
close(drop.parameters.gravity,200);

// A wrong future should score poorly without changing the inferred law or baseline fit.
const changed=arc.map((p,i) => i<flight.trainCount ? p : {...p,x:p.x+30,y:p.y-40});
const shifted=fit(changed,'flight');
assert.deepEqual(shifted.parameters,flight.parameters);
close(shifted.error,50);
const corrupted=arc.map((p,i) => i===13 ? {...p,x:p.x+6,y:p.y+4} : p);
assert.ok(fit(corrupted,'flight').error<.35);

for (const stop of [.35,.92,2,17]) {
  const roll=fit(path(t => {
    const u=Math.min(t,stop),s=200*u-100*u*u/stop;
    return [300-.8*s,35+.6*s];
  }),'roll');
  close(roll.stopTime,12+stop,.002);
  close(roll.parameters.deceleration,200/stop,.01);
  close(roll.forecast(60).x,300-80*stop,.1);
  close(roll.forecast(60,{speed:.5}).x,300-20*stop,.1);
  close(roll.forecast(60,{speed:0}).x,300);
  assert.ok(roll.error<.01 && roll.error<roll.baseline);
}

// Independent forward integrator for a drop from rest and successive impacts.
function dropHeight(t,first,e) {
  const floor=20+400*first**2;
  if (t<=first) return 20+400*t*t;
  t-=first;
  let up=800*first*e;
  for (let i=0;i<500 && up>1e-7;i++) {
    const period=up/400;
    if (t<=period) return floor-up*t+400*t*t;
    t-=period;
    up*=e;
  }
  return floor;
}
for (const first of [.23,.387]) {
  const bounce=fit(path(t => [50+100*t,dropHeight(t,first,.7)],61),'bounce');
  close(bounce.impactTime,12+first);
  close(bounce.parameters.restitution,.7);
  close(bounce.parameters.floor,20+400*first**2,.001);
  assert.ok(bounce.error<.01 && bounce.baseline>1);
  for (const e of [0,.2,.7,.98,1]) {
    for (let i=0;i<180;i++) {
      const dt=i/80;
      const p=bounce.forecast(12+dt,{restitution:e});
      close(p.y,dropHeight(dt,first,e),.005);
      assert.ok(p.y<=bounce.parameters.floor+1e-8);
    }
  }
  // Rotating horizontal motion upwards delays first contact. The old event cannot fire.
  const q=bounce.forecast(12+first,{angle:Math.PI/2});
  close(q.y,20-100*first+400*first**2,.001);
  close(q.x,50);
  assert.throws(() => bounce.forecast(13,{restitution:1.1}),RangeError);
}

for (const bad of [
  null, [], linear.slice(0,7), [...linear,linear.at(-1)], [...linear,null],
  [...linear,{...linear.at(-1),t:14,x:NaN}], linear.map(p => ({...p,r:0})),
  path(() => [30,40]), path(t => [30+t,40]),
  path(t => [100+150*Math.abs(t-.25),30]), // lateral reversal
  path(t => [100+100*t,100-150*Math.abs(t-.25)]), // no resolvable gravity
  path(t => [50,200-100*t+69*t*t]), // roll and vertical ascent diverge after stop
  path(t => [50+120*t+(t>.25?40:0),20]), // identity jump
  path((t,i) => [50+120*t,20+(-1)**i*6]),
  linear.map((p,i) => i===2 ? {...p,r:12} : p),
  linear.map((p,i) => ({...p,t:i<3 ? i*.01 : 1+i*.01}))
]) assert.equal(inferMotion(bad),null);

// Seeded irregular sampling and detector jitter. The generator uses independent
// closed-form trajectories in clip time, then changes the timestamp scale and offset.
let seed=87654;
const rand=() => ((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
for (const kind of ['glide','flight','roll','bounce']) {
  const errors=[];
  for (let j=0;j<48;j++) {
    const duration=.4+rand()*2.8, n=24+Math.floor(rand()*35), off=rand()*80;
    const stop=.4+rand()*.9, first=.25+rand()*.18, e=.55+rand()*.3;
    const points=Array.from({length:n},(_,i) => {
      const u=(i+(i===0||i===n-1 ? 0 : .4*(rand()-.5)))/(n-1);
      let x=20+150*u,y=60+40*u;
      if (kind==='flight') y=150-240*u+260*u*u;
      if (kind==='roll') {
        const dt=Math.min(u,stop),s=dt-.5*dt*dt/stop;
        x=220-170*s;
        y=50+60*s;
      }
      if (kind==='bounce') y=dropHeight(u,first,e);
      return {x:x+rand()-.5,y:y+rand()-.5,t:off+duration*u,r:5+rand()};
    });
    const m=fit(points,kind);
    if (kind!=='glide') assert.ok(m.error<m.baseline);
    errors.push(m.error);
  }
  errors.sort((a,b)=>a-b);
  assert.ok(errors[45]<1.8);
  console.log(kind,errors.length,'trials, p95 held-out RMS',errors[45].toFixed(2),'px');
}
console.log('Motion inference tests passed.');
