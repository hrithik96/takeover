'use strict';
const assert=require('node:assert/strict');
require('../src/periodic.js');
const tau=2*Math.PI;
let seed=73;
const random=()=> (seed=(1664525*seed+1013904223)>>>0)/4294967296;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

function capture(motion,duration,hz=20,noise=.4) {
  const points=[];
  for(let i=0;i<duration*hz;i++){
    if(i&&random()<.05) continue;
    const u=(i+random()*.2)/hz;
    const {x,y}=motion(u);
    points.push({x:x+noise*(2*random()-1),y:y+noise*(2*random()-1),t:72.4+u,r:8});
  }
  return points;
}

function verify(points,kind,period,tolerance=2) {
  const before=JSON.stringify(points);
  const fit=inferPeriodic(points);
  assert.equal(JSON.stringify(points),before);
  assert.equal(fit?.kind,kind);
  assert.ok(Math.abs(fit.period-period)<period*.025,fit.period);
  assert.ok(fit.error<tolerance&&fit.error<fit.baseline*.55,fit.error);
  assert.equal(fit.split,points[Math.floor(points.length*.8)].t);
  assert.equal(fit.end,points.at(-1).t);
  const test=points.filter(p=>p.t>=fit.split);
  const error=Math.sqrt(test.reduce((s,p)=>s+distance(p,fit.forecast(p.t))**2,0)/test.length);
  assert.ok(Math.abs(error-fit.error)<1e-9);
  // Changing only validation samples cannot change the estimated period or forecast.
  const changed=inferPeriodic(points.map(p=>p.t<fit.split?p:{...p,y:p.y+.5}));
  assert.equal(changed?.period,fit.period);
  assert.deepEqual(changed.forecast(fit.end),fit.forecast(fit.end));
  assert.ok(distance(fit.forecast(fit.start),fit.forecast(fit.end,{speed:0}))<1e-8);
  return fit;
}

for(const hz of [10,16,30]) for(const direction of [-1,1]){
  const circular=t=>({x:45+70*Math.cos(tau*t/2.2),y:89+direction*31*Math.sin(tau*t/2.2+.35)});
  const orbit=verify(capture(circular,6,hz),'rotation',2.2);
  const {start,period,forecast}=orbit;
  assert.ok(distance(forecast(start,{angle:Math.PI/2}),forecast(start+period/4))<1e-7);
  assert.ok(distance(forecast(start+1,{speed:2}),forecast(start+2))<1e-7);
  assert.ok(distance(forecast(start,{length:0}),{x:45,y:89})<.5);
  const line=t=>({x:50+direction*18*Math.sin(tau*t/2.6),y:70+55*Math.sin(tau*t/2.6)});
  verify(capture(line,8,hz),'oscillation',2.6);
}
verify(capture(t=>({x:95*Math.cos(.6*t),y:63*Math.sin(.6*t)}),7,20),'rotation',tau/.6);

// Independent velocity Verlet integrator in signed arc length, including
// drag and an optional pivot change at the bottom.
function physical(right,left,angle,drag,tilt) {
  const gravity=800, dt=.0005;
  let s=right*angle,v=0,t=0,period;
  const acc=()=>-gravity*Math.sin(s/(s<0?left:right));
  function position(time) {
    while(t<time) {
      const previous=v;
      v+=acc()*dt/2;
      v*=Math.exp(-drag*dt);
      s+=v*dt;
      v+=acc()*dt/2;
      if(previous>0&&v<=0&&!period) period=t;
      t+=dt;
    }
    const r=s<0?left:right, x=r*Math.sin(s/r),y=r*(Math.cos(s/r)-1);
    return {x:330+x*Math.cos(tilt)-y*Math.sin(tilt),y:250+y*Math.cos(tilt)+x*Math.sin(tilt)};
  }
  return {position,cycle:()=>period};
}

for(const [left,angle,drag,tilt] of [[190,.55,0,0],[190,1.15,.012,.23],[80,.66,.025,0],[125,.72,.01,-.18]]) {
  const sim=physical(190,left,angle,drag,tilt);
  const track=capture(sim.position,10,20);
  const fit=verify(track,'swing',sim.cycle(),4);
  assert.ok(distance(fit.forecast(fit.start),fit.forecast(fit.start,{angle:.2}))>8);
  assert.ok(distance(fit.forecast(fit.start+fit.period,{length:4}),fit.forecast(fit.start,{length:4}))>100);
}

const held=physical(160,95,.63,.015,.04);
const released=capture(t=>held.position(Math.max(0,t-2)),12,20);
const heldFit=verify(released,'swing',held.cycle(),4);
assert.ok(heldFit.start>released[0].t+1.7);
const stopped=t=>({x:10,y:20});
const orbit=t=>({x:80*Math.sin(3*t),y:55*Math.cos(3*t)});
for(const track of [
  null,[],[null],capture(stopped,4),capture(orbit,.6),capture(t=>({x:t*12,y:t*40}),6),
  capture(t=>({x:80*t,y:120-230*t+70*t*t}),4),
  capture(t=>({x:10*Math.sin(t),y:20*Math.sin(t)}),3),
  capture(t=>({x:40*random(),y:40*random()}),5),
  capture(t=>t>4?stopped(t):orbit(t),5),
  capture(t=>orbit(t*t/5),5),
  capture(t=>({x:20,y:100*Math.asin(Math.sin(3*t))}),8),
  capture(t=>({x:10*t+80*Math.sin(3*t),y:40*Math.cos(3*t)}),8),
  capture(t=>({x:40*t,y:120*Math.abs(Math.sin(2*t))}),7),
  capture(orbit,5).filter(p=>p.t<74||p.t>75.5),
  capture(orbit,5).reverse(),
  capture(orbit,5).map((p,i)=>i===11?{...p,t:Infinity}:p),
  capture(orbit,5).map(p=>({...p,t:0})),
]) assert.equal(inferPeriodic(track),null);
console.log('Periodic motion checks passed');
