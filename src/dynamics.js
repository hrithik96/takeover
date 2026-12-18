// Image-plane motion inference. No DOM, scene IDs, frame-rate assumptions or learned weights.
(() => {
  'use strict';
  const median = xs => xs.slice().sort((a,b) => a-b)[Math.floor(xs.length/2)];
  const rms = xs => Math.sqrt(xs.reduce((s,x) => s+x*x,0)/xs.length);
  const dot = (a,b) => a.reduce((s,x,i) => s+x*b[i],0);
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

  // Small weighted normal systems, with time normalized to [0,1]. Reject singular fits.
  function leastSquares(rows, values, weights) {
    const n = rows[0].length;
    const m = Array.from({length:n}, () => Array(n+1).fill(0));
    rows.forEach((row,i) => {
      for (let j=0;j<n;j++) {
        const w = row[j]*(weights ? weights[i] : 1);
        for (let k=0;k<n;k++) m[j][k] += w*row[k];
        m[j][n] += w*values[i];
      }
    });
    for (let j=0;j<n;j++) {
      let best = j;
      for (let k=j+1;k<n;k++) if (Math.abs(m[k][j])>Math.abs(m[best][j])) best=k;
      [m[j],m[best]] = [m[best],m[j]];
      const pivot = m[j][j];
      if (Math.abs(pivot)<1e-10) return null;
      for (let k=j;k<=n;k++) m[j][k] /= pivot;
      for (let i=0;i<n;i++) if (i!==j) {
        const s = m[i][j];
        for (let k=j;k<=n;k++) m[i][k] -= s*m[j][k];
      }
    }
    return m.map(row => row[n]);
  }

  function regress(rows, values) {
    let weights, a;
    for (let iter=0;iter<5;iter++) {
      a = leastSquares(rows,values,weights);
      if (!a) return null;
      const residuals = rows.map((row,i) => Math.abs(dot(a,row)-values[i]));
      const limit = Math.max(.3,2*median(residuals));
      if (residuals.every(d => d<=limit)) break;
      weights = residuals.map(d => d<=limit ? 1 : limit/d);
    }
    return a;
  }

  // Integrate only until friction removes all forward speed.
  function travel(t,v,a) {
    if (!a) return t*v;
    const dt = Math.min(t,v/a);
    return dt*(v-.5*a*dt);
  }

  function contact(y,vy,g,floor) {
    const drop = Math.max(0,floor-y);
    const impact = Math.sqrt(vy*vy+2*g*drop);
    return vy>0 ? 2*drop/(impact+vy) : (impact-vy)/g;
  }

  // Sum completed bounce durations geometrically, including the finite settling limit.
  function height(t,y,vy,g,floor,e) {
    const first = contact(y,vy,g,floor);
    if (t<=first) return y+t*(vy+.5*g*t);
    let dt = t-first, up = e*(vy+g*first);
    if (up<=0) return floor;
    const period = 2*up/g;
    if (e===1) dt %= period;
    else if (dt>=period) {
      const fraction = dt*(1-e)/period;
      if (fraction>=1) return floor;
      const count = Math.floor(Math.log1p(-fraction)/Math.log(e));
      const exponent = count*Math.log(e);
      dt += period*Math.expm1(exponent)/(1-e);
      up *= Math.exp(exponent);
    }
    return Math.min(floor,floor+dt*(.5*g*dt-up));
  }

  function forecastFor({x,y,vx,vy,gravity:g,deceleration:a,floor,restitution},start) {
    return (t,{speed=1,angle=0,restitution:e=restitution}={}) => {
      if (![t,speed,angle].every(Number.isFinite) || speed<0 ||
          (floor!==null && (!Number.isFinite(e)||e<0||e>1))) {
        throw new RangeError('Expected finite inputs, nonnegative speed and restitution in [0,1].');
      }
      const dt = Math.max(0,t-start);
      const c = speed*Math.cos(angle), s = speed*Math.sin(angle);
      const dx = c*vx+s*vy, dy = c*vy-s*vx;
      if (a) {
        const v = Math.hypot(dx,dy);
        const scale = v ? travel(dt,v,a)/v : 0;
        return {x:x+scale*dx,y:y+scale*dy};
      }
      return {x:x+dx*dt, y:floor===null ? y+dt*(dy+.5*g*dt) : height(dt,y,dy,g,floor,e)};
    };
  }

  function minimize(lo,hi,score) {
    // Golden-section search reuses one fit at every step.
    const ratio = (Math.sqrt(5)-1)/2;
    let a = hi-ratio*(hi-lo), b = lo+ratio*(hi-lo);
    let left = score(a), right = score(b);
    for (let i=0;i<38;i++) {
      if (left<right) {
        hi=b; b=a; right=left;
        a=hi-ratio*(hi-lo); left=score(a);
      } else {
        lo=a; a=b; left=right;
        b=lo+ratio*(hi-lo); right=score(b);
      }
    }
    return (lo+hi)/2;
  }

  globalThis.inferMotion = function inferMotion(points) {
    if (!Array.isArray(points)||points.length<8||points.some((p,i) =>
      !p || ![p.t,p.x,p.y,p.r].every(Number.isFinite) || p.r<=0 || (i && p.t<=points[i-1].t))) return null;
    const n = Math.round(points.length*.7);
    const train = points.slice(0,n), test = points.slice(n);
    const start = train[0].t, split = train[n-1].t, end = test[test.length-1].t;
    const duration = split-start;
    if (duration<1e-5 || !Number.isFinite(end-start)) return null;
    const u = train.map(p => (p.t-start)/duration);
    const radius = median(train.map(p => p.r));
    if (train.some((p,i) => p.r<radius*.6 || p.r>radius*1.65 || (i && u[i]-u[i-1]>.41))) return null;
    const xs = train.map(p => p.x), ys = train.map(p => p.y);
    const range = values => values.reduce((a,b) => Math.max(a,b))-values.reduce((a,b) => Math.min(a,b));
    const extent = Math.hypot(range(xs),range(ys));
    if (extent<Math.max(6,1.75*radius)) return null;
    const linear = u.map(t => [1,t]);
    const xLine = regress(linear,xs), yLine = regress(linear,ys);
    if (!xLine||!yLine) return null;
    const rLimit = Math.max(1.25,.28*radius);
    const cap = 2.5*rLimit;
    const residuals = f => train.map(p => distance(p,f(p.t)));
    const loss = ds => rms(ds.map(d => Math.min(cap,d)));
    // Use an unbounded Huber objective inside parameter searches so badly
    // initialized candidates still have a slope toward lower residuals.
    const objective = ds => ds.reduce((s,d) => s+(d<cap ? d*d : cap*(2*d-cap)),0);
    const candidates = [];
    // Search in normalized time. Convert once to physical units for simulation.
    function candidate(kind,[x,vx],[y,vy],g=0,a=0,floor=null,restitution=null) {
      const parameters = {x,y,vx:vx/duration,vy:vy/duration,gravity:g/duration**2,
        deceleration:a/duration**2,floor,restitution};
      const forecast = forecastFor(parameters,start);
      const ds = residuals(forecast);
      const err = loss(ds);
      const extra = kind==='bounce' ? 3 : kind==='glide' ? 0 : 1;
      const score = (err*err+.04)*Math.exp(extra*Math.log(n)/n);
      const result = {kind,parameters,forecast,ds,err,score};
      candidates.push(result);
      return result;
    }
    const base = candidate('glide',xLine,yLine);
    const yCurve = regress(u.map(t => [1,t,t*t]),ys);
    if (yCurve && yCurve[2]>0) candidate('flight',xLine,yCurve,2*yCurve[2]);

    // For a fixed inverse stopping time k, position is linear in origin and velocity.
    function rolling(k,save=false) {
      const rows = u.map(t => [1,travel(t,1,k)]);
      const x = regress(rows,xs), y = regress(rows,ys);
      if (!x||!y) return Infinity;
      if (save) candidate('roll',x,y,0,k*Math.hypot(x[1],y[1]));
      return objective(rows.map((row,i) => Math.hypot(dot(row,x)-xs[i],dot(row,y)-ys[i])));
    }
    if (base.err>.15) {
      const k = minimize(0,Math.min(4,1/u[3]),rolling);
      if (k>.005) rolling(k,true);
    }

    // A velocity discontinuity at h is a hinge in y(t). Require a resolved approach
    // and rebound. Fit only through the first arc after contact if a second peak exists.
    const peaks = [];
    for (let i=2;i<n-2;i++) {
      if (ys[i]>=ys[i-1] && ys[i]>ys[i+1] &&
          ys[i]-Math.min(ys[i+1],ys[i+2])>.5 && ys[i]-Math.min(ys[i-1],ys[i-2])>.5) peaks.push(i);
    }
    for (const i of peaks.slice(0,4)) {
      const next = peaks.find(j => j>=i+4 && Math.abs(ys[j]-ys[i])<2*radius);
      const m = next || n;
      if (m<7 || m-i<3) continue;
      const values = ys.slice(0,m);
      function hinge(h,save=false) {
        const rows = u.slice(0,m).map(t => [1,t,t*t,Math.max(0,t-h)]);
        const fit = regress(rows,values);
        if (!fit) return Infinity;
        const [y,v,b,jump] = fit;
        if (save) {
          const incoming = v+2*b*h;
          const e = -(incoming+jump)/incoming;
          const floor = y+h*(v+b*h);
          if (b*h*h<1 || incoming<=0 || floor<y || e<.08 || e>1.06 ||
              incoming*e*Math.min(1-h,incoming*e/(2*b))<Math.max(2,.4*radius)) return Infinity;
          candidate('bounce',xLine,[y,v],2*b,0,floor,Math.min(1,e));
        }
        return objective(rows.map((row,j) => Math.abs(dot(row,fit)-values[j])));
      }
      for (const j of [i-1,i]) {
        const h = minimize(u[j],u[j+1],hinge);
        hinge(h,true);
      }
    }

    candidates.sort((a,b) => a.score-b.score);
    let best = candidates[0];
    // Prefer uniform motion unless curvature materially improves the fit.
    if (best.err>.84*base.err || base.err-best.err<.1) best = base;
    // An upward line that slows can describe either a roll or the ascent of a
    // projectile. Decline to choose when indistinguishable fits predict different ends.
    if (best.kind==='roll' || best.kind==='flight') {
      const other = candidates.find(c => c.kind===(best.kind==='roll' ? 'flight':'roll'));
      const probe = split+.5*duration;
      if (other && other.err-best.err<.1 &&
          distance(best.forecast(probe),other.forecast(probe))>Math.max(1,radius*.5)) return null;
    }
    const {kind,parameters,forecast,ds} = best;
    if (!Number.isFinite(best.score) || best.err>Math.min(rLimit,.085*extent) ||
        ds.some(d => d>Math.max(4,1.7*radius)) ||
        ds.filter(d => d>1.7*rLimit).length>Math.max(1,Math.floor(n*.12))) return null;
    const {vx,vy,gravity,deceleration,floor,y} = parameters;
    const speed = Math.hypot(vx,vy);
    const heldOut = f => rms(test.map(p => distance(p,f(p.t))));
    const error = heldOut(forecast), baseline = heldOut(base.forecast);
    if (![speed,error,baseline].every(Number.isFinite)) return null;
    return {kind,start,split,end,parameters,forecast,radius,speed,angle:Math.atan2(-vy,vx),
      stopTime:deceleration ? start+speed/deceleration : null,
      impactTime:floor===null ? null : start+contact(y,vy,gravity,floor),
      trainCount:n,testCount:test.length,fitError:rms(ds),error,baseline};
  };
})();
