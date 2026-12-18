/* Carom shot study. SI units, stationary cloth, uniform solid spheres.
   In-plane impulses, no jump, cushion-nose elevation or masse.
   The material coefficients are estimates, not a fit to a filmed table. */
(() => {
  'use strict';
  const R = 0.03075, D = 2 * R, X = 1.42 - R, Y = 0.71 - R;
  const STEP = 1 / 360, EPS = 1e-9;
  const slide = 0.20 * 9.81, roll = 0.016 * 9.81;
  const eBall = 0.955, eRail = 0.83;
  const length = Math.hypot(.31, .95);
  const setup = [
    [-.125, -.089],
    [.024 + D * .31 / length, .028 + D * .95 / length],
    [.024 + .1925 * .95 / length, .028 - .1925 * .31 / length]
  ];
  const angle = 38 * Math.PI / 180, power = 1.42;

  // Rotate about a world-space axis. Quaternion order is x,y,z,w.
  function rotate(b, x, y, z, dt) {
    const s = Math.sqrt(x*x + y*y + z*z);
    if (s < 1e-12) return;
    const theta = s*dt*.5, st = Math.sin(theta)/s;
    const a = x*st, d = y*st, c = z*st, w = Math.cos(theta);
    const q = b.q, p = q[0], r = q[1], l = q[2], h = q[3];
    q[0] = w*p + a*h + d*l - c*r;
    q[1] = w*r - a*l + d*h + c*p;
    q[2] = w*l + a*r - d*p + c*h;
    q[3] = w*h - a*p - d*r - c*l;
  }

  // u is the velocity of the bottom contact point. With I=2mR²/5,
  // sliding friction changes u at 7/2 times the change of linear speed.
  function cloth(b,dt) {
    const ux = b.vx - b.wy*R, uy = b.vy + b.wx*R;
    const u = Math.sqrt(ux*ux + uy*uy);
    if (u > 1e-10) {
      const t = Math.min(dt, u / (3.5*slide));
      const jx = -ux * (slide*t/u), jy = -uy * (slide*t/u);
      b.vx += jx; b.vy += jy;
      b.wx += (2.5/R)*jy; b.wy -= (2.5/R)*jx;
      dt -= t;
    }
    if (dt > 0) {
      const v = Math.sqrt(b.vx*b.vx + b.vy*b.vy);
      const f = v > dt*roll ? 1 - dt*roll/v : 0;
      b.vx *= f; b.vy *= f;
      b.wx = -b.vy / R; b.wy = b.vx / R;
    }
  }

  function drift(b,t) {
    b.x += b.vx*t; b.y += b.vy*t;
    const spin = Math.sign(b.wz)*Math.max(0,Math.abs(b.wz) - 7*t);
    rotate(b,b.wx,b.wy,.5*(b.wz+spin),t);
    b.wz = spin;
  }
  function clampJ(requested,limit) {
    return Math.max(-limit,Math.min(limit,requested));
  }

  // Within each midpoint drift, find the earliest time of impact exactly.
  // Repeat for the remainder of the step, including corner contacts.
  function transport(balls,time,events,save,railFriction) {
    let elapsed = 0;
    for (let iter = 0; iter < 16 && elapsed < STEP; ++iter) {
      let dt = STEP - elapsed, ai = -1, bi = -1, nx = 0, ny = 0;
      for (let i = 0; i < 3; ++i) {
        const a = balls[i];
        if (Math.abs(a.vx) > EPS) {
          const s = Math.sign(a.vx), t = (s*X-a.x)/a.vx;
          if (t <= dt && t >= -EPS) {
            ai = i; bi = -1; nx = -s; ny = 0; dt = Math.max(0,t);
          }
        }
        if (Math.abs(a.vy) > EPS) {
          const s = Math.sign(a.vy), t = (s*Y-a.y)/a.vy;
          if (t <= dt && t >= -EPS) {
            ai = i; bi = -1; nx = 0; ny = -s; dt = Math.max(0,t);
          }
        }
        for (let j = i+1; j < 3; ++j) {
          const b = balls[j];
          const rx = b.x-a.x, ry = b.y-a.y, vx = b.vx-a.vx, vy = b.vy-a.vy;
          const k = vx*rx + vy*ry;
          if (k >= -1e-12) continue;
          const c = rx*rx + ry*ry - D*D;
          if (c > -2*k*dt + EPS) continue;
          const g = k*k - (vx*vx+vy*vy)*c;
          if (g <= 1e-22) continue;
          const t = Math.max(0,c/(-k + Math.sqrt(g)));
          if (t > dt) continue;
          ai = i; bi = j; dt = t;
          nx = (rx+vx*t)/D; ny = (ry+vy*t)/D;
        }
      }
      for (const body of balls) drift(body,dt);
      elapsed += dt;
      if (ai < 0) return;
      const a = balls[ai], tx = -ny, ty = nx;
      let speed;
      if (bi >= 0) {
        const b = balls[bi];
        const dx = b.vx-a.vx, dy = b.vy-a.vy;
        speed = -(dx*nx + dy*ny);
        const j = .5*(1+eBall)*speed;
        const vSlip = dx*tx + dy*ty - R*(a.wz+b.wz);
        const jt = clampJ(-vSlip/7,.035*j);
        const ix = nx*j + tx*jt, iy = ny*j + ty*jt;
        a.vx -= ix; a.vy -= iy;
        b.vx += ix; b.vy += iy;
        a.wz -= 2.5*jt/R; b.wz -= 2.5*jt/R;
      } else {
        speed = -(a.vx*nx + a.vy*ny);
        const j = (1+eRail)*speed;
        // At contact the surface speed along the cushion is v·t − Rωz.
        // Oppose slip up to the Coulomb limit, exchanging side spin and speed.
        const jt = clampJ(-(tx*a.vx + ty*a.vy - R*a.wz)/3.5,railFriction*j);
        a.vx += nx*j + tx*jt; a.vy += ny*j + ty*jt;
        a.wz -= 2.5*jt/R;
      }
      const t = time + elapsed;
      events.push({t,kind:bi < 0 ? 'rail' : 'ball',a:ai,b:bi,speed});
      save(t);
    }
    if (elapsed < STEP - EPS) throw Error('Ambiguous contact sequence');
  }

  function guide(options={}) {
    const a=options.angle ?? angle;
    if (!Number.isFinite(a)) throw RangeError('Expected a finite angle');
    return {x:Math.cos(a),y:Math.sin(a)};
  }

  function simulate(options={}) {
    const a = options.angle ?? angle, v = options.power ?? power;
    const side = options.side ?? 0, railFriction = options.railFriction ?? .13;
    if (!Number.isFinite(side) || Math.abs(side)>1)
      throw RangeError('Expected a side offset between -1 and +1');
    if (!Number.isFinite(railFriction) || railFriction<0 || railFriction>.4)
      throw RangeError('Expected a rail friction coefficient between 0 and 0.4');
    if (!Number.isFinite(a)||!Number.isFinite(v)||v<.3||v>4.8)
      throw RangeError('Expected a finite angle and speed between 0.3 and 4.8 m/s');
    const layout = options.layout === undefined ? setup : options.layout;
    if (!Array.isArray(layout) || layout.length!==3) throw RangeError('Expected three ball centers');
    for (let i=0;i<3;i++) {
      const p=layout[i];
      if (!Array.isArray(p)||p.length!==2||!Number.isFinite(p[0])||!Number.isFinite(p[1])||
          Math.abs(p[0])>X||Math.abs(p[1])>Y) throw RangeError('Invalid ball position');
      for (let j=0;j<i;j++) {
        if (Math.hypot(p[0]-layout[j][0],p[1]-layout[j][1]) < D-1e-12)
          throw RangeError('Overlapping ball positions');
      }
    }
    // A horizontal cue impulse mv at offset 0.4 R × side gives ωz=v×side/R
    // because I=2mR²/5. Positive is a right tip strike viewed along the cue,
    // giving counterclockwise rotation seen from above. Aim is post-squirt.
    const balls = layout.map(([x,y],i)=>({x,y,vx:i?0:v*Math.cos(a),vy:i?0:v*Math.sin(a),
      wx:0,wy:0,wz:i?0:v*side/R,q:[0,0,0,1]}));
    const events = [], frames = [];
    function save(t) {
      const f=[t];
      for (const b of balls) f.push(b.x,b.y,b.q[0],b.q[1],b.q[2],b.q[3]);
      if (frames.length && frames[frames.length-1][0] >= t - 1e-12) frames.pop();
      frames.push(f);
    }
    save(0);
    let duration = 0;
    for (let k=0;k<20/STEP;k++) {
      for (const b of balls) cloth(b,STEP*.5);
      transport(balls,k*STEP,events,save,railFriction);
      let stopped=true;
      for (const b of balls) {
        cloth(b,STEP*.5);
        if (b.vx!==0 || b.vy!==0 || b.wz!==0) stopped=false;
      }
      duration = (k+1)*STEP;
      if (stopped || k%3===2) save(duration);
      if (stopped) break;
    }
    function sample(t) {
      if (!Number.isFinite(t)) throw RangeError('Expected a finite time');
      t=Math.min(duration,Math.max(0,t));
      let lo=0,hi=frames.length-1;
      while (lo+1<hi) {
        const mid=(lo+hi)>>1;
        if (frames[mid][0] > t) hi=mid; else lo=mid;
      }
      const left=frames[lo],right=frames[hi],f=(t-left[0])/(right[0]-left[0]);
      const mix=i=>left[i]*(1-f)+right[i]*f;
      return [1,7,13].map(i=>{
        const q=[mix(i+2),mix(i+3),mix(i+4),mix(i+5)];
        const norm=Math.hypot(...q);
        return {x:mix(i),y:mix(i+1),q:q.map(n=>n/norm)};
      });
    }
    const hits=[...new Set(events.filter(e=>e.kind==='ball' && e.a===0).map(e=>e.b))];
    return {duration,events,sample,hits};
  }
  globalThis.Carom = Object.freeze({angle,power,simulate,guide});
})();
