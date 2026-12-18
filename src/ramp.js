// A projected incline between optional constant-velocity runs on a level surface.
(() => {
  'use strict';
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const rms = (points,f) => Math.sqrt(points.reduce((s,p) => s+dist(p,f(p.t))**2,0)/points.length);

  // Solve both coordinates against the same basis by modified Gram-Schmidt.
  function solve(rows,points) {
    const cols = rows[0].map((_,j) => rows.map(row => row[j]));
    const r = cols.map(() => Array(cols.length).fill(0));
    const dot = (a,b) => a.reduce((s,x,i) => s+x*b[i],0);
    for (let i=0;i<cols.length;i++) {
      const col=cols[i];
      const norm=r[i][i]=Math.sqrt(dot(col,col));
      if (norm<1e-7) return null;
      for (let k=0;k<col.length;k++) col[k]/=norm;
      for (let j=i+1;j<cols.length;j++) {
        const scale=r[i][j]=dot(col,cols[j]);
        for (let k=0;k<col.length;k++) cols[j][k]-=scale*col[k];
      }
    }
    function coordinate(key) {
      const values=points.map(p => p[key]), a=cols.map(col => dot(col,values));
      for (let i=a.length-1;i>=0;i--) {
        for (let j=i+1;j<a.length;j++) a[i]-=r[i][j]*a[j];
        a[i]/=r[i][i];
      }
      return a;
    }
    return [coordinate('x'),coordinate('y')];
  }

  globalThis.inferRamp = function inferRamp(points) {
    if (!Array.isArray(points)||points.length<14||points.some((p,i) =>
      !p || ![p.x,p.y,p.r,p.t].every(Number.isFinite) || p.r<=0 || (i && p.t<=points[i-1].t))) return null;
    const n=Math.round(.7*points.length), train=points.slice(0,n), test=points.slice(n);
    const start=train[0].t, split=train[n-1].t, end=test.at(-1).t, duration=split-start;
    if (duration<1e-5 || !Number.isFinite(end-start)) return null;
    const u=train.map(p => (p.t-start)/duration);
    const radius=train.map(p => p.r).sort((a,b) => a-b)[Math.floor(n/2)];
    if (train.some((p,i) => p.r<.55*radius || p.r>1.7*radius || (i && u[i]-u[i-1]>.26))) return null;

    // A turn must be visible in the fit window, with appreciable horizontal
    // movement in opposite directions. Vertical arcs belong to the flight model.
    let peak=-1, excursion=0;
    for (let i=4;i<n-4;i++) {
      const dx=train[i].x-train[0].x, back=train[i].x-train[n-1].x;
      if (dx*back<=0) continue;
      const size=Math.min(Math.abs(dx),Math.abs(back));
      if (size>excursion) { peak=i; excursion=size; }
    }
    if (excursion<Math.max(5,1.25*radius)) return null;
    let best=null;
    function attempt(i,j) {
      const entry=u[i], exit=u[j], length=exit-entry;
      // Truncated time gives a continuous join. The velocity can change as
      // the rolling object crosses the boundary between surfaces.
      const rows=u.map(t => {
        const a=Math.max(0,Math.min(length,t-entry));
        const row=[1,a,.5*a*a];
        if (i) row.push(Math.min(0,t-entry));
        if (j<n-1) row.push(Math.max(0,t-exit));
        return row;
      });
      const fit=solve(rows,train);
      if (!fit) return;
      const [[x,vx,ax],[y,vy,ay]]=fit;
      const accel=Math.hypot(ax,ay), approach=Math.hypot(vx,vy);
      if (!(accel>0 && ay>.035*accel && Math.abs(ax)>.22*accel && approach>0)) return;
      const turn=-(vx*ax+vy*ay)/accel**2;
      if (turn<=0 || turn>=length || Math.abs(vx*ay-vy*ax)>.26*accel*approach) return;
      const rise=.5*accel*turn**2, descent=.5*accel*(length-turn)**2;
      if (Math.min(rise,descent)<Math.max(3,.6*radius)) return;
      if (j<n-1 && Math.abs(length-2*turn)>.16*length) return;
      const preX=i ? fit[0][3] : vx, preY=i ? fit[1][3] : vy;
      const postX=j<n-1 ? fit[0].at(-1) : 0, postY=j<n-1 ? fit[1].at(-1) : 0;
      const approachFlat=Math.hypot(preX,preY);
      if (i && (preX*vx<=0 || approachFlat>2*approach || approach>1.25*approachFlat)) return;
      if (j<n-1 && (postX*ax<=0 || Math.hypot(postX,postY)>2*approach)) return;

      function forecast(t,{speed=1}={}) {
        if (!Number.isFinite(t)||!Number.isFinite(speed)||speed<0) throw new RangeError('Invalid time or speed.');
        const dt=Math.max(0,(t-start)/duration);
        if (i && speed*dt<=entry) return {x:x+preX*(speed*dt-entry),y:y+preY*(speed*dt-entry)};
        const onRamp=dt-(i ? entry/speed : 0);
        // At fixed acceleration the return time scales with launch speed.
        const a=j<n-1 ? Math.min(onRamp,speed*length) : onRamp;
        const flat=speed*(onRamp-a);
        return {x:x+a*(speed*vx+.5*ax*a)+postX*flat,y:y+a*(speed*vy+.5*ay*a)+postY*flat};
      }
      const fitError=rms(train,forecast);
      const extra=(i?3:0)+(j<n-1?3:0);
      const score=(fitError**2+.09)*Math.exp(extra*Math.log(n)/n);
      if (!Number.isFinite(score) || (best && best.score<=score)) return;
      const origin=forecast(start);
      best={score,forecast,fitError,turnTime:start+duration*(entry+turn),
        entryTime:start+duration*entry,exitTime:j<n-1?start+duration*exit:null,
        speed:Math.hypot(preX,preY)/duration,angle:Math.atan2(-preY,preX),
        parameters:{...origin,vx:preX/duration,vy:preY/duration,ax:ax/duration**2,ay:ay/duration**2,
          acceleration:accel/duration**2,rampVx:vx/duration,rampVy:vy/duration}};
    }
    // Bound the changepoint search on long tracks, then refine around the best pair.
    const stride=Math.ceil(n/64);
    for (let i=0;i<=peak-4;i+=stride) {
      if (i>0 && i<4) continue;
      attempt(i,n-1);
      for (let j=peak+4;j<=n-5;j+=stride) attempt(i,j);
    }
    if (best && stride>1) {
      const i=u.findIndex(t => Math.abs(start+duration*t-best.entryTime)<1e-7);
      const j=best.exitTime===null ? n-1 : u.findIndex(t => Math.abs(start+duration*t-best.exitTime)<1e-7);
      for (let a=Math.max(0,i-stride);a<=Math.min(peak-4,i+stride);a++) {
        if (a>0 && a<4) continue;
        for (let b=Math.max(peak+4,j-stride);b<=Math.min(n-1,j+stride);b++) {
          if (b===n-1 || b<=n-5) attempt(a,b);
        }
      }
    }
    if (!best || best.fitError>Math.min(Math.max(1,.3*radius),.085*excursion) ||
        train.some(p => dist(p,best.forecast(p.t))>Math.max(3,1.1*radius))) return null;
    // A sharp reflection can masquerade as a very short incline. Compare
    // against two straight segments joined at the observed extremum.
    const hinge=solve(u.map(t => [1,t,Math.max(0,t-u[peak])]),train);
    if (hinge) {
      const [[x,vx,jx],[y,vy,jy]]=hinge;
      const sharp=t => {
        const dt=(t-start)/duration, h=Math.max(0,dt-u[peak]);
        return {x:x+vx*dt+jx*h,y:y+vy*dt+jy*h};
      };
      if (rms(train,sharp)<1.25*best.fitError) return null;
    }
    const line=solve(u.map(t => [1,t]),train);
    if (!line) return null;
    const [[x,vx],[y,vy]]=line;
    const constant=t => ({x:x+vx*(t-start)/duration,y:y+vy*(t-start)/duration});
    if (best.fitError>.45*rms(train,constant)) return null;
    const error=rms(test,best.forecast), baseline=rms(test,constant);
    if (![error,baseline].every(Number.isFinite)) return null;
    delete best.score;
    return {...best,kind:'ramp',start,split,end,radius,trainCount:n,testCount:test.length,
      stopTime:null,impactTime:null,error,baseline};
  };
})();
