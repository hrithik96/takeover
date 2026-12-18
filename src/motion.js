// Local motion challenge. Supply downsampled RGBA frames in presentation order.
// This detector deliberately abstains on clutter, a moving camera or ambiguous tracks.
(() => {
  'use strict';
  function median5(a,b,c,d,e) {
    let lo1=Math.min(a,b), hi1=Math.max(a,b);
    let lo2=Math.min(c,d), hi2=Math.max(c,d);
    // Discard the smallest and largest of a,b,c,d. Take the median of the survivors and e.
    const x=Math.max(lo1,lo2), y=Math.min(hi1,hi2);
    return Math.max(Math.min(x,y),Math.min(Math.max(x,y),e));
  }

  globalThis.detectMotion = function detectMotion(frames) {
    if (!Array.isArray(frames) || frames.length < 6) return null;
    const {width:w,height:h}=frames[0] || {}, n=w*h;
    if (!Number.isInteger(w)||!Number.isInteger(h)||w<20||h<20||n>1000000 ||
        frames.some((f,i)=>!f||f.width!==w||f.height!==h||f.data?.length!==4*n ||
          !Number.isFinite(f.t)||(i>0 && f.t<=frames[i-1].t))) return null;

    const bg=new Uint8Array(n*4), mask=new Uint8Array(n), queue=new Int32Array(n);
    const minSize=Math.max(8,n*.00013), maxSize=n*.12;
    let best=null, bestScore=0;
    function foreground(rgba,channel=-1) {
      let count=0;
      for(let k=0, p=0;k<n;++k,p+=4) {
        const r=rgba[p]-bg[p], g=rgba[p+1]-bg[p+1], b=rgba[p+2]-bg[p+2];
        const changed=r*r+g*g+b*b>2025;
        const selected=channel<0 || (rgba[p+channel]>80 &&
          rgba[p+channel]-Math.max(rgba[p+(channel+1)%3],rgba[p+(channel+2)%3])>42);
        if (changed && selected) { mask[k]=1; ++count; }
        else mask[k]=0;
      }
      if (count<minSize || count>maxSize) return null;
      // A single, compact component must explain most of the change.
      let candidate=null, largest=0, runnerUp=0;
      for (let k=0;k<n;k++) {
        if (!mask[k]) continue;
        let m=1,l=w,r=0,u=h,d=0,R=0,G=0,B=0;
        mask[k]=0;queue[0]=k;
        for(let index=0;index<m;index++) {
          const p=queue[index], x=p%w, y=(p/w)|0;
          l=Math.min(l,x);r=Math.max(r,x);u=Math.min(u,y);d=Math.max(d,y);
          R+=rgba[p*4];G+=rgba[p*4+1];B+=rgba[p*4+2];
          for (let yy=Math.max(y-1,0); yy<=Math.min(h-1,y+1); ++yy) {
            const end=yy*w+Math.min(w-1,x+1);
            for(let z=yy*w+Math.max(x-1,0);z<=end;++z) {
              if (mask[z]) { mask[z]=0;queue[m++]=z; }
            }
          }
        }
        if (m<=largest) { runnerUp=Math.max(runnerUp,m);continue; }
        runnerUp=largest; largest=m;
        const bw=r-l+1,bh=d-u+1;
        candidate=(l<1||u<1||r>w-2||d>h-2||m/(bw*bh)<.26||
                    Math.max(bw,bh)>3.4*Math.min(bw,bh))?null:
          {x:(l+r+1)/2,y:(u+d+1)/2,r:Math.max(bw,bh)/2,area:m,c:[R/m,G/m,B/m]};
      }
      if(!candidate||largest<minSize||largest<count*.6||runnerUp>largest*.24)return null;
      return candidate;
    }
    // Use overlapping windows so a hard cut outside the challenge is harmless.
    const length=frames.length;
    // If two objects move together, allow a uniquely coloured, compact target.
    // Require an independently stable background for all colour-only attempts.
    for(const channel of [-1,0,1,2]) {
    if(best)break;
    for(let start=0; start<length-5; ) {
      let end=start;
      while(end+1<length && frames[end+1].t-frames[start].t<=1.65) ++end;
      if(end-start<5){++start;continue;}
      const [a,b,c,d,e]=[0,1,2,3,4].map(i=>frames[start+Math.round((end-start)*i/4)].data);
      for(let p=0;p<n*4;p+=4)for(let k=p;k<p+3;++k)bg[k]=median5(a[k],b[k],c[k],d[k],e[k]);
      const obs=[];
      for(let i=start;i<=end;++i){
        const rgba=frames[i].data;
        if(channel>=0){
          let total=0; for(let p=0;p<n*4;p+=32){
             const r=rgba[p]-bg[p], g=rgba[p+1]-bg[p+1], b=rgba[p+2]-bg[p+2];
             total+=r*r+g*g+b*b>2025;
          }
          if(total>n*.055/8)continue;
        }
        obs[i]=foreground(rgba,channel);
      }
      for(let i=start+2;i<end;i++) {
        if (frames[i].t-frames[0].t<.4-1e-6||!obs[i])continue;
        let j=i+1;
        while(j<end && Math.abs(frames[j+1].t-frames[i].t-.5)<
              Math.abs(frames[j].t-frames[i].t-.5)) ++j;
        if (Math.abs(frames[j].t-frames[i].t-.5)>.056 || j-i<3)continue;
        const s=obs[i],t=obs[j];
        if(!t)continue;
        const travel=Math.hypot(s.x-t.x,s.y-t.y);
        if(travel<4*Math.max(t.r,s.r))continue;
        let ok=true, walk=0, prev=null, speed=0, prior=0;
        for(let k=i-2;k<=j;k++) {
          const f=obs[k];
          if(!f||f.r/s.r>1.45||f.r/s.r<.66||f.area/s.area<.48||f.area/s.area>1.85 ||
             Math.hypot(...f.c.map((v,idx)=>v-s.c[idx]))>80){ ok=false;break; }
          if(prev){
            const dt=frames[k].t-frames[k-1].t,dist=Math.hypot(f.x-prev.x,f.y-prev.y);
            const v=dist/dt;
            if(dt>.19||dist>.24*Math.max(w,h)|| (speed>0 && Math.max(speed,v)>Math.min(speed,v)*3.4+1.25*s.r/dt)){
              ok=false;break;
            }
            if(k>i) walk+=dist;else prior+=dist;
            speed=v;
          }
          prev=f;
        }
        if(!ok||prior<.65*s.r||walk>travel*1.75)continue;
        const margin=Math.min((w-t.x)/w,t.x/w,(h-t.y)/h,t.y/h);
        if(margin<.085)continue;
        const score=travel/(2*t.r) * Math.min(1,t.r/6) * (travel/walk) * Math.min(1,margin*3);
        if(score>bestScore){
          bestScore=score;best={i,j,points:obs.slice(i,j+1).map(f=>[f.x,f.y,f.r])};
        }
      }
      if(end===length-1)break;
      start+=Math.max(1,Math.floor((end-start)*.38));
    }
    }
    return best;
  };
})();
