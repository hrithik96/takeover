// Low-evidence fallback for sparse observations and a single planar reflection.
(() => {
  'use strict';
  const dist=(a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const rms=(ps,f) => Math.sqrt(ps.reduce((s,p) => s+dist(p,f(p.t))**2,0)/ps.length);
  const median=a => a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
  const dot=(a,b) => a.reduce((s,x,i) => s+x*b[i],0);
  const average=a => a.reduce((s,x) => s+x,0)/a.length;

  // Regress on time and optionally its square. Subtract the linear projection
  // from the quadratic basis to measure curvature independently of drift.
  function regression(t,z,curve=false) {
    const center=average(t), u=t.map(x => x-center), denom=dot(u,u);
    let b=dot(u,z)/denom, a=average(z)-b*center, c=0;
    if (curve) {
      const sq=t.map(x => x*x), slope=dot(u,sq)/denom, intercept=average(sq)-slope*center;
      const q=sq.map((x,i) => x-intercept-slope*t[i]);
      c=dot(q,z)/dot(q,q);
      a-=intercept*c;
      b-=slope*c;
    }
    return [a,b,c];
  }

  function line(ps,start) {
    const time=ps.map(p => p.t-start);
    const [x,vx]=regression(time,ps.map(p => p.x));
    const [y,vy]=regression(time,ps.map(p => p.y));
    return {x,y,vx,vy};
  }

  // Infer the surface normal from the velocity change. The two fitted lines
  // should meet at the same time, near the observed change of direction.
  function reflection(train,start,radius) {
    const n=train.length;
    if (n<7) return null;
    // Skip the quadratic split search for ordinary monotone tracks.
    if (train.every(p => p.x>=Math.min(train[0].x,train[n-1].x)-radius &&
        p.x<=Math.max(train[0].x,train[n-1].x)+radius)) return null;
    let best=null, score=Infinity;
    const penalty=Math.exp(Math.log(2*n)/(4*n));
    // One exposure can straddle an impact. Permit its exclusion from the
    // velocity estimate, while still scoring that observation with all others.
    for (let i=3;i<=n-3;i++) for (const omit of [-1,0,1]) {
      const left=i+Math.min(0,omit), right=i+Math.max(0,omit);
      if (left<3 || n-right<3) continue;
      const a=line(train.slice(0,left),start), b=line(train.slice(right),start);
      const speed=Math.hypot(a.vx,a.vy), after=Math.hypot(b.vx,b.vy);
      if (!(speed>0 && after>0) || after<.17*speed || after>1.03*speed || a.vx*b.vx+a.vy*b.vy>-.3*speed*after) continue;
      const change=Math.hypot(a.vx-b.vx,a.vy-b.vy);
      const nx=(a.vx-b.vx)/change, ny=(a.vy-b.vy)/change;
      const vn=a.vx*nx+a.vy*ny, restitution=change/vn-1;
      const time=((b.x-a.x)*nx+(b.y-a.y)*ny)/change;
      if (!Number.isFinite(time+restitution) || Math.abs(nx)<.45 || restitution<.12 || restitution>1.03 ||
          time<train[i-1].t-start || time>train[i].t-start ||
          Math.min(time*speed,(train[n-1].t-start-time)*after)<Math.max(6,1.6*radius)) continue;
      const mismatch=Math.abs((b.x-a.x)*ny-(b.y-a.y)*nx);
      if (mismatch>Math.max(2,radius)) continue;
      // Share residual tangential mismatch between approach and departure.
      const x=.5*(a.x+b.x+(b.vx-a.vx)*time);
      const y=.5*(a.y+b.y+(b.vy-a.vy)*time);
      const p={...a,x,y,nx,ny,restitution:Math.min(1,restitution),offset:time*vn};
      const forecast=simulate(p,start);
      const error=rms(train,forecast);
      if (error<score) {
        score=error;
        best={kind:'reflection',p,forecast,error,impactTime:start+time};
      }

      // A long outgoing run can resolve braking. Project it onto the
      // departure direction and estimate the tangent velocity at impact.
      // Skip the first return exposure, which may include the approach.
      if (n-right<8 || omit!==1) continue;
      const outgoing=train.slice(right), dx=b.vx/after, dy=b.vy/after;
      const t=outgoing.map(q=>q.t-start-time);
      const [pos,v,curve]=regression(t,outgoing.map(q=>dx*q.x+dy*q.y),true);
      const decel=-2*curve;
      if (decel*t.at(-1)<.08*v || decel*t.at(-1)>.45*v || !(v>0 && v<speed)) continue;
      const delta=pos-dx*b.x-dy*b.y-after*time;
      const ux=a.vx-dx*v, uy=a.vy-dy*v, len=Math.hypot(ux,uy);
      const normal=(ux*a.vx+uy*a.vy)/len;
      const e=len/normal-1;
      if (!(e>0 && e<=1)) continue;
      const rx=b.x-a.x+(b.vx-a.vx)*time+dx*delta;
      const ry=b.y-a.y+(b.vy-a.vy)*time+dy*delta;
      const correction=(rx*ux+ry*uy)/(len*len), hit=time+correction;
      if (hit<train[i-1].t-start || hit>train[i].t-start) continue;
      const braking={...a,x:a.x+.5*(rx-ux*correction),y:a.y+.5*(ry-uy*correction),
        nx:ux/len,ny:uy/len,restitution:e,offset:hit*normal,returnDeceleration:decel};
      const slowed=simulate(braking,start);
      const loss=rms(train,slowed);
      if (loss*penalty<score) {
        score=loss*penalty;
        best={kind:'reflection',p:braking,forecast:slowed,error:loss,impactTime:start+hit};
      }
    }
    return best;
  }

  function simulate(p,start) {
    return (t,{speed=1,angle=0,restitution=p.restitution,gravityScale=1}={}) => {
      if (![t,speed,angle,gravityScale].every(Number.isFinite) || speed<0 || gravityScale<0 ||
          (p.offset!==undefined && (!Number.isFinite(restitution)||restitution<0||restitution>1))) {
        throw new RangeError('Invalid time, velocity, gravity multiplier or restitution.');
      }
      const dt=p.period ? p.period*Math.max(0,1+Math.floor((t-p.next)/p.period)) : Math.max(0,t-start);
      const s=speed*Math.sin(angle), c=speed*Math.cos(angle);
      const vx=c*p.vx+s*p.vy, vy=c*p.vy-s*p.vx;
      let scale=dt;
      if (p.deceleration) {
        const v=Math.hypot(vx,vy);
        const travel=Math.min(dt,v/p.deceleration);
        scale=v ? travel*(1-.5*p.deceleration*travel/v) : 0;
      }
      let x=p.x+vx*scale, y=p.y+vy*scale+.5*(p.gravity||0)*gravityScale*dt*dt;
      if (p.offset!==undefined) {
        const penetration=Math.max(0,(vx*p.nx+vy*p.ny)*dt-p.offset);
        x-=p.nx*(1+restitution)*penetration;
        y-=p.ny*(1+restitution)*penetration;
        if (penetration>0 && p.returnDeceleration) {
          const vn=vx*p.nx+vy*p.ny, elapsed=penetration/vn;
          const ux=vx-p.nx*(1+restitution)*vn, uy=vy-p.ny*(1+restitution)*vn;
          const v=Math.hypot(ux,uy);
          const tau=Math.min(elapsed,v/p.returnDeceleration);
          const lost=elapsed-(v ? tau*(1-.5*p.returnDeceleration*tau/v) : 0);
          x-=ux*lost;
          y-=uy*lost;
        }
      }
      return {x,y};
    };
  }

  // Material sampled above its native frame rate can repeat the same
  // center for many frames. Estimate cadence only from complete training runs.
  function repeatedFrames(train) {
    if (train.length<18) return null;
    const runs=[];
    for (const p of train) {
      if (!runs.length || dist(runs.at(-1)[0],p)>.55) runs.push([p]);
      else runs.at(-1).push(p);
    }
    const inner=runs.slice(1,-1);
    if (inner.length<6) return null;
    const size=median(inner.map(r=>r.length));
    if (size<3 || inner.some(r => Math.abs(r.length-size)>size*.45)) return null;
    const first=train[0].t;
    const starts=runs.slice(1).map(r=>r[0].t);
    const [intercept,period]=regression(starts.map((_,i)=>i),starts);
    const next=intercept-.5*(train[1].t-first);
    if (!(period>0 && next>first && next<=first+period)) return null;
    const samples=runs.map((r,i) => ({x:average(r.map(p=>p.x)),y:average(r.map(p=>p.y)),
      t:first+i*period}));
    return {samples,next,period};
  }

  globalThis.inferBrief=function inferBrief(points) {
    if (!Array.isArray(points) || points.length<4 || points.some((p,i) =>
      !p || ![p.t,p.x,p.y,p.r].every(Number.isFinite) || p.r<=0 || (i && p.t<=points[i-1].t))) return null;
    const n=Math.round(.7*points.length),train=points.slice(0,n),test=points.slice(n);
    const start=train[0].t, split=train[n-1].t, end=test.at(-1).t, duration=split-start;
    if (duration<1e-5 || !Number.isFinite(end-start)) return null;
    const radius=median(train.map(p => p.r));
    let shortest=Infinity,longest=0,span=0;
    for (let i=1;i<n;i++) {
      const dt=train[i].t-train[i-1].t;
      shortest=Math.min(shortest,dt);
      longest=Math.max(longest,dt);
      span=Math.max(span,dist(train[i],train[0]));
    }
    if (longest>2.5*shortest || radius<1.5) return null;
    if (span<Math.max(8,1.65*radius)) return null;

    const base=line(train,start);
    const make=(kind,p) => {
      const forecast=simulate(p,start);
      return {kind,p,forecast,error:rms(train,forecast)};
    };
    const glide=make('glide',base);
    const repeated=repeatedFrames(train);
    let best=repeated ? null : reflection(train,start,radius);
    if (!best || best.error>.3*glide.error) {
      if (train.some(p => p.r<.62*radius || p.r>1.55*radius)) return null;
      best=glide;
      const samples=repeated?.samples || train;
      const t=samples.map(p => (p.t-start)/duration);
      const [y,v,b]=regression(t,samples.map(p => p.y),true);
      const vertical=Math.abs(base.vx*duration)<.25*span;
      // With three samples the vertical parabola interpolates exactly. Only
      // consider an accelerating, nearly vertical descent in this case.
      if (b>Math.max(1.5,.08*span) && (n>3 || (vertical && v>=0 && b<.9*span))) {
        const origin=repeated ? {...line(samples,start),period:repeated.period,next:repeated.next} : base;
        const flight=make('flight',{...origin,y,vy:v/duration,gravity:2*b/duration**2});
        if (flight.error<.65*glide.error && glide.error-flight.error>.35) best=flight;
      }
      // A short near-static release can otherwise fit a large spurious
      // initial upward velocity. Estimate acceleration from the median of
      // displacements per squared elapsed second, anchored at release.
      if (vertical && n>=4 && n<=6 && v<0 && dist(train[0],train[1])<.5*radius &&
          train.every((p,i)=>!i || p.y>train[i-1].y)) {
        const g=median(train.slice(1).map(p => 2*(p.y-train[0].y)/(p.t-start)**2));
        const release=make('flight',{...base,y:train[0].y,vy:0,gravity:g,release:true});
        if (release.error<.9*glide.error) best=release;
      }
      if (n>=4 && !vertical && !repeated) {
        const speed=Math.hypot(base.vx,base.vy),dx=base.vx/speed,dy=base.vy/speed;
        const [origin,velocity,bend]=regression(t,train.map(p => dx*p.x+dy*p.y),true);
        if (velocity>0 && bend<-.08*velocity && velocity+2*bend>0) {
          const correction=origin-dx*base.x-dy*base.y;
          const roll=make('roll',{x:base.x+dx*correction,y:base.y+dy*correction,
            vx:dx*velocity/duration,vy:dy*velocity/duration,deceleration:-2*bend/duration**2});
          if (roll.error<.65*glide.error && glide.error-roll.error>.35 && roll.error<best.error) best=roll;
        }
      }
    }
    const reflected=best.kind==='reflection';
    const limit=reflected ? Math.max(1.5,.8*radius) :
      best.p.release ? .6*radius : Math.max(.8,(n<5 ? .19 : .33)*radius);
    const check=repeated?.samples || train;
    const residual=rms(check,best.forecast);
    if (!Number.isFinite(best.error) || residual>Math.min(limit,(best.p.release ? .15 : .08)*span) ||
        check.some(p => dist(p,best.forecast(p.t))>(reflected?3:2.4)*limit) ||
        (reflected && train.some(p => p.r<.5*radius || p.r>1.8*radius))) return null;
    const {kind,p,forecast}=best;
    const speed=Math.hypot(p.vx,p.vy);
    const error=rms(test,forecast),baseline=rms(test,glide.forecast);
    if (![error,baseline,speed].every(Number.isFinite)) return null;
    return {kind,brief:true,confidence:n<6?'low':'limited',start,split,end,radius,
      parameters:{gravity:0,deceleration:0,restitution:null,floor:null,...p},
      speed,angle:Math.atan2(-p.vy,p.vx),stopTime:p.deceleration?start+speed/p.deceleration:null,
      impactTime:best.impactTime??null,forecast,trainCount:n,testCount:test.length,
      fitError:best.error,effectiveCount:check.length,error,baseline};
  };
})();
