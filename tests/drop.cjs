'use strict';
const assert=require('node:assert/strict');
require('../src/drop.js');

const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`expected ${b} ± ${tol}, got ${a}`);
const path=(n,xy)=>Array.from({length:n},(_,i)=>{
  const t=i/(n-1),[x,y]=xy(t,i);
  return {t:7+t,x,y,r:10};
});
function check(points,profile) {
  const m=inferDrop(points);
  assert.equal(m?.kind,'descent');
  assert.equal(m.parameters.profile,profile);
  assert.equal(m.trainCount,Math.round(.7*points.length));
  assert.equal(m.split,points[m.trainCount-1].t);
  assert.equal(m.testCount,points.length-m.trainCount);
  const squared=points.slice(m.trainCount).map(p=>{
    const q=m.forecast(p.t);
    return (p.x-q.x)**2+(p.y-q.y)**2;
  });
  close(m.error,Math.sqrt(squared.reduce((a,b)=>a+b)/m.testCount));
  const changed=inferDrop(points.map((p,i)=>i<m.trainCount ? p : {...p,y:p.y+80}));
  assert.deepEqual(changed.parameters,m.parameters);
  close(changed.fitError,m.fitError);
  assert.ok(changed.error>70);
  return m;
}

const uniform=check(path(20,t=>[50+t,40+55*t]),'uniform');
close(uniform.error,0);
close(uniform.baseline,0);
close(uniform.forecast(8,{speed:.5}).y,67.5);
close(uniform.forecast(8,{gravityScale:3}).y,95);
close(uniform.forecast(8,{angle:Math.PI}).y,95);
close(uniform.forecast(6).y,40);

const minimal=check(path(5,t=>[30+3*t,10+80*t*t]),'accelerating');
assert.equal(minimal.testCount,1);
assert.equal(minimal.confidence,'low');
close(minimal.parameters.gravity,160);
close(minimal.forecast(8,{gravityScale:.5}).y,50);
close(minimal.forecast(8,{gravityScale:0}).y,10);
close(minimal.forecast(8,{speed:0}).x,30);
close(minimal.error,0);
assert.ok(minimal.baseline>10);
assert.throws(()=>minimal.forecast(8,{gravityScale:-1}),RangeError);
assert.throws(()=>minimal.forecast(8,{speed:Infinity}),RangeError);

const delayed=check(path(9,t=>[80,20+110*Math.max(0,t-.125)**2]),'accelerating');
close(delayed.parameters.delay,.125);
close(delayed.forecast(7.1).y,20);
close(delayed.error,0);

const moving=check(path(8,t=>[90-6*t,5+50*t+60*t*t]),'accelerating');
close(moving.parameters.vy,50);
close(moving.parameters.gravity,120);
close(moving.forecast(8,{speed:.5,gravityScale:2}).y,150);
close(moving.error,0);

// A visible low plateau supports a capped trajectory. A slower edit should
// reach the same center height later, with no crossing when motion is removed.
const settled=check(path(10,t=>[40,20+100*Math.min(4/9,t)**2]),'settled');
close(settled.error,0);
close(settled.parameters.floor,20+100*(4/9)**2);
assert.ok(settled.forecast(7.5,{gravityScale:.25}).y<settled.parameters.floor);
close(settled.forecast(8,{speed:0,gravityScale:0}).y,20);
close(settled.forecast(9).y,settled.parameters.floor);

// The fit sees a single upward displacement after a measured pause.
// Use the incoming acceleration on both sides. One check is still provisional.
const reversal=check(path(7,(t,i)=>{
  const u=i-3;
  return [120,i<=2 ? 10+8*i+6*i*i : 50-28*u+6*u*u];
}),'reversal');
close(reversal.parameters.hold,1/6);
close(reversal.parameters.restitution,28/32);
close(reversal.impactTime,7+2/6);
close(reversal.error,0);
close(reversal.forecast(8,{restitution:0}).y,50);
close(reversal.forecast(8,{gravityScale:0,speed:0}).y,10);
assert.throws(()=>reversal.forecast(8,{restitution:1.2}),RangeError);

// A collision first observed after the split must remain a forecast miss.
const collision=path(10,t=>[45,25+100*Math.min(t,.7)**2]);
const missed=inferDrop(collision);
assert.equal(missed?.parameters.profile,'accelerating');
assert.ok(missed.error>20);

for (const invalid of [
  null,[],path(3,t=>[20,80*t]),path(4,t=>[40,90*t*t]),
  path(5,t=>[40+t,50]),path(6,t=>[10,20-t*150]),path(8,t=>[100*t,30+150*t]),
  path(8,t=>[20,50-90*Math.abs(t-.3)]),path(5,t=>[20,t<.5?20:90]),
  path(8,(t,i)=>[i===3?60:30,20+t*100]),
  path(8,t=>[20,20+80*t]).map((p,i)=>i===2?{...p,t:7}:p),
  path(8,t=>[20,20+80*t]).map((p,i)=>i===2?{...p,r:25}:p),
  path(8,t=>[20,20+80*t]).map((p,i)=>i===2?{...p,y:NaN}:p)
]) assert.equal(inferDrop(invalid),null);

let seed=9;
const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
for(let j=0;j<80;j++) {
  const n=5+j%10, span=.2+random()*2.6, off=random()*30;
  const slope=10+random()*30,bend=65+random()*60;
  const pts=Array.from({length:n},(_,i)=>{
    const u=(i+(i===0||i===n-1 ? 0 : (random()-.5)*.3))/(n-1);
    return {t:off+span*u,x:70+2*u+random()*.3,y:10+slope*u+bend*u*u+random()*.3,r:9+random()*2};
  });
  const m=check(pts,'accelerating');
  assert.ok(m.error<2 && m.error<m.baseline);
}
console.log('Descent checks passed, including 80 short irregular trajectories.');
