'use strict';
const assert=require('node:assert/strict');
require('../src/tether.js');
const solve=globalThis.solveTether;
const still=Array.from({length:61},(_,i)=>({t:2+i/15,x:90,y:20}));
const length=48,gravity=9.81/.5;
const free=solve(still,length,.01,0);
const energy=p=>p.omega**2/2+gravity*(1-Math.cos(p.angle));
const period=2*Math.PI/Math.sqrt(gravity);
assert.ok(Math.abs(free.find(p=>p.angle<0).t-2-period/4)<1/240);
assert.equal(free.at(-1).t,6);
for(const p of free){
 assert.ok(Math.abs(Math.hypot(p.x-p.px,p.y-p.py)-length)<1e-10);
 assert.ok(Math.abs(energy(p)-energy(free[0]))<1e-10);
}
const damped=solve(still,length,1);
assert.ok(energy(damped.at(-1))<.3*energy(damped[0]));
// A change of inertial frame cannot excite a stationary bob.
const drift=still.map(({t},i)=>{t+=.008*Math.sin(i);return {t,x:50*t,y:10*t}});
assert.ok(solve(drift,length).every(p=>Math.abs(p.angle)<1e-10));
const accelerating=still.map(({t})=>({t,x:90+60*(t-2)**2,y:20}));
const forced=solve(accelerating,length);
assert.ok(forced.find(p=>p.t>=2.5).angle<-.1,'bob lags rightward acceleration');
const falling=still.map(({t})=>({t,x:90,y:20+60*(t-2)**2}));
assert.ok(solve(falling,length,1).find(p=>p.t>=2.3).angle>damped.find(p=>p.t>=2.3).angle);
for(const path of [[],[...still,still[0]],still.slice(0,2),[...still,{x:1,y:NaN,t:6.1}]])assert.deepEqual(solve(path,length),[]);
assert.deepEqual(solve(still,0),[]);
console.log('Tether period, length, energy, damping, moving pivot and input checks passed');
