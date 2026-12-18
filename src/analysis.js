// All distances are pixels in the analysis frame. Times are presentation seconds.
(() => {
  'use strict';
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
  function qualify(model,points) {
    if (!model || !points || points.length < 8) return null;
    const {start,end,error,baseline,kind,split} = model;
    if (!(start < split && split < end && end-start >= .24 && Number.isFinite(error+baseline))) return null;
    const radius = points.map(p=>p.r).sort((a,b)=>a-b)[Math.floor(points.length/2)];
    const extent = Math.max(...points.map(p=>distance(p,points[0])));
    if (!(radius >= 2 && extent >= Math.max(12,radius*3))) return null;
    const tolerance = Math.min(6,Math.max(1.6,.85*radius),extent*.065);
    if (error > tolerance || (kind !== 'glide' && error > baseline*.85)) return null;
    const score = Math.log1p(extent)*Math.sqrt(Math.min(90,points.length)) / (1+error/tolerance);
    return {model,points,radius,score};
  }
  globalThis.analyseTracks = tracks => {
    if (!Array.isArray(tracks) || !tracks.length) return null;
    const selected = tracks.slice(0,12);
    const collision = inferImpact(selected);
    const pair = qualify(collision,collision?.points);
    if (pair) return pair;
    const candidates = [];
    for (const {points} of selected) {
      if (!points || points.length < 8) continue;
      for (const infer of [globalThis.inferRamp,inferPeriodic,inferMotion]) {
        const choice = qualify(infer?.(points),points);
        if (choice) { candidates.push(choice); break; }
      }
    }
    return candidates.sort((a,b)=>b.score-a.score)[0] || null;
  };

  // Minimize screen-space error at a fixed time, without extrapolating the
  // recording. Roll and ramp preserve the direction of their supporting plane.
  globalThis.solveTarget = (model,target) => {
    if (!target || !Number.isFinite(target.x+target.y)) throw new RangeError('Invalid target');
    const {kind,end} = model;
    const free = ['flight','bounce','impact','glide'].includes(kind);
    let best;
    function consider(speed,angle) {
      const options = {speed:clamp(speed,.5,1.5), angle:free?clamp(angle,-Math.PI/4,Math.PI/4):0};
      const point = model.forecast(end,options);
      const miss = distance(point,target);
      const cost = miss+.001*(Math.abs(options.speed-1)+Math.abs(options.angle));
      if (Number.isFinite(cost) && (!best || cost<best.cost)) best={options,point,miss,cost};
    }
    for (let i=0;i<=20;i++) {
      const n=free?10:0;
      for (let j=-n;j<=n;j++) consider(.5+i*.05,j*Math.PI/40);
    }
    if (!best) throw new RangeError('No finite trajectory');
    for (let step=.025;step>.00004;step/=2) {
      const {speed,angle}=best.options;
      for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) consider(speed+i*step,angle+j*step*1.6);
    }
    return best;
  };
})();
