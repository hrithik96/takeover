// Projected center descent. This does not identify free fall, force or rigidity.
(() => {
  'use strict';
  const median=xs=>{
    xs.sort((a,b)=>a-b);
    const i=xs.length>>1;
    return xs.length%2 ? xs[i] : (xs[i-1]+xs[i])/2;
  };
  const rms=(points,f)=>Math.sqrt(points.reduce((s,p)=>{
    const q=f(p.t);
    return s+(p.x-q.x)**2+(p.y-q.y)**2;
  },0)/points.length);

  // Fit a + b*u in normalized time, also used to remove the linear
  // component of u² when estimating acceleration.
  function line(u,z) {
    const n=u.length;
    const t=u.reduce((s,x)=>s+x,0)/n, y=z.reduce((s,x)=>s+x,0)/n;
    let cov=0,variance=0;
    for(let i=0;i<n;i++) {
      cov+=(u[i]-t)*(z[i]-y);
      variance+=(u[i]-t)**2;
    }
    const b=cov/variance;
    return [y-b*t,b];
  }

  // A nearly stationary interval at the bottom can precede a hold or a
  // reversal. Fit a capped quadratic only after observing that interval.
  function bottom(train,test,radius) {
    const n=train.length;
    if (n<5) return null;
    const {t:start,y,x}=train[0],split=train[n-1].t,end=test.at(-1).t;
    const peak=Math.max(...train.map(p=>p.y)),drop=peak-y;
    if (drop<Math.max(15,1.3*radius)) return null;
    const band=Math.max(1.5,Math.min(.16*radius,.065*drop));
    const first=train.findIndex(p=>peak-p.y<=band);
    if (first<2 || first>=n-1) return null;
    let last=first;
    while (last+1<n && peak-train[last+1].y<=band) last++;
    if (last===first || train[first].y-train[first-2].y<.18*drop) return null;
    const rebound=last<n-1;
    if (rebound && peak-train[n-1].y<.35*drop) return null;
    let moves=0;
    const intervals=train.slice(1).map((p,i)=>p.t-train[i].t);
    const step=median(intervals.slice());
    if (intervals.some(dt=>dt<.4*step || dt>2.2*step)) return null;
    let atypical=0;
    for(let i=0;i<n;i++) {
      const p=train[i];
      if (Math.abs(p.x-x)>.2*drop || p.r<.4*radius || p.r>2.8*radius) return null;
      if (p.r<.6*radius || p.r>1.7*radius) atypical++;
      if (i && i<=first) {
        const dy=p.y-train[i-1].y;
        if (dy< -band || dy>.86*drop) return null;
        if (dy>.045*drop) moves++;
      }
    }
    if (moves<2 || atypical>1) return null;
    const floor=median(train.slice(first,last+1).map(p=>p.y));
    const center=median(train.map(p=>p.x));
    const distance=floor-y;
    const hold=rebound ? train[last].t-train[first].t : 0;
    // A launch velocity and a nonnegative acceleration share the measured
    // travel. Find the best training fit over possible contact times.
    let best=null;
    for(let j=0;j<=20;j++) {
      const time=train[first].t-start+(rebound ? 0 : (j-13)*step/14);
      if (time<=train[first-1].t-start) continue;
      const active=train.slice(1,first);
      let numerator=0,denominator=0;
      for(const p of active) {
        const u=(p.t-start)/time;
        numerator+=(u-u*u)*((p.y-y)/distance-u*u);
        denominator+=(u-u*u)**2;
      }
      const fraction=Math.min(1,Math.max(0,numerator/denominator));
      const vy=distance*fraction/time,g=2*distance*(1-fraction)/(time*time);
      let e=0;
      if (rebound) {
        let num=0,den=0;
        for(const p of train.slice(last+1)) {
          const dt=p.t-train[last].t;
          num+=dt*(floor-p.y+.5*g*dt*dt);
          den+=dt*dt;
        }
        e=num/(den*(vy+g*time));
        if (e<.15 || e>1.08 || g*time<.2*vy) return null;
        e=Math.min(1,e);
      }
      function forecast(t,{speed=1,gravityScale=1,restitution=e}={}) {
        if (![t,speed,gravityScale,restitution].every(Number.isFinite) ||
            speed<0 || gravityScale<0 || restitution<0 || restitution>1)
          throw new RangeError('Invalid motion control.');
        const dt=Math.max(0,t-start),v=speed*vy,a=gravityScale*g;
        const free=y+dt*(v+.5*a*dt);
        if (free<floor) return {x:center,y:free};
        if (!rebound) return {x:center,y:floor};
        const incoming=Math.sqrt(v*v+2*a*distance);
        const hit=2*distance/(incoming+v);
        const since=Math.max(0,dt-hit-hold);
        return {x:center,y:Math.min(floor,floor+since*(.5*a*since-restitution*incoming))};
      }
      const fitError=rms(train,forecast);
      if (!best || fitError<best.fitError) best={forecast,fitError,time,vy,g,e};
      if (rebound) break;
    }
    if (!best || !(best.fitError<Math.min(.12*drop,Math.max(2,.42*radius)))) return null;
    const u=train.map(p=>(p.t-start)/(split-start));
    const [x0,dx]=line(u,train.map(p=>p.x)),[y0,dy]=line(u,train.map(p=>p.y));
    const constant=t=>({x:x0+dx*(t-start)/(split-start),y:y0+dy*(t-start)/(split-start)});
    if (best.fitError>.75*rms(train,constant)) return null;
    const {forecast,fitError,time,vy,g,e}=best;
    const error=rms(test,forecast),baseline=rms(test,constant);
    if (![error,baseline].every(Number.isFinite)) return null;
    return {kind:'descent',parameters:{profile:rebound?'reversal':'settled',x:center,y,vx:0,vy,
        gravity:g,deceleration:0,delay:0,floor,hold,restitution:rebound?e:null},
      forecast,confidence:'low',start,split,end,radius,speed:vy,angle:-Math.PI/2,
      stopTime:rebound?null:start+time,impactTime:start+time,trainCount:n,testCount:test.length,
      fitError,error,baseline};
  }

  globalThis.inferDrop=function inferDrop(points) {
    if (!Array.isArray(points)||points.length<5||points.some((p,i)=>
      !p || ![p.x,p.y,p.r,p.t].every(Number.isFinite) || p.r<=0 || (i && p.t<=points[i-1].t))) return null;
    const n=Math.round(points.length*.7);
    const train=points.slice(0,n),test=points.slice(n);
    const start=train[0].t,split=train[n-1].t,end=test.at(-1).t,duration=split-start;
    if (duration<1e-5 || !Number.isFinite(end-start)) return null;
    const radius=median(train.map(p=>p.r));
    if (radius<2) return null;
    const stopped=bottom(train,test,radius);
    if (stopped) return stopped;
    const drop=train[n-1].y-train[0].y;
    if (drop<Math.max(9,.95*radius)) return null;
    const u=train.map(p=>(p.t-start)/duration);
    const step=median(u.slice(1).map((t,i)=>t-u[i]));
    let moves=0;
    for(let i=0;i<n;i++) {
      const p=train[i];
      if (p.r<.55*radius || p.r>1.7*radius || Math.abs(p.x-train[0].x)>.3*drop) return null;
      if (!i) continue;
      const dt=u[i]-u[i-1],dy=p.y-train[i-1].y;
      if (dt<.35*step || dt>2.2*step || dy< -Math.max(.8,.1*radius) || dy>.85*drop) return null;
      if (dy>Math.max(.5,.03*radius)) moves++;
    }
    if (moves<2) return null;
    const xs=train.map(p=>p.x),ys=train.map(p=>p.y);
    const [x,vx]=line(u,xs),[y,vy]=line(u,ys);
    if (vy<=0 || Math.abs(vx)>.25*vy) return null;
    function fit(origin,velocity,bend,delay=0) {
      const candidate=t=>{
        const dt=Math.max(0,(t-start)/duration),active=Math.max(0,dt-delay);
        return {x:x+vx*dt,y:origin+active*(velocity+bend*active)};
      };
      return {origin,velocity,bend,delay,forecast:candidate,error:rms(train,candidate)};
    }
    const baselineFit=fit(y,vy,0);
    let best=baselineFit;
    // Prefer constant speed unless curvature materially improves the fit.
    function consider(model) {
      if (model.velocity<0 || model.bend<.1*drop || model.error>=best.error ||
          model.error>.72*baselineFit.error || baselineFit.error-model.error<.35) return;
      best=model;
    }
    const squares=u.map(t=>t*t),[a,b]=line(u,squares);
    let cross=0,norm=0;
    for(let i=0;i<n;i++) {
      const q=squares[i]-a-b*u[i];
      cross+=q*(ys[i]-y-vy*u[i]);
      norm+=q*q;
    }
    const curve=cross/norm;
    consider(fit(y-a*curve,vy-b*curve,curve));

    // Near rest, constrain the start to nonnegative vertical speed. Use
    // the median acceleration implied by the measured displacements.
    if (ys[1]-ys[0]<Math.max(.5*radius,.2*drop)) {
      const fromRest=median(ys.slice(1).map((z,i)=>(z-ys[0])/squares[i+1]));
      consider(fit(ys[0],0,fromRest));
      // A stationary lead-in can precede the descent. Fit a release time
      // only when at least three subsequent centers support the acceleration.
      if (n>=5 && Math.abs(ys[1]-ys[0])<.12*radius) {
        let delayed=null;
        for(let k=1;k<=24;k++) {
          const delay=u[1]*k/24;
          const q=u.map(t=>Math.max(0,t-delay)**2);
          const [origin,bend]=line(q,ys);
          const candidate=fit(origin,0,bend,delay);
          if (!delayed || candidate.error<delayed.error) delayed=candidate;
        }
        if (delayed.error<.8*best.error) consider(delayed);
      }
    }

    const tolerance=Math.max(1.25,Math.min(.35*radius,.12*drop));
    if (!(best.error<=tolerance) || train.some(p=>{
      const q=best.forecast(p.t);
      return Math.hypot(p.x-q.x,p.y-q.y)>2.2*tolerance;
    })) return null;
    const params={x,y:best.origin,vx:vx/duration,vy:best.velocity/duration,
      gravity:2*best.bend/duration**2,deceleration:0,restitution:null,floor:null,
      delay:best.delay*duration,profile:best.bend ? 'accelerating' : 'uniform'};
    function forecast(t,{speed=1,gravityScale=1}={}) {
      if (![t,speed,gravityScale].every(Number.isFinite) || speed<0 || gravityScale<0)
        throw new RangeError('Expected finite time and nonnegative speed and acceleration multipliers.');
      const dt=Math.max(0,t-start),active=Math.max(0,dt-params.delay);
      return {x:x+speed*params.vx*dt,
        y:params.y+active*(speed*params.vy+.5*params.gravity*gravityScale*active)};
    }
    const error=rms(test,forecast),baseline=rms(test,baselineFit.forecast);
    if (![error,baseline].every(Number.isFinite)) return null;
    return {kind:'descent',parameters:{...params},forecast,confidence:n<6?'low':'limited',
      start,split,end,radius,speed:Math.hypot(params.vx,params.vy),angle:Math.atan2(-params.vy,params.vx),
      stopTime:null,impactTime:null,trainCount:n,testCount:test.length,fitError:best.error,error,baseline};
  };
})();
