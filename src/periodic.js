// Periodic motion in a fixed image plane. No frame-rate or scene constants.
(() => {
  'use strict';
  const tau = 2 * Math.PI;
  const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
  const dist = (a, b) => Math.hypot(a.x-b.x, a.y-b.y);
  const rms = (points, predict) => Math.sqrt(points.reduce((s,p) =>
    s + dist(p, predict(p.t)) ** 2, 0) / points.length);

  // Profile out the linear coefficients of c + a*cos(wt) + b*sin(wt).
  // Fit the two image coordinates jointly at the actual capture times.
  function harmonic(points, start, span, cycles) {
    const w = tau * cycles / span, n = points.length;
    let c=0,s=0,cc=0,cs=0,ss=0,x=0,y=0,xc=0,xs=0,yc=0,ys=0;
    for (const p of points) {
      const a = w*(p.t-start), u = Math.cos(a), v = Math.sin(a);
      c+=u; s+=v; cc+=u*u; cs+=u*v; ss+=v*v;
      x+=p.x; y+=p.y; xc+=p.x*u; xs+=p.x*v; yc+=p.y*u; ys+=p.y*v;
    }
    cc-=c*c/n; cs-=c*s/n; ss-=s*s/n;
    const det = cc*ss-cs*cs;
    function fit(z,zc,zs) {
      zc-=z*c/n; zs-=z*s/n;
      const a=(zc*ss-zs*cs)/det, b=(zs*cc-zc*cs)/det;
      return [(z-a*c-b*s)/n,a,b];
    }
    const [cx,ax,bx]=fit(x,xc,xs), [cy,ay,by]=fit(y,yc,ys);
    const xx=ax*ax+bx*bx, yy=ay*ay+by*by, xy=ax*ay+bx*by;
    const major=Math.sqrt((xx+yy+Math.hypot(xx-yy,2*xy))/2);
    const minor=Math.abs(ax*by-ay*bx)/major;
    function forecast(t,{speed=1,angle=0,length=1}={}) {
      const a=w*(t-start)*speed+angle, u=length*Math.cos(a), v=length*Math.sin(a);
      return {x:cx+ax*u+bx*v,y:cy+ay*u+by*v};
    }
    return {cycles,major,minor,forecast,loss:rms(points,forecast),
      tilt:.5*Math.atan2(2*xy,xx-yy),ax,bx,ay,by};
  }

  function frequency(points,start,span) {
    const fit = cycles => harmonic(points,start,span,cycles);
    let best=fit(.375);
    for (let k=4;k<=points.length;k++) {
      const model=fit(k/8);
      if (model.loss<best.loss) best=model;
    }
    let lo=Math.max(.3,best.cycles-.125), hi=best.cycles+.125;
    for (let i=0;i<24;i++) {
      const a=fit((2*lo+hi)/3), b=fit((lo+2*hi)/3);
      if (a.loss<b.loss) hi=b.cycles;
      else lo=a.cycles;
    }
    return fit((lo+hi)/2);
  }

  // A swing may change pivot at the lowest point. Each side shares the
  // same drop and bottom speed. K(k) gives its finite-amplitude timing.
  function quarter(radius,drop) {
    let a=1,b=Math.sqrt(1-drop/(2*radius));
    for(let i=0;i<4;i++) [a,b]=[(a+b)/2,Math.sqrt(a*b)];
    return Math.sqrt(radius)/a;
  }

  function pendulum(params,start,span) {
    const [cx,cy,right,left,h,phase,cycles,drag,roll]=params;
    const c=Math.cos(roll),s=Math.sin(roll);
    const qr=quarter(right,h), ql=quarter(left,h);
    const baseFraction=qr/(qr+ql);
    function forecast(t,{speed=1,angle=0,length=1}={}) {
      if (length===0) return {x:cx+s*Math.max(left,right),y:cy-c*Math.max(left,right)};
      const elapsed=(t-start)*speed/(span*Math.sqrt(length));
      const amplitude=clamp(Math.acos(1-h/right)+angle,0,Math.PI*.65);
      const drop=Math.min(right*(1-Math.cos(amplitude)),1.6*left);
      let rate=1, fraction=baseFraction;
      if(angle!==0) {
        const a=quarter(right,drop), b=quarter(left,drop);
        fraction=a/(a+b);
        rate=(qr+ql)/(a+b);
      }
      // Fold full cycles into the half-cycle from right peak to left peak.
      const z=phase+cycles*elapsed*rate;
      const u=2*Math.abs(z-Math.round(z));
      const positive=u<fraction, r=positive?right:left;
      const a=Math.min(1.6,drop*Math.exp(-drag*elapsed)/r);
      const peak=Math.acos(1-a);
      const theta=Math.PI*.5*(positive?u/fraction:1+(u-fraction)/(1-fraction));
      const v=Math.cos(theta);
      // Leading correction to the sinusoidal angle of a plane pendulum.
      const phi=peak*v*(1+peak*peak*(1-v*v)/48);
      // Keep the upper support fixed and scale the peg offset with the string.
      const x=length*r*Math.sin(phi);
      const y=length*r*(Math.cos(phi)-1)+(length-1)*Math.max(left,right);
      return {x:cx+c*x-s*y,y:cy+s*x+c*y};
    }
    return forecast;
  }

  function solve(matrix) {
    const n=matrix.length;
    for(let i=0;i<n;i++) {
      let pivot=i;
      for(let j=i+1;j<n;j++) if(Math.abs(matrix[j][i])>Math.abs(matrix[pivot][i])) pivot=j;
      [matrix[i],matrix[pivot]]=[matrix[pivot],matrix[i]];
      const a=matrix[i][i];
      for(let j=i;j<=n;j++) matrix[i][j]/=a;
      for(let k=0;k<n;k++) if(k!==i) {
        const b=matrix[k][i];
        for(let j=i;j<=n;j++) matrix[k][j]-=matrix[i][j]*b;
      }
    }
    return matrix.map(row=>row[n]);
  }

  // Damped Gauss-Newton steps on pixel residuals. Reject geometries where
  // curvature or a turnaround is too small to identify a pendulum.
  function swing(points,start,span,m) {
    const c=Math.cos(m.tilt), s=Math.sin(m.tilt);
    const phase=Math.atan2(-m.bx*c-m.by*s,m.ax*c+m.ay*s)/tau;
    const x=points.map(p=>p.x*c+p.y*s), y=points.map(p=>p.y*c-p.x*s);
    const low=Math.max(...y), high=Math.min(...y), drop=low-high;
    const half=(Math.max(...x)-Math.min(...x))/2;
    if (!(drop>Math.max(2,.065*half)&&drop<1.25*half)) return null;
    const mid=(Math.max(...x)+Math.min(...x))/2, radius=(half**2+drop**2)/(2*drop);
    let v=[mid*c-low*s,mid*s+low*c,radius,radius,drop,phase,m.cycles,0,m.tilt];
    const predict=a=>pendulum(a,start,span);
    let loss=rms(points,predict(v)), damping=.01;
    const steps=[half,half,radius,radius,drop,1,1,1,1].map(a=>a*1e-5);
    for(let iter=0;iter<30;iter++) {
      const f=predict(v), n=v.length;
      const df=steps.map((h,i)=>predict(v.map((a,j)=>i===j?a+h:a)));
      const matrix=v.map(()=>Array(n+1).fill(0));
      for(const p of points) {
        const q=f(p.t);
        const d=df.map((g,i)=>{
          const r=g(p.t);
          return [(r.x-q.x)/steps[i],(r.y-q.y)/steps[i]];
        });
        d.push([p.x-q.x,p.y-q.y]);
        for(let i=0;i<n;i++) for(let j=i;j<=n;j++)
          matrix[i][j]+=d[i][0]*d[j][0]+d[i][1]*d[j][1];
      }
      for(let i=0;i<n;i++) {
        matrix[i][i]=matrix[i][i]*(1+damping)+1e-10;
        for(let j=0;j<i;j++) matrix[i][j]=matrix[j][i];
      }
      const delta=solve(matrix), w=v.map((a,i)=>a+delta[i]);
      w[7]=clamp(w[7],0,1.5);
      const small=Math.min(w[2],w[3]), big=Math.max(w[2],w[3]);
      const ok=small>.28*half&&big<20*half&&big<6*small&&w[4]>.05*half&&
        w[4]<1.45*small&&Math.abs(w[8])<1.25&&Math.abs(w[6]-m.cycles)<.2;
      const next=ok?rms(points,predict(w)):Infinity;
      if(next<loss) {
        v=w; damping=Math.max(1e-7,damping/3);
        const gain=loss-next;
        loss=next;
        if(gain<1e-6) break;
      } else damping*=6;
    }
    if(!(loss<m.loss*.72&&loss<.07*half&&v[4]>3*loss)) return null;
    return {kind:'swing',cycles:v[6],forecast:predict(v),loss};
  }

  function constantVelocity(train,period) {
    const end=train.at(-1), tail=train.filter(p=>end.t-p.t<=period/10);
    const samples=tail.length>=3?tail:train.slice(-3);
    let xx=0,xy=0,tt=0;
    for(const p of samples) {
      const dt=p.t-end.t;
      xx+=dt*(p.x-end.x); xy+=dt*(p.y-end.y); tt+=dt*dt;
    }
    return t=>({x:end.x+xx*(t-end.t)/tt,y:end.y+xy*(t-end.t)/tt});
  }

  globalThis.inferPeriodic=function inferPeriodic(points) {
    if(!Array.isArray(points)||points.length>4096||points.length<24) return null;
    let previous=-Infinity;
    for(const p of points) {
      if(!p||![p.x,p.y,p.t].every(Number.isFinite)||p.t<=previous) return null;
      previous=p.t;
    }
    const cut=Math.floor(points.length*.8), test=points.slice(cut);
    let train=points.slice(0,cut);
    const first=train[0], range=Math.max(...train.map(p=>dist(p,first)));
    if(!(range>8)) return null;
    // Skip only sustained initial holds. Normal slow turnarounds stay in.
    const moved=train.findIndex(p=>dist(p,first)>.045*range);
    if(moved>train.length*.12&&moved>=6) train=train.slice(moved-2);
    if(train.length<19) return null;
    const start=train[0].t, split=test[0].t, end=test.at(-1).t, span=train.at(-1).t-start;
    const m=frequency(train,start,span);
    if(!(m.major>5&&m.cycles>=.48&&m.cycles<=train.length/8&&m.loss<.36*m.major)) return null;
    let model;
    if(m.minor>.13*m.major&&m.minor>4*m.loss) model={...m,kind:'rotation'};
    else if(m.cycles>=1.05) {
      model=swing(train,start,span,m);
      if(!model&&m.minor<.065*m.major) model={...m,kind:'oscillation'};
    }
    if(!model) return null;
    const {cycles,kind,forecast,loss}=model, period=span/cycles;
    if(loss>.065*m.major||points.some((p,i)=>i&&p.t>=start&&p.t-points[i-1].t>.24*period)) return null;
    const error=rms(test,forecast), baseline=rms(test,constantVelocity(train,period));
    if(!(error<baseline*.55&&error<.1*m.major&&end-start>=period*.62)) return null;
    return {kind,start,end,split,error,baseline,period,forecast};
  };
})();
