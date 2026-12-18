'use strict';
const assert=require('node:assert/strict');
require('../src/brief.js');
const close=(actual,expected,tolerance=1e-6) =>
  assert.ok(Math.abs(actual-expected)<tolerance,`expected ${expected} ± ${tolerance}, got ${actual}`);
function path(n,xy) {
  return Array.from({length:n},(_,i) => {
    const t=i/(n-1);
    const [x,y]=xy(t,i);
    return {t:t+7,x,y,r:6};
  });
}

function check(points,kind) {
  const m=inferBrief(points);
  assert.equal(m?.kind,kind);
  assert.equal(m.brief,true);
  assert.equal(m.trainCount,Math.round(.7*points.length));
  assert.equal(m.testCount,points.length-m.trainCount);
  assert.equal(m.split,points[m.trainCount-1].t);
  assert.equal(m.confidence,m.trainCount<6?'low':'limited');
  const residuals=points.slice(m.trainCount).map(p => {
    const q=m.forecast(p.t);
    return (q.x-p.x)**2+(q.y-p.y)**2;
  });
  close(m.error,Math.sqrt(residuals.reduce((a,b)=>a+b)/m.testCount));
  const altered=inferBrief(points.map((p,i) => i<m.trainCount ? p : {...p,x:p.x+60,y:p.y-80}));
  assert.deepEqual(altered.parameters,m.parameters);
  assert.equal(altered.kind,kind);
  close(altered.fitError,m.fitError);
  assert.ok(altered.error>90);
  return m;
}

const glide=check(path(4,t=>[100-90*t,30]),'glide');
assert.equal(glide.testCount,1);
close(glide.error,0);
close(glide.forecast(8,{speed:0}).x,100);
close(glide.forecast(8,{angle:-Math.PI/2}).y,-60);
assert.throws(()=>glide.forecast(8,{speed:-1}),RangeError);

const short=check(path(4,t=>[50,20+40*t+60*t*t]),'flight');
close(short.parameters.gravity,120);
close(short.error,0);
const fall=check(path(5,t=>[50,10+80*t*t]),'flight');
close(fall.error,0);
close(fall.forecast(8,{gravityScale:.5}).y,50);
assert.throws(()=>fall.forecast(8,{gravityScale:-1}),RangeError);
close(fall.forecast(8,{speed:0}).y,90);
assert.ok(fall.baseline>10);
const release=check(path(5,(t,i)=>[50,10+80*t*t+(i===3?6:0)]).map(p=>({...p,r:12})),'flight');
assert.equal(release.parameters.release,true);
close(release.forecast(8).y,90);
const roll=check(path(7,t=>[140-110*t+50*t*t,70]),'roll');
close(roll.stopTime,8.1);
close(roll.forecast(9).x,79.5);
close(roll.forecast(9,{speed:.5}).x,124.875);

for(const sign of [-1,1]) {
  const points=path(28,t=>[110+sign*(t<.32 ? 180*t : 57.6-120*(t-.32)),40+10*t]);
  const m=check(points,'reflection');
  close(m.impactTime,7.32);
  close(m.parameters.restitution,2/3);
  close(m.error,0);
  close(m.forecast(8,{restitution:0}).x,110+sign*57.6);
  close(m.forecast(8,{restitution:1}).x,110+sign*(57.6-180*.68));
  close(m.forecast(8,{speed:.2}).x,110+sign*36);
  close(m.forecast(8,{angle:Math.PI}).x,110-sign*180);
  close(m.forecast(8,{speed:0}).y,40);
  assert.throws(()=>m.forecast(8,{restitution:-.1}),RangeError);
}
const braking=check(path(40,t=>[20+(t<.32 ? 180*t : 57.6-120*(t-.32)+15*(t-.32)**2),20]),'reflection');
close(braking.parameters.returnDeceleration,30);
assert.ok(braking.error<.1);
close(braking.forecast(13).x,braking.forecast(14).x);

// A synthetic clip held for four display frames per captured position.
const repeated=check(path(80,(t,i)=>{
  const k=Math.floor(i/4);
  return [100+k,130-18*k+.9*k*k];
}),'flight');
assert.equal(repeated.effectiveCount,14);
close(repeated.error,0);
close(repeated.parameters.period,4/79);

for(const bad of [
  undefined,{},[],path(3,t=>[50*t,60]),
  path(4,t=>[2*t,0]),path(5,t=>[120,120]),
  path(4,t=>[40*t,30]).map((p,i)=>i===2 ? {...p,t:7} : p),
  path(4,t=>[40*t,30]).map((p,i)=>i===2 ? {...p,x:NaN} : p),
  path(5,t=>[80*t,40]).map((p,i)=>i===2 ? {...p,r:25} : p),
  path(5,(t,i)=>[120*t,i===1?50:20]),
  path(6,(t,i)=>[80*t+(i===1?50:0),40]),
  path(15,t=>[t<.32?180*t:57.6-260*(t-.32),50]) // faster after reflection
]) assert.equal(inferBrief(bad),null);

let seed=12;
const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
for(let j=0;j<48;j++) {
  const n=5+j%3, duration=.25+rand()*1.5;
  const pts=path(n,t=>[50+rand()*.2,20+40*t+100*t*t+rand()*.2]);
  pts.forEach(p=>p.t=10+(p.t-7)*duration);
  const model=check(pts,'flight');
  assert.ok(model.error<1.5 && model.error<model.baseline);
}
console.log('Brief motion checks passed, including 48 noisy short falls.');
