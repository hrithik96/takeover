'use strict';
const assert = require('node:assert/strict');
require('../src/physics.js');
require('../src/environment.js');
require('../src/coach.js');

// Striker-first measurements from example.mp4 and second.mp4 in diags1.log.
const scenes = [
  [[-.5645592368268411,.5892145303815779],[-.7434602081169589,.366159219706361],[-1.3745007379765766,.6020217357931291]],
  [[-.10065701098462418,.06127181695609847],[-.766503971703017,.060415923385344635],[-.7835300367981433,.2945465107862407]]
];

async function check(layout, action) {
  const initial = structuredClone({layout, action});
  const env = createShotEnv(layout);
  env.reset();
  const prior = env.step(action).reward;
  const start = performance.now();
  const result = await findLine(layout, action, () => true);
  const ms = performance.now()-start;
  assert.ok(result, 'expected a two-contact alternative');
  assert.deepEqual({layout, action}, initial);
  const {angle,power,side,tried,simulation} = result;
  assert.equal(side, action.side);
  assert.ok(tried>=1);
  assert.ok(ms<1500, 'search exceeded interactive budget');
  // Fresh environment, no dependence on a cached reward or trajectory.
  env.reset();
  const replay = env.step({angle,power,side});
  assert.equal(replay.reward,1);
  assert.deepEqual(replay.info.events, simulation.events);
  assert.deepEqual(replay.simulation.sample(.4), simulation.sample(.4));
  const delta = Math.abs(angle-action.angle)*180/Math.PI;
  if (prior===1) {
    assert.equal(tried,1);
    assert.deepEqual({angle,power,side},action);
  }
  return {ms:Math.round(ms),tried,prior,delta:+delta.toFixed(2),power:+power.toFixed(3),side};
}

async function main() {
  const badAim = {angle:0,power:.3,side:0};
  assert.equal(await findLine(scenes[0],badAim,()=>false),null);
  assert.equal(await findLine(null,badAim),null);
  assert.equal(await findLine(scenes[0],{...badAim,power:NaN}),null);
  let active = true;
  setTimeout(()=>{active=false},0);
  assert.equal(await findLine(scenes[0],badAim,()=>active),null,'yield and cancel on the next event loop turn');
  const timings = [];
  for (const layout of scenes) {
    const [[x,y],[u,v]] = layout;
    const near = await check(layout,{angle:Math.atan2(v-y,u-x),power:3.55,side:0});
    assert.ok(near.delta<4);
    assert.equal(near.power,3.55);
    timings.push(near);
    for (const action of [badAim,{angle:Math.PI/2,power:2.5,side:-.6},
      {angle:0,power:4.8,side:.6},{angle:-133*Math.PI/180,power:3.55,side:0}])
      timings.push(await check(layout,action));
  }
  console.table(timings);
  console.log('PASS: both observed layouts, cancellation, poor aim, spin preservation and independent replay.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
