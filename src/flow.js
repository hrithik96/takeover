// Sparse, click-seeded image motion. No knowledge of the camera or subject.
(() => {
  'use strict';

  function pyramid({width:w,height:h,data},channel) {
    const a=new Uint8Array(w*h), W=w>>1, H=h>>1, b=new Uint8Array(W*H);
    for(let i=0;i<a.length;i++)a[i]=data[4*i+channel];
    for(let j=0;j<H;j++)for(let i=0;i<W;i++) {
      const k=2*(j*w+i);
      b[j*W+i]=(a[k]+a[k+1]+a[k+w]+a[k+w+1]+2)>>2;
    }
    return [{a,w,h},{a:b,w:W,h:H}];
  }

  function patch({a,w,h},x,y,r) {
    if(x<r+1||y<r+1||x>=w-r-2||y>=h-r-2)return null;
    const n=(2*r+1)**2, p=new Float32Array(n), gx=new Float32Array(n), gy=new Float32Array(n);
    const u=x%1,v=y%1;
    function read(k) {
      return (1-v)*((1-u)*a[k]+u*a[k+1])+v*((1-u)*a[k+w]+u*a[k+w+1]);
    }
    let xx=0,yy=0,xy=0,sum=0,sq=0,i=0;
    for(let j=-r;j<=r;j++)for(let l=-r;l<=r;l++,i++) {
      const k=((y|0)+j)*w+(x|0)+l;
      const dx=gx[i]=(read(k+1)-read(k-1))/2, dy=gy[i]=(read(k+w)-read(k-w))/2;
      xx+=dx*dx;yy+=dy*dy;xy+=dx*dy;
      p[i]=read(k);sum+=p[i];sq+=p[i]*p[i];
    }
    const strength=(xx+yy-Math.hypot(xx-yy,2*xy))/(2*n);
    return {p,gx,gy,r,strength,sd:Math.sqrt(Math.max(0,sq/n-(sum/n)**2))};
  }

  // Bounded discrete initialization at half scale, including rapid starts.
  function search({p,r},{a,w,h},x,y,range) {
    const candidates=[];
    for(let j=Math.max(r,Math.round(y)-range);j<=Math.min(h-r-1,Math.round(y)+range);j++)
      for(let i=Math.max(r,Math.round(x)-range);i<=Math.min(w-r-1,Math.round(x)+range);i++) {
        let error=0,k=0;
        for(let l=-r;l<=r;l++)for(let m=-r;m<=r;m++)error+=Math.abs(a[(j+l)*w+i+m]-p[k++]);
        const score=error/k+.12*Math.hypot(i-x,j-y);
        candidates.push({x:i,y:j,score});
      }
    const seeds=[];
    while(seeds.length<3) {
      let best=null;
      for(const p of candidates) {
        if(best&&best.score<=p.score)continue;
        if(seeds.every(s=>(s.x-p.x)**2+(s.y-p.y)**2>4))best=p;
      }
      if(!best)break;
      seeds.push(best);
    }
    return seeds;
  }

  // Inverse compositional Lucas-Kanade. Downweight large residuals from
  // mixed foreground/background windows and limit each update to one pixel.
  function align(ref,image,x,y) {
    const {p,r,gx,gy}=ref;
    let best=null;
    for(let iter=0;iter<9;iter++) {
      const q=patch(image,x,y,r);
      if(!q)break;
      let xx=0,yy=0,xy=0,bx=0,by=0,sum=0;
      for(let i=0;i<p.length;i++) {
        const e=p[i]-q.p[i],weight=24/(24+Math.abs(e));
        const dx=gx[i]*weight,dy=gy[i]*weight;
        xx+=dx*gx[i];yy+=dy*gy[i];xy+=dx*gy[i];bx+=dx*e;by+=dy*e;
        sum+=Math.abs(e);
      }
      const error=sum/p.length;
      if(!best||error<best.error)best={x,y,error,q};
      const det=xx*yy-xy*xy;
      if(det<=1e-6)break;
      const dx=(yy*bx-xy*by)/det,dy=(xx*by-xy*bx)/det;
      const d=Math.hypot(dx,dy);
      if(d<.02)break;
      x+=dx/Math.max(1,d);y+=dy/Math.max(1,d);
    }
    return best;
  }

  function match(a,b,x,y,r,vx,vy,wide) {
    const ref=patch(a[0],x,y,r);
    if(!ref||ref.strength<5)return null;
    const coarse=patch(a[1],(x-.5)/2,(y-.5)/2,r>>1);
    let best=align(ref,b[0],x+vx,y+vy);
    if(coarse&&(!best||best.error>2)) {
      const range=wide?25:10;
      for(const seed of search(coarse,b[1],(x+vx-.5)/2,(y+vy-.5)/2,range)) {
        const pos=align(coarse,b[1],seed.x,seed.y)||seed;
        const fine=align(ref,b[0],2*pos.x+.5,2*pos.y+.5);
        if(fine&&(!best||fine.error<best.error))best=fine;
        if(best&&best.error<3)break;
      }
    }
    return best&&best.q.strength>=5&&best.error<5+(wide ? .67 : .48)*ref.sd?best:null;
  }

  // A large patch may re-lock onto a stationary background. Check the
  // center separately, including channels ignored by the flow solver.
  function color({data,width},x,y) {
    const rgb=[0,0,0];
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++) {
      const k=((Math.round(y)+j)*width+Math.round(x)+i)*4;
      for(let c=0;c<3;c++)rgb[c]+=data[k+c]/25;
    }
    return rgb;
  }

  globalThis.followPoint=function(frames,index,x,y) {
    if(!Array.isArray(frames)||frames.length<3||!Number.isInteger(index)||!frames[index]||
       !Number.isFinite(x)||!Number.isFinite(y))return [];
    const {width:w,height:h,t}=frames[index];
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<16||h<16)return [];
    for(let i=0;i<frames.length;i++) {
      const f=frames[i];
      if(!f||f.width!==w||f.height!==h||!Number.isFinite(f.t)||(i&&f.t<=frames[i-1].t)||
         !ArrayBuffer.isView(f.data)||f.data.BYTES_PER_ELEMENT!==1||f.data.length!==4*w*h)return [];
    }
    // Choose a channel with two independent gradients. Expand for clicks
    // inside a smooth subject, but avoid reaching for distant texture.
    const channels=[0,1,2].map(c=>pyramid(frames[index],c));
    const windows=[];
    for(const r of [5,8,12,16,20,3]) {
      const choices=[];
      for(let c=0;c<3;c++) {
        const anchor=patch(channels[c][0],x,y,r);
        if(anchor&&anchor.strength>=20&&anchor.sd>=14)choices.push({c,anchor,r});
      }
      choices.sort((a,b)=>b.anchor.strength-a.anchor.strength);
      windows.push(...choices.slice(0,2));
    }
    if(!windows.length)return [];
    const r=windows[0].r,original=color(frames[index],x,y);
    function trace(step) {
      const path=[];
      let prev=channels,px=x,py=y,vx=0,vy=0,primary=windows[0];
      for(let i=index+step;frames[i];i+=step) {
        const next=[],previous=color(frames[i-step],px,py);
        function estimate(window,wide) {
          const {c,r,anchor}=window;
          const a=prev[c]??=pyramid(frames[i-step],c);
          const b=next[c]??=pyramid(frames[i],c);
          let m=match(a,b,px,py,r,wide?0:vx,wide?0:vy,wide);
          if(!m)return null;
          // Re-register against the original click when appearance is stable.
          const fixed=align(anchor,b[0],m.x,m.y);
          if(!fixed||fixed.error>8+.82*anchor.sd)return null;
          if(fixed.error<3+.23*anchor.sd&&Math.hypot(fixed.x-m.x,fixed.y-m.y)<1.5)m=fixed;
          if(wide) {
            // A larger window that only confirms the old location after
            // losing the local match is weak evidence of subject motion.
            if(r>primary.r&&Math.hypot(m.x-px,m.y-py)<1.5)return null;
            const center=color(frames[i],m.x,m.y);
            if(center.some((v,c)=>Math.abs(v-previous[c])>42||Math.abs(v-original[c])>62))return null;
          }
          const back=match(b,a,m.x,m.y,r,0,0,wide);
          if(!back||Math.hypot(back.x-px,back.y-py)>(wide?2:1.4))return null;
          return {x:m.x,y:m.y,window,loss:(m.error+fixed.error)/(anchor.sd+5)};
        }
        let m=estimate(primary,false);
        if(!m) {
          // Only widen the search after local tracking fails. Require two
          // windows or channels to locate the same image detail,
          // unless a single low-residual match has no competing vote.
          const votes=[];
          for(const window of windows) {
            if(window.r>1.7*r)continue;
            const p=estimate(window,true);
            if(!p)continue;
            const other=votes.find(q=>Math.hypot(q.x-p.x,q.y-p.y)<2.5);
            if(other) {
              m=p.loss<other.loss?p:other;
              break;
            }
            votes.push(p);
          }
          if(!m&&votes.length===1&&votes[0].loss<.57)m=votes[0];
          if(!m)break;
          primary=m.window;
        }
        vx=m.x-px;vy=m.y-py;px=m.x;py=m.y;prev=next;
        path.push({t:frames[i].t,x:px,y:py,r:primary.r});
      }
      return path;
    }
    const path=[...trace(-1).reverse(),{t,x,y,r},...trace(1)];
    return path.length>=3?path:[];
  };
})();
