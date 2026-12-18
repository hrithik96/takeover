/* One shot per episode. The observation contains only table coordinates in
   metres, striker first. Load physics.js before running the environment. */
globalThis.createShotEnv = function createShotEnv(layout) {
  'use strict';
  const radius = .03075;
  if (!Array.isArray(layout) || layout.length !== 3) throw RangeError('Expected three ball centers');
  const start = Array.from(layout, p => {
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) ||
        !(Math.abs(p[0]) <= 1.42-radius && Math.abs(p[1]) <= .71-radius))
      throw RangeError('Invalid ball center');
    return [p[0], p[1]];
  });
  for (const [i, [x,y]] of start.entries()) {
    for (let j=0; j<i; ++j)
      if (Math.hypot(x-start[j][0], y-start[j][1]) < 2*radius-1e-12)
        throw RangeError('Overlapping ball centers');
  }
  let ready = false;
  return {
    reset() {
      ready = true;
      return {observation: start.map(p => p.slice())};
    },
    step(action) {
      if (!ready) throw Error('Call reset() before each shot');
      const {angle, power, side} = action ?? {};
      // Radians from +x, launch speed in m/s, signed side offset.
      if (![angle, power, side].every(Number.isFinite)) throw RangeError('Expected angle, power and side');
      const simulation = globalThis.Carom.simulate({layout: start, angle, power, side, railFriction: .22});
      ready = false;
      const {duration, events, hits} = simulation;
      const observation = simulation.sample(duration).map(({x,y}) => [x,y]);
      // The solver lists each object touched directly by the striker once.
      return {
        observation, reward: hits.length / 2, terminated: true, truncated: false,
        info: {duration, hits, events}, simulation
      };
    }
  };
};
