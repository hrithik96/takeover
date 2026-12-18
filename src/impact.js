// One planar, frictionless impact. Coordinates are image pixels, time is absolute.
(() => {
  'use strict';
  const sub = (a,b) => ({x:a.x-b.x,y:a.y-b.y});
  const add = (a,v,t) => ({x:a.x+v.x*t,y:a.y+v.y*t});
  const dot = (a,b) => a.x*b.x+a.y*b.y;
  const norm = a => Math.hypot(a.x,a.y);
  const median = a => a.sort((a,b)=>a-b)[a.length>>1];
  const last = a => a[a.length-1];
  const clamp = x => Math.max(0,Math.min(1,x));

  function line(points,start) {
    let t=0,x=0,y=0;
    for(const p of points){ t+=p.t-start; x+=p.x; y+=p.y; }
    t/=points.length; x/=points.length; y/=points.length;
    let xx=0,xy=0,tt=0;
    for(const p of points){
      const d=p.t-start-t;
      tt+=d*d; xx+=d*(p.x-x); xy+=d*(p.y-y);
    }
    const v={x:xx/tt,y:xy/tt};
    return {p:add({x,y},v,-t),v};
  }

  // First intersection of the relative trajectory with the contact circle.
  function hit(a,b,r) {
    const d=sub(b.p,a.p),v=sub(a.v,b.v),s=dot(d,v),q=dot(d,d)-r*r;
    const disc=s*s-dot(v,v)*q;
    if(!(s>0 && q>0 && disc>0))return null;
    const time=q/(s+Math.sqrt(disc)),n=add(d,v,-time);
    n.x/=r; n.y/=r;
    return {time,n,closing:dot(v,n)};
  }

  function project(body,h,t,e,sign) {
    const p=add(body.p,body.v,t);
    if(!h||t<=h.time)return p;
    return add(p,h.n,sign*(t-h.time)*h.closing*(1+e)/2);
  }

  function rms(groups,bodies,start,h,e) {
    let sum=0,count=0;
    for(let i=0;i<2;i++)for(const p of groups[i]){
      const d=sub(p,project(bodies[i],h,p.t-start,e,2*i-1));
      sum+=dot(d,d); count++;
    }
    return Math.sqrt(sum/count);
  }

  // Each observation after contact is linear in the equal and opposite
  // velocity increment J. Project both residuals onto the common normal.
  function estimate(groups,bodies,start,h) {
    let numerator=0,denominator=0;
    for(let i=0;i<2;i++)for(const p of groups[i]){
      const t=p.t-start,dt=t-h.time;
      if(dt<=0)continue;
      const residual=sub(p,add(bodies[i].p,bodies[i].v,t));
      numerator+=(2*i-1)*dt*dot(residual,h.n);
      denominator+=dt*dt;
    }
    return 2*numerator/(denominator*h.closing)-1;
  }

  function candidates(tracks) {
    const base=[];
    for(const track of tracks){
      const p=track?.points;
      if(!Array.isArray(p)||p.length<4||p.some((a,i)=>!a||
        ![a.t,a.x,a.y,a.r].every(Number.isFinite)||a.r<=0||(i&&a.t<=p[i-1].t)))continue;
      base.push({p,ids:[track],step:median(p.slice(1).map((a,i)=>a.t-p[i].t))});
      if(base.length===16)break;
    }
    const all=base.slice();
    // Link only short dropouts. A link must later straddle the fitted impact.
    for(const a of base)for(const b of base){
      const l=last(a.p),r=b.p[0],gap=r.t-l.t,step=Math.max(a.step,b.step);
      if(gap<=0||gap>5.1*step||Math.abs(l.r-r.r)>.55*Math.max(l.r,r.r))continue;
      const speed=norm(sub(l,a.p[a.p.length-2]))/(l.t-a.p[a.p.length-2].t)
        +norm(sub(b.p[1],r))/(b.p[1].t-r.t);
      if(norm(sub(l,r))>speed*gap+2*(l.r+r.r))continue;
      all.push({p:a.p.concat(b.p),ids:[a.ids[0],b.ids[0]],step,join:[l.t,r.t]});
    }
    return all;
  }

  function fit(a,b,best) {
    if(a.ids.some(id=>b.ids.includes(id)))return best;
    const start=Math.max(a.p[0].t,b.p[0].t),end=Math.min(last(a.p).t,last(b.p).t);
    if(!(end>start))return best;
    const splitAt=start+.7*(end-start),step=Math.max(a.step,b.step);
    const obs=[a,b].map(o=>o.p.filter(p=>p.t>=start&&p.t<=end));
    const train=obs.map(g=>g.filter(p=>p.t<=splitAt));
    if(train.some((g,i)=>g.length<7||obs[i].length-g.length<3))return best;
    const split=Math.max(...train.map(g=>last(g).t));
    const radii=train.map(g=>median(g.map(p=>p.r)));
    const diameter=radii[0]+radii[1];
    if(Math.max(...radii)>1.5*Math.min(...radii)||
      train.some((g,i)=>g.filter(p=>Math.abs(p.r-radii[i])>.35*radii[i]).length>.2*g.length))return best;
    const cuts=[...new Set(train.flat().map(p=>p.t))].sort((x,y)=>x-y);
    for(const cut of cuts){
      const pre=train.map(g=>g.filter(p=>p.t<=cut));
      if(pre.some((g,i)=>g.length<4||train[i].length-g.length<3))continue;
      const after=Math.min(...train.map((g,i)=>g[pre[i].length].t));
      const bodies=pre.map(g=>line(g,start)),[u,v]=bodies;
      if(norm(sub(u.p,v.p))<1.45*diameter||rms(pre,bodies,start,null,0)>.12*diameter)continue;
      // Allow small silhouette bias in the measured sum of radii.
      for(let k=-6;k<=6;k++){
        const radius=diameter*(1+k*.025),h=hit(u,v,radius);
        if(!h||h.closing<.35*norm(sub(u.v,v.v)))continue;
        const time=start+h.time;
        if(time<cut-.25*step||time>after+.25*step||
          [a,b].some((o,i)=>time-last(pre[i]).t>5.1*step||
            train[i][pre[i].length].t-time>5.1*step||
            (o.join&&(time<o.join[0]-1e-8||time>o.join[1]+1e-8))))continue;
        const raw=estimate(train,bodies,start,h);
        if(!(raw>=-.15&&raw<=1.15))continue;
        const e=clamp(raw),err=rms(train,bodies,start,h,e);
        const straight=rms(train,bodies,start,null,0);
        if(err>.14*diameter||err>.45*straight||straight<.12*diameter)continue;
        const cost=err/diameter+Math.abs(k)*.002;
        if(!best||cost<best.cost)best={cost,start,end,split,obs,bodies,h,e,radius,diameter};
      }
    }
    return best;
  }

  globalThis.inferImpact=function inferImpact(tracks) {
    if(!Array.isArray(tracks))return null;
    const pool=candidates(tracks);
    let best=null;
    for(let i=0;i<pool.length;i++)for(let j=0;j<i;j++)best=fit(pool[j],pool[i],best);
    if(!best)return null;
    const {start,end,split,obs,bodies,h,e,radius,diameter}=best;
    const test=obs.map(g=>g.filter(p=>p.t>split));
    const error=rms(test,bodies,start,h,e),baseline=rms(test,bodies,start,null,0);
    if(!(error<.24*diameter&&error<.5*baseline&&baseline>.4*diameter))return null;
    const first=norm(bodies[1].v)>norm(bodies[0].v)?1:0;
    const a=bodies[first],b=bodies[1-first];
    function forecastFor(second) {
      return function(t,{speed=1,angle=0,restitution=e}={}){
        const c=Math.cos(angle)*speed,s=Math.sin(angle)*speed;
        const launch={p:a.p,v:{x:c*a.v.x+s*a.v.y,y:c*a.v.y-s*a.v.x}};
        return project(second?b:launch,hit(launch,b,radius),t-start,clamp(restitution),second?1:-1);
      };
    }
    return {kind:'impact',start,end,split,error,baseline,restitution:e,impactTime:start+h.time,
      points:obs[first],other:obs[1-first],forecast:forecastFor(false),forecastOther:forecastFor(true)};
  };
})();
