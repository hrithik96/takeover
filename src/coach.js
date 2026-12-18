// Search the player's one-shot environment. No recorded path or future frame
// is needed. Angles are radians and power is launch speed in m/s.
globalThis.findLine = async function findLine(layout, turn, alive) {
  'use strict';
  alive ??= () => true;
  const {angle, power, side} = turn ?? {};
  if (!alive() || ![angle,power,side].every(Number.isFinite) ||
      power < .3 || power > 4.8 || Math.abs(side) > 1) return null;
  const start = performance.now(), degree = Math.PI / 180;
  let env, best = null, tried = 0, lastYield = start;
  try { env = globalThis.createShotEnv(layout); } catch { return null; }
  const [cue, ...targets] = env.reset().observation;
  const seen = new Set();
  // Prefer unchanged spin. Within a spin setting, trade 12° of aim for
  // 1 m/s of speed. This is a bounded search, not a guaranteed global optimum.
  function candidate(delta, speed) {
    return {delta, speed, cost: delta*delta + (12*(speed-power))**2};
  }
  async function search(queue, spin, budget) {
    queue.sort((a,b) => a.cost-b.cost);
    for (const c of queue) {
      if (!alive()) return;
      if (best && c.cost >= best.cost) break;
      if (performance.now()-lastYield >= 8) {
        await new Promise(resolve => setTimeout(resolve,0));
        lastYield = performance.now();
        if (!alive()) return;
      }
      if (performance.now()-start >= budget) return;
      const key = [c.delta,c.speed,spin].join('/');
      if (seen.has(key)) continue;
      seen.add(key);
      const move = {angle:angle+c.delta*degree, power:c.speed, side:spin};
      env.reset();
      tried++;
      try {
        const result = env.step(move);
        if (result.reward === 1) {
          best = {...c, move, simulation:result.simulation};
          break;
        }
      } catch (e) {
        if (e.message !== 'Ambiguous contact sequence') throw e;
      }
    }
  }

  // Include the angular span of each target so narrow direct shots do not
  // fall between samples, plus a wider sweep for cushion-first solutions.
  const angles = new Set([0]);
  for (let i=1; i<=40; i++) { angles.add(i*.25); angles.add(-i*.25); }
  for (let i=-180; i<180; i++) angles.add(i);
  for (const [x,y] of targets) {
    const dx = x-cue[0], dy = y-cue[1];
    const center = Math.atan2(dy,dx)-angle;
    const half = Math.asin(Math.min(1,.0615/Math.hypot(dx,dy)));
    for (let i=-10; i<=10; i++) {
      const a = center+i*half/10;
      angles.add(Math.atan2(Math.sin(a),Math.cos(a))/degree);
    }
  }
  const queue = [];
  const speeds = new Set([power,power-.35,power+.35,power-.85,power+.85,2.1,3.5,4.8]);
  for (const v of speeds) if (v>=.3 && v<=4.8)
    for (const d of angles) queue.push(candidate(d,v));
  await search(queue,side,840);
  if (!best && alive()) {
    const fallback = queue.filter(c => c.speed===4.8 || c.speed===3.5 || c.speed===power);
    const spins = [0,-.6,.6].filter(s=>s!==side).sort((a,b)=>Math.abs(a-side)-Math.abs(b-side));
    for (const s of spins) {
      await search(fallback,s,1160);
      if (best || !alive()) break;
    }
  }
  if (!best || !alive()) return null;
  // Refine locally while retaining the last verified solution.
  for (const scale of [1,.5,.25,.1,.05]) {
    for (let pass=0; pass<4 && best.cost>0; pass++) {
      const prev = best, local = [];
      for (const d of [-scale,0,scale]) for (const v of [-scale/10,0,scale/10]) {
        const speed = prev.speed+v;
        if (speed>=.3 && speed<=4.8) local.push(candidate(prev.delta+d,speed));
      }
      await search(local,prev.move.side,1250);
      if (!alive()) return null;
      if (best===prev) break;
    }
  }
  return {...best.move, simulation:best.simulation, tried};
};
