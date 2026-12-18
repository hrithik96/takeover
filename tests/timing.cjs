'use strict';
const assert=require('node:assert/strict');
require('../src/timing.js');
function scene(mode){
 return Array.from({length:50},(_,i)=>{
  const width=100,height=60,data=new Uint8ClampedArray(4*width*height);
  data.fill(mode==='flash'&&i===20?255:35);
  if(mode==='move'&&i>18&&i<30){
   for(let y=22;y<34;y++)data.fill(215,(y*width+i*3)*4,(y*width+i*3+10)*4);
  }
  return {width,height,t:i/10,data};
 });
}
assert.equal(motionTimeline(scene('still')),null);
assert.equal(motionTimeline(scene('flash')),null);
const a=motionTimeline(scene('move'));
assert.ok(a.start<1.9&&a.end>2.9&&a.peak>=1.9&&a.peak<=3);
assert.ok(a.profile.every(p=>p.value>=0&&p.value<=1));
const bad=scene('move');bad[2].t=0;assert.equal(motionTimeline(bad),null);
console.log('PASS motion interval, still frame, exposure flash, malformed sample');
