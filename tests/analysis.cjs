'use strict';
const assert=require('node:assert/strict');
for(const name of ['tracks','dynamics','impact','periodic','ramp','analysis'])require('../src/'+name+'.js');
assert.equal(analyseTracks([]),null);
const track=f=>({points:Array.from({length:31},(_,i)=>({t:i/30,r:6,...f(i/30)}))});
for(const [kind,path] of [
 ['glide', t=>({x:20+t*160,y:70+t*10})],
 ['roll', t=>({x:20+t*160-40*t*t,y:80})],
 ['flight', t=>({x:20+t*160,y:95-t*155+180*t*t})]
]){
 const {model:m}=analyseTracks([track(path)]);
 assert.equal(m.kind,kind);
 for(const speed of [.6,.8,1,1.1,1.39]){
  const angle=kind==='roll'?0:.21;
  const target=m.forecast(m.end,{speed,angle});
  const answer=solveTarget(m,target);
  assert.ok(answer.miss<.05,kind+' miss '+answer.miss);
  assert.ok(Math.abs(answer.options.speed-speed)<.001);
  assert.ok(Math.abs(answer.options.angle-angle)<.001);
 }
 assert.throws(()=>solveTarget(m,{x:Infinity,y:0}),RangeError);
 const far=solveTarget(m,{x:1e5,y:-1e5});
 assert.ok(far.miss>1e4&&far.options.speed<=1.5&&Math.abs(far.options.angle)<=Math.PI/4);
}
const diverges=track(t=>({x:60+110*t,y:100+(t>.7?35:0)}));
assert.equal(analyseTracks([diverges]),null,'late disagreement');
console.log('PASS inverse targets, unreachable targets and withheld disagreement');
