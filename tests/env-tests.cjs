'use strict';
const assert = require('node:assert/strict');
require('../src/physics.js');
require('../src/environment.js');

// First extraction in diags1.log, example.mp4 at 3.0796875 s, yellow strikes.
const scene = [
  [-.5645592368268411, .5892145303815779],
  [-.7434602081169589, .366159219706361],
  [-1.3745007379765766, .6020217357931291]
];
for (const invalid of [undefined, [], [scene[0], ...scene.slice(0,2)],
  [[1.4,0], ...scene.slice(1)], [[0,NaN], ...scene.slice(1)]])
  assert.throws(() => createShotEnv(invalid), RangeError);

const input = scene.map(p => p.slice());
const env = createShotEnv(input);
input[0][0] = 0;
assert.throws(() => env.step({}), /reset/);
const first = env.reset();
assert.deepEqual(first, {observation: scene});
first.observation[1][0] = 0;
assert.deepEqual(env.reset(), {observation: scene});
for (const bad of [{}, {angle:NaN,power:1,side:0}, {angle:1,power:0,side:0},
  {angle:1,power:1,side:2}, {angle:1,power:1}])
  assert.throws(() => env.step(bad), RangeError);

// Verify direct contact pairs independently, including a repeat and a chain.
for (const [degrees,power,pairs,reward] of [
  [-176,1.4,[],0], [-180,1.4,[[0,2],[0,2]],.5],
  [167,2.1,[[0,2],[1,2]],.5], [-133,3.55,[[0,1],[0,2]],1]
]) {
  const action = {angle:Math.PI*degrees/180, power, side:0};
  const result = env.step(action);
  assert.deepEqual(result.info.events.filter(e => e.kind==='ball').map(e => [e.a,e.b]), pairs);
  assert.equal(result.reward,reward);
  assert.equal(result.terminated,true);
  assert.equal(result.truncated,false);
  assert.deepEqual(result.simulation.sample(0).map(({x,y}) => [x,y]),scene);
  assert.deepEqual(result.observation,result.simulation.sample(result.info.duration).map(({x,y}) => [x,y]));
  assert.throws(() => env.step(action), /reset/);
  env.reset();
  const replay = env.step({...action,layout:[],railFriction:0,reward:7});
  assert.deepEqual(replay.info,result.info);
  assert.deepEqual(replay.observation,result.observation);
  assert.deepEqual(replay.reward,result.reward);
  assert.deepEqual(env.reset(),{observation:scene});
}
const spin = {angle:1.1,power:3,side:-.8};
assert.deepEqual(env.step(spin).info.events,Carom.simulate({...spin,layout:scene,railFriction:.22}).events);
// The successful action above misses on the second extracted scene (second.mp4).
const other = createShotEnv([
  [-.10065701098462418,.06127181695609847],
  [-.766503971703017,.060415923385344635],
  [-.7835300367981433,.2945465107862407]
]);
other.reset();
assert.equal(other.step({angle:-133*Math.PI/180,power:3.55,side:0}).reward,0);
console.log('PASS: isolated reset, explicit actions, deterministic replay, player parity, miss, repeat, indirect and double contact.');
