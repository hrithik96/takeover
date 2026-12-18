'use strict';
const assert=require('node:assert/strict');
require('../src/physics.js');
const {simulate,guide}=globalThis.Carom;
function near(x,y,e=1e-10) {assert.ok(Math.abs(x-y)<=e,JSON.stringify({x,y,e}));}
function dist(a,b) {return Math.hypot(a.x-b.x,a.y-b.y);}
const win=simulate(), start=win.sample(0), R=.03075;
assert.deepEqual(win.hits,[1,2]);
assert.deepEqual(win.events.map(x=>x.kind),['ball','ball','rail']);
for(const q of start) assert.deepEqual(q.q,[0,0,0,1]);
near(start[0].x,-.125);near(start[0].y,-.089);
const twin=simulate({angle:Carom.angle,power:Carom.power});
assert.deepEqual(twin.events,win.events);
for(let t of [.02,.102,.5,.9,1.53,2.24,4])assert.deepEqual(twin.sample(t),win.sample(t));
assert.deepEqual(win.sample(-1),start);
assert.deepEqual(win.sample(1e3),win.sample(win.duration));
assert.deepEqual(simulate({power:.91}).hits,[1]);
assert.deepEqual(simulate({angle:Math.PI,power:.35}).hits,[]);
assert.deepEqual(guide({angle:0}),{x:1,y:0});
near(Math.hypot(...Object.values(guide())),1);
for (const invalid of [{angle:Infinity},{power:5},{power:0},{power:NaN},{layout:[[0,0],[0,.01],[1,0]]},{layout:[[0,0],[-1.4,0],[0,.2]]},{layout:null},{layout:[[],[],[]]},{layout:[[0,0],[0,.1],[1,NaN]]}])
  assert.throws(()=>simulate(invalid),RangeError);

// Independent closed-form rolling and slide distances with a center strike.
const layout=[[0,0],[.05,.36],[-.15,-.6]], launch=.47;
const clear=simulate({angle:0,power:launch,layout});
const ts=2*launch/(7*.20*9.81),vr=5*launch/7;
const ds=(launch+vr)*.5*ts;
const dr=vr*vr/(2*.016*9.81);
const end=clear.sample(clear.duration);
near(end[0].x,ds+dr,6e-6);near(end[0].y,0);
near(clear.duration,ts+vr/(.016*9.81),1/360);
near(end[1].y,.36);near(end[2].x,-.15);
const spin=vr*ts*.5/R+dr/R;
near(end[0].q[1],Math.sin(spin*.5),.0001);
near(end[0].q[3],Math.cos(spin*.5),.0001);
assert.deepEqual(clear.hits,[]);
assert.deepEqual(layout,[[0,0],[.05,.36],[-.15,-.6]]);

// Ball-ball time of impact before the onset of rolling.
const fast=simulate({angle:0,power:2.4,layout:[[0,0],[.124,0],[.4,.25]]});
const tImpact=(2.4-Math.sqrt(2.4**2-2*.2*9.81*(.124-2*R)))/(.20*9.81);
near(fast.events[0].t,tImpact,2e-6);
const p0=fast.sample(fast.events[0].t);near(dist(p0[0],p0[1]),R*2,2e-7);
const post=fast.sample(fast.events[0].t+.003);
assert.ok(post[1].x-p0[1].x>0.006);assert.ok(post[0].x-p0[0].x<.0005);
const reversed=simulate({angle:0,power:2.4,layout:[[0,0],[.4,.25],[.124,0]]});
assert.deepEqual(reversed.hits,[2]);near(reversed.events[0].t,tImpact,2e-6);

// A non-striker collision cannot earn the second point.
const line=simulate({angle:0,power:1.25,layout:[[0,0],[.14,0],[.36,0]]});
assert.ok(line.events.some(e=>e.kind==='ball'&&e.a===1&&e.b===2));
assert.deepEqual(line.hits,[1]);
const cushion=simulate({angle:0,power:2.4,layout:[[1.35,-.15],[.2,.5],[-.1,.4]]});
const railTime=cushion.events[0].t;assert.equal(cushion.events[0].kind,'rail');
near(cushion.sample(railTime)[0].x,1.42-R,1e-10);
assert.ok(cushion.sample(railTime+.1)[0].x<1.42-R);
let frames=0, collisions=0;
for(let i=0;i<160;i++){
  const a=i*2*Math.PI/160;
  const shot=simulate({power:i%2?2.4:.3+(i%11)/11*2,angle:a});
  assert.ok(shot.duration>0 && shot.duration<20);
  let last=-1;
  for(const event of shot.events) {
    assert.ok(event.t>=last && event.t<=shot.duration+1e-12);
    last=event.t;
    assert.ok(event.speed>=0 && Number.isFinite(event.speed));
    if(event.kind==='ball'){
      const pts=shot.sample(event.t);near(dist(pts[event.a],pts[event.b]),R*2,1e-8);
    }
    collisions++;
  }
  for(let j=0;j<=shot.duration*45;j++){
    const pts=shot.sample(j/45);
    for(let a=0;a<3;a++){
      const ball=pts[a];
      assert.ok(Math.abs(ball.x)<=1.42-R+1e-8 && Math.abs(ball.y)<=.71-R+1e-8);
      near(Math.hypot(...ball.q),1,1e-10);
      for(let b=0;b<a;b++)assert.ok(dist(ball,pts[b])>=R*2-5e-6);
    }
    frames++;
  }
}
console.log('PASS: deterministic replay, slide and rolling analytic motion, spin, collision timing, rail and score, validation, 160 angle sweep.',{frames,collisions});

// Mirror two identical perpendicular shots across the x axis. Side spin
// changes only the sign of the tangential response on this symmetric layout.
const rebound = side => simulate({angle:0,power:3.55,layout:[[1,0],[0,.6],[0,-.6]],side,railFriction:.22});
const left=rebound(.6),right=rebound(-.6);
near(left.events[0].t,right.events[0].t);
const after=left.events[0].t+.035;
near(left.sample(after)[0].x,right.sample(after)[0].x);
near(left.sample(after)[0].y,-right.sample(after)[0].y);
assert.ok(Math.abs(left.sample(after)[0].y)>.001);
for(const bad of [NaN,1.01,-1.001,Infinity])assert.throws(()=>rebound(bad),RangeError);
let extra=0;
for(const side of [-1,-.6,0,.6,1])for(const power of [.3,3.55,4.8])for(let i=0;i<24;i++){
 const shot=simulate({power,side,angle:i*Math.PI/12,railFriction:.22});
 for(let t=0;t<=shot.duration;t+=1/30){
   const pts=shot.sample(t);extra++;
   for(let k=0;k<3;k++){
    const p=pts[k];assert.ok(Math.abs(p.x)<=1.42-R+1e-8&&Math.abs(p.y)<=.71-R+1e-8);
    for(let l=k+1;l<3;l++)assert.ok(dist(p,pts[l])>2*R-5e-6);
   }
 }
}
console.log('PASS: mirrored spin, out-of-range side inputs and 360 full-range shots.',{extra});
