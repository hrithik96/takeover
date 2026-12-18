// Partial turns in a fixed camera. The visible feature must stand out from its
// own temporal background, even when its carrier stays in the same place.
(() => {
  'use strict';
  const tau=2*Math.PI;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const median=values=>values.sort((a,b)=>a-b)[values.length>>1];
  const luma=(data,i)=>(data[i]+2*data[i+1]+data[i+2])>>2;

  function background(frames,n) {
    const bg=new Uint8Array(n);
    const samples=Array.from({length:9},(_,i)=>frames[Math.round((frames.length-1)*i/8)].data);
    const values=new Uint8Array(9);
    for(let i=0;i<n;i++) {
      for(let j=0;j<9;j++) values[j]=luma(samples[j],i*4);
      bg[i]=values.sort()[4];
    }
    return bg;
  }

  function measure(frames) {
    const {width:w,height:h}=frames[0], n=w*h;
    const bg=background(frames,n), mask=new Uint8Array(n), queue=new Int32Array(n);
    const scale=Math.min(w,h)/180;
    const tracks=[];
    let active=[];
    for(let index=0;index<frames.length;index++) {
      const {data,t}=frames[index];
      active=active.filter(track=>index-track.points.at(-1).index<=2);
      let changed=0;
      for(let i=0;i<n;i++) {
        const light=luma(data,4*i), delta=light-bg[i];
        if(Math.abs(delta)>32) changed++;
        mask[i]=delta>45?(light>=215?3:1):0;
      }
      if(changed>n*.26) continue;
      // Look separately for a bright core and the entire diffuse object.
      for(const layer of [2,1]) {
        const found=[];
        for(let i=0;i<n;i++) {
          if(!(mask[i]&layer)) continue;
          let x=0,y=0,left=w,top=h,right=0,bottom=0,count=1;
          queue[0]=i;
          mask[i]&=~layer;
          for(let j=0;j<count;j++) {
            const k=queue[j],a=k%w,b=(k/w)|0;
            x+=a; y+=b;
            left=Math.min(left,a); right=Math.max(right,a);
            top=Math.min(top,b); bottom=Math.max(bottom,b);
            for(let u=Math.max(0,b-1);u<=Math.min(h-1,b+1);u++) {
              for(let v=Math.max(0,a-1);v<=Math.min(w-1,a+1);v++) {
                const m=u*w+v;
                if(mask[m]&layer) { mask[m]&=~layer; queue[count++]=m; }
              }
            }
          }
          const size=Math.hypot(right-left+1,bottom-top+1);
          if(count<Math.max(6,10*scale*scale)||count>n*.016||size>h*.42||
             left===0||top===0||right===w-1||bottom===h-1) continue;
          found.push({x:x/count+.5,y:y/count+.5,t,r:Math.sqrt(count/Math.PI),size,index});
        }
        found.sort((a,b)=>b.r-a.r);
        for(const p of found.slice(0,10)) {
          let best, cost=Infinity;
          for(const track of active) {
            const prev=track.points.at(-1), gap=index-prev.index;
            if(track.layer!==layer||gap<1||gap>2||p.r>prev.r*2||p.r<prev.r*.5) continue;
            const before=track.points.at(-2);
            const extrapolate=before?(t-prev.t)/(prev.t-before.t):0;
            const prediction=before?{x:prev.x+(prev.x-before.x)*extrapolate,
              y:prev.y+(prev.y-before.y)*extrapolate}:prev;
            const residual=distance(p,prediction);
            const score=residual+Math.abs(p.r-prev.r);
            if(distance(prev,p)>h*(t-prev.t)*1.6+scale||
               residual>(before?Math.max(4.5*scale,.48*prev.r):h*.08)*gap||score>=cost) continue;
            best=track; cost=score;
          }
          if(best) best.points.push(p);
          else {
            const track={layer,points:[p]};
            tracks.push(track); active.push(track);
          }
        }
      }
    }
    return tracks.filter(tr=>tr.points.length>=18);
  }

  // Fit an axis-aligned projected circle. Choosing phase and frequency leaves
  // two independent linear regressions for the centre and signed radii.
  function fit(points) {
    const start=points[0].t, span=points.at(-1).t-start, n=points.length;
    const avg=key=>points.reduce((s,p)=>s+p[key],0)/n;
    const mx=avg('x'),my=avg('y');
    const chord=distance(points[0],points.at(-1));
    let variance=0;
    for(const p of points) variance+=(p.x-mx)**2+(p.y-my)**2;
    const profile=[];
    for(let k=18;k<=80;k++) {
      const turn=k/200, omega=tau*turn/span;
      let c=0,s=0,cc=0,ss=0,cs=0,xc=0,xs=0,yc=0,ys=0;
      for(const p of points) {
        const a=omega*(p.t-start),u=Math.cos(a),v=Math.sin(a);
        c+=u; s+=v; cc+=u*u; ss+=v*v; cs+=u*v;
        xc+=u*(p.x-mx); xs+=v*(p.x-mx);
        yc+=u*(p.y-my); ys+=v*(p.y-my);
      }
      cc-=c*c/n; ss-=s*s/n; cs-=c*s/n;
      let best=null;
      function trial(phase) {
        const a=Math.cos(phase),b=Math.sin(phase);
        const dx=xc*a-xs*b,dy=yc*b+ys*a;
        const rx=dx/(cc*a*a+ss*b*b-2*cs*a*b);
        const ry=dy/(cc*b*b+ss*a*a+2*cs*a*b);
        const major=Math.max(Math.abs(rx),Math.abs(ry)), minor=Math.min(Math.abs(rx),Math.abs(ry));
        if(major>2.5*chord||minor<.18*major) return;
        const residual=Math.sqrt(Math.max(0,variance-dx*rx-dy*ry)/n);
        if(best&&residual>=best.residual) return;
        const cx=mx-rx*(c*a-s*b)/n, cy=my-ry*(c*b+s*a)/n;
        function forecast(t,{speed=1,angle=0,length=1}={}) {
          const z=phase+omega*(t-start)*speed+angle;
          return {x:cx+length*rx*Math.cos(z),y:cy+length*ry*Math.sin(z)};
        }
        best={turn,phase,rx,ry,cx,cy,forecast,residual};
      }
      for(let i=0;i<128;i++) trial(i*Math.PI/128);
      if(!best) continue;
      for(let step=Math.PI/256;step>1e-6;step/=2) {
        const phase=best.phase;
        trial(phase-step); trial(phase+step);
      }
      profile.push(best);
    }
    if(!profile.length) return null;
    // Period can be ill-conditioned on a short arc. Use the midpoint of
    // the range of periods supported within 15% of best training RMS.
    const min=Math.min(...profile.map(p=>p.residual));
    const plausible=profile.filter(p=>p.residual<=min*1.15+1e-6);
    const midpoint=(1/plausible[0].turn+1/plausible.at(-1).turn)/2;
    return plausible.sort((a,b)=>Math.abs(1/a.turn-midpoint)-Math.abs(1/b.turn-midpoint))[0];
  }

  function inferOrbit(points) {
    if(!Array.isArray(points)||points.length<18||points.length>2048) return null;
    let last=-Infinity;
    for(const p of points) {
      if(!p||![p.t,p.x,p.y,p.r].every(Number.isFinite)||p.r<=0||p.t<=last) return null;
      last=p.t;
    }
    const cut=Math.floor(points.length*.75), train=points.slice(0,cut), test=points.slice(cut);
    const a=train[0], b=train.at(-1), start=a.t, split=test[0].t, end=test.at(-1).t;
    const span=b.t-start, extent=distance(a,b), radius=median(train.map(p=>p.r));
    if(span<.55||extent<Math.max(18,3.5*radius)) return null;
    const result=fit(train);
    if(!result) return null;
    const {turn,forecast}=result;
    const period=span/turn;
    const tail=train.slice(-Math.max(4,Math.round(train.length*.22)));
    const first=tail[0];
    function linear(t) {
      const u=(t-b.t)/(b.t-first.t);
      return {x:b.x+(b.x-first.x)*u,y:b.y+(b.y-first.y)*u};
    }
    const rms=(ps,f)=>Math.sqrt(ps.reduce((s,p)=>s+distance(p,f(p.t))**2,0)/ps.length);
    const loss=rms(train,forecast),error=rms(test,forecast),baseline=rms(test,linear);
    // With gravity directed down the image, a rising arch with nearly
    // uniform horizontal drift is also consistent with a projectile.
    const middle=train.filter(p=>Math.abs((p.t-start)/span-.5)<.2);
    if(!middle.length) return null;
    const deviation=key=>middle.reduce((sum,p)=>sum+p[key]-a[key]-
      (b[key]-a[key])*(p.t-start)/span,0)/middle.length;
    if(deviation('y')<0&&Math.abs(deviation('x'))<Math.max(1.2,2*loss)) return null;
    if(points.some((p,i)=>i&&p.t-points[i-1].t>span*.2)) return null;
    const bend=Math.max(...train.map(p=>Math.abs((p.x-a.x)*(b.y-a.y)-(p.y-a.y)*(b.x-a.x))/extent));
    if(bend<Math.max(2,3*loss)||loss>.035*extent||error>.065*extent||error>.75*baseline) return null;
    return {kind:'rotation',start,split,end,period,forecast,error,baseline};
  }

  function detectOrbit(frames) {
    if(!Array.isArray(frames)||frames.length<18||frames.length>2048||!frames[0]) return null;
    const {width:w,height:h}=frames[0];
    if(!Number.isInteger(w)||!Number.isInteger(h)||Math.min(w,h)<32||w*h>1e6) return null;
    let last=-Infinity;
    for(const f of frames) {
      if(!f||f.width!==w||f.height!==h||f.data?.length!==4*w*h||!Number.isFinite(f.t)||f.t<=last) return null;
      last=f.t;
    }
    const candidates=[];
    for(const track of measure(frames)) {
      const points=track.points.map(({x,y,r,t})=>({x,y,r,t}));
      const model=inferOrbit(points);
      if(!model) continue;
      const radius=median(points.map(p=>p.r));
      candidates.push({points,model,radius});
    }
    if(!candidates.length) return null;
    // A high-luminance core and its broader mask can describe the same
    // subject. Abstain if another accepted track moves independently.
    candidates.sort((a,b)=>b.points.length-a.points.length);
    const best=candidates[0];
    for(const other of candidates.slice(1)) {
      const overlap=other.points.filter(p=>p.t>=best.model.start&&p.t<=best.model.end);
      if(overlap.length<other.points.length*.7||
         median(overlap.map(p=>distance(p,best.model.forecast(p.t))))>best.radius+other.radius) return null;
    }
    return best;
  }
  globalThis.inferOrbit=inferOrbit;
  globalThis.detectOrbit=detectOrbit;
})();
