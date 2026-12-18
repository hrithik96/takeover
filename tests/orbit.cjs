'use strict';
const assert=require('node:assert/strict');
require('../src/orbit.js');
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const tau=2*Math.PI;
const width=240,height=144;
function frames(objects) {
  return Array.from({length:48},(_,i)=>{
    const data=new Uint8ClampedArray(width*height*4);
    const u=(i+.08*Math.sin(i))/16;
    for(const object of objects) {
      const {x,y,r=5,light=190}=object(u);
      for(let a=Math.floor(x-r);a<=x+r;a++) for(let b=Math.floor(y-r);b<=y+r;b++) {
        if(a<0||a>=width||b<0||b>=height||(a+.5-x)**2+(b+.5-y)**2>r*r) continue;
        data.set([light,light,light,255],(b*width+a)*4);
      }
    }
    return {data,t:43+u,width,height};
  });
}

const orbit=(offset,sign=1,light=198)=>u=>({
  x:120+sign*81*Math.cos(.5+tau*u/9),y:offset+38*Math.sin(.5+tau*u/9),light
});

for(const sign of [1,-1]) for(const light of [135,240]) {
  const motion=orbit(47,sign,light);
  const fit=detectOrbit(frames([motion]));
  assert.equal(fit?.model.kind,'rotation');
  const {model,points,radius}=fit;
  assert.ok(Math.abs(radius-5)<.3);
  assert.equal(points.length,48);
  assert.equal(model.split,points[36].t);
  assert.ok(Math.abs(model.period-9)<.6);
  assert.ok(model.error<model.baseline*.75&&model.error<1);
  const test=points.slice(36);
  const rms=Math.sqrt(test.reduce((s,p)=>s+distance(p,model.forecast(p.t))**2,0)/test.length);
  assert.ok(Math.abs(model.error-rms)<1e-8);
  const modified=inferOrbit(points.map(p=>p.t<model.split?p:{...p,y:p.y+.25}));
  assert.equal(modified.period,model.period);
  assert.deepEqual(modified.forecast(model.end),model.forecast(model.end));
  assert.ok(distance(model.forecast(model.start,{angle:Math.PI/2}),
    model.forecast(model.start+model.period/4))<1e-7);
  assert.deepEqual(model.forecast(model.end,{speed:0}),model.forecast(model.start));
  assert.ok(distance(model.forecast(model.end,{length:0}),{x:120,y:47})<2);
  assert.equal(inferOrbit(points.map((p,i)=>i<36?p:{...p,x:p.x+24})),null);
}

for(const objects of [
  [], [()=>({x:70,y:90})],
  [u=>({x:15+50*u,y:100-u*12})],
  [u=>({x:10+55*u,y:20+32*(u-1.5)**2})],
  [u=>({x:110+4*Math.cos(u),y:70+4*Math.sin(u)})],
  [orbit(5),orbit(87,-1)],
]) assert.equal(detectOrbit(frames(objects)),null);
for(const arg of [null,{},[],new Array(24),frames([]).reverse()]) {
  assert.equal(detectOrbit(arg),null);
  assert.equal(inferOrbit(arg),null);
}
console.log('Partial orbit checks passed');
