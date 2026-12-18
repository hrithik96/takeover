// Compact moving subjects in fixed-camera video. Coordinates use image edges
// as the origin, so the centre of the first pixel is (0.5, 0.5).
(() => {
  'use strict';

  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const colour = (a,b) => Math.hypot(a.red-b.red,a.green-b.green,a.blue-b.blue);
  const ratio = (a,b) => Math.max(a/b,b/a);

  // Compare with both the adjacent frame and the shot anchor. Slow pans
  // accumulate over time even if adjacent frames differ very little.
  function stable(a,b,w,h) {
    const stride = Math.max(1,Math.floor(Math.min(w,h)/75));
    const cells = new Uint16Array(48);
    const limit = Math.ceil(.04*w*h/(48*stride*stride));
    let changed=0, active=0;
    for (let y=0;y<h;y+=stride) {
      const row = Math.floor(y*6/h)*8;
      for (let x=0;x<w;x+=stride) {
        const k=(y*w+x)*4;
        if (Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2])>63) {
          changed++;
          if (++cells[row+Math.floor(x*8/w)]===limit && ++active>=17) return false;
        }
      }
    }
    return changed*stride*stride<.21*w*h;
  }

  function median(frames,start,end,n) {
    // Jitter sample times to avoid locking onto a repeated motion.
    const samples = [0,.09,.27,.4,.49,.63,.73,.87,1].map(f=>frames[start+Math.round(f*(end-start))].data);
    const bg = new Uint8Array(4*n), v = new Uint8Array(samples.length);
    for (let k=0;k<4*n;k++) {
      if (k%4===3) continue;
      for (let i=0;i<samples.length;i++) {
        const x=samples[i][k];
        let j=i;
        while (j>0 && v[j-1]>x) { v[j]=v[j-1]; j--; }
        v[j]=x;
      }
      bg[k]=v[4];
    }
    return bg;
  }

  function components(frame,bg,mask,queue,foreground,threshold) {
    const {data,width:w,height:h,t}=frame, n=w*h;
    const minArea=Math.max(7,.00012*n);
    let changed=0;
    for (let p=0;p<n;p++) {
      const k=4*p, r=data[k]-bg[k],g=data[k+1]-bg[k+1],b=data[k+2]-bg[k+2];
      if (r*r+g*g+b*b>threshold*threshold) {
        mask[p]=1;
        foreground[changed++]=p;
      } else mask[p]=0;
    }
    if (changed<minArea || changed>.25*n) return [];
    const shrink=threshold<50, edgeLimit=shrink?175:110;
    if (shrink) {
      // Keep only interior pixels. Mark removals first so neighbouring
      // tests see the original mask, including thin strings and shadows.
      for (let i=0;i<changed;i++) {
        const p=foreground[i];
        if (p>=w && p<n-w && p%w!==0 && p%w!==w-1 && !(mask[p-1] && mask[p+1] && mask[p-w] && mask[p+w])) mask[p]=2;
      }
    }
    const result=[];
    for (let f=0;f<changed;f++) {
      const p=foreground[f];
      if (mask[p]!==1) continue;
      let area=1,l=w,r=0,u=h,d=0,red=0,green=0,blue=0,contrast=0,sx=0,sy=0;
      queue[0]=p;
      mask[p]=0;
      for (let i=0;i<area;i++) {
        const q=queue[i],x=q%w,y=(q/w)|0,k=q*4;
        l=Math.min(l,x); r=Math.max(r,x); u=Math.min(u,y); d=Math.max(d,y);
        sx+=x+.5; sy+=y+.5;
        red+=data[k]; green+=data[k+1]; blue+=data[k+2];
        contrast+=Math.abs(data[k]-bg[k])+Math.abs(data[k+1]-bg[k+1])+Math.abs(data[k+2]-bg[k+2]);
        for (let j=0;j<4;j++) {
          if ((j===0 && x===0) || (j===1 && x===w-1)) continue;
          const v=j===0?q-1:j===1?q+1:j===2?q-w:q+w;
          if (mask[v]!==1) continue;
          // Retain colour boundaries inside touching foreground regions.
          const b=v*4;
          if (Math.abs(data[k]-data[b])+Math.abs(data[k+1]-data[b+1])+Math.abs(data[k+2]-data[b+2])>edgeLimit) continue;
          mask[v]=0;
          queue[area++]=v;
        }
      }
      const width=r-l+1,height=d-u+1,fill=area/(width*height),aspect=ratio(width,height);
      if (area<(shrink ? .45 : 1)*minArea || area>.068*n || aspect>4.5 || fill<.32 || Math.min(width,height)<2 ||
          l===0 || r===w-1 || u===0 || d===h-1) continue;
      result.push({t,x:sx/area,y:sy/area,r:Math.sqrt(area/Math.PI)+(shrink?1:0),red:red/area,
        green:green/area,blue:blue/area,fill,aspect,contrast:contrast/area});
      if (result.length>40) return [];
    }
    return result;
  }

  function match(path,b,scale) {
    const a=path.at(-1), prev=path.at(-2), dt=b.t-a.t;
    const step=distance(a,b), size=ratio(a.r,b.r), hue=colour(a,b);
    if (step>scale*Math.min(.25,3*dt) || size>1.72 || hue>105 ||
        ratio(path[0].r,b.r)>2.1 || colour(path[0],b)>140) return Infinity;
    const vx=prev?(a.x-prev.x)*dt/(a.t-prev.t):0;
    const vy=prev?(a.y-prev.y)*dt/(a.t-prev.t):0;
    const speed=Math.hypot(vx,vy), error=Math.hypot(b.x-a.x-vx,b.y-a.y-vy);
    // A reflection of velocity is allowed. Large accelerations out of
    // nowhere are more likely to be a switch to a different object.
    if (prev && step>2*speed+1.8*a.r+scale*dt*dt*5+1.5) return Infinity;
    return error/(a.r+speed+scale*dt*.4)+hue/60+2*(size-1);
  }

  function finish(path,scale,out) {
    if (path.length<6) return;
    let start=0,end=path.length-1;
    // Remove resting periods without shortening an internal reversal.
    const resting=(i,dir)=>{
      const a=path[i], b=path[i+dir];
      if (distance(a,b)<Math.max(.2,.042*a.r)) return true;
      const limit=Math.min(end-start,6);
      let movement=0;
      for (let j=1;j<=limit;j++) movement+=Math.min(.7*a.r+1,distance(a,path[i+j*dir]));
      return movement/limit<Math.max(1,.32*a.r);
    };
    while (start<end && resting(start,1)) start++;
    while (end>start && resting(end,-1)) end--;
    if (end-start<5) return;
    const track=path.slice(start,end+1);
    let longest=0;
    let x0=Infinity,x1=0,y0=Infinity,y1=0,walk=0,bend=0,quality=0,radius=0;
    for (let i=0;i<track.length;i++) {
      const a=track[i],b=track[i-1],c=track[i-2];
      x0=Math.min(x0,a.x); x1=Math.max(x1,a.x);
      y0=Math.min(y0,a.y); y1=Math.max(y1,a.y);
      radius+=a.r;
      quality+=Math.min(1,a.fill/.72)*Math.min(1,a.contrast/160)/Math.sqrt(a.aspect);
      if (b) { walk+=distance(a,b); longest=Math.max(longest,distance(a,b)); }
      if (c) bend+=Math.hypot(a.x-2*b.x+c.x,a.y-2*b.y+c.y);
    }
    radius/=track.length;
    const span=Math.hypot(x1-x0,y1-y0);
    if (span<Math.max(5,scale*.045,2*radius) || longest>.5*walk || bend>1.12*walk) return;
    const duration=track.at(-1).t-track[0].t;
    const score=Math.sqrt(duration*walk/scale)*quality/track.length*
      Math.min(1,radius/4)/(1+bend/walk);
    if (score<.03) return;
    out.push({score,points:track.map(({x,y,r,t})=>({t,x,y,r}))});
  }

  function follow(groups,scale,out) {
    let paths=[];
    for (const group of groups) {
      const edges=[];
      for (const path of paths) for (const b of group) {
        const cost=match(path,b,scale);
        if (Number.isFinite(cost)) edges.push({path,b,cost});
      }
      edges.sort((a,b)=>a.cost-b.cost);
      // Require a unique mutual best match. When identical subjects merge
      // or separate, guessing a winner could silently exchange identities.
      const best=new Map(),ambiguous=new Set();
      for (const edge of edges) {
        for (const key of [edge.path,edge.b]) {
          if (!best.has(key)) best.set(key,edge);
          else if (edge.cost-best.get(key).cost<.18) ambiguous.add(key);
        }
      }
      const linked=new Set(),used=new Set(),next=[];
      for (const {path,b} of edges) {
        if (best.get(path).b!==b || best.get(b).path!==path || ambiguous.has(path) || ambiguous.has(b)) continue;
        linked.add(path); used.add(b);
        path.push(b); next.push(path);
      }
      for (const path of paths) if (!linked.has(path)) finish(path,scale,out);
      for (const b of group) if (!used.has(b)) next.push([b]);
      paths=next;
    }
    for (const path of paths) finish(path,scale,out);
  }

  function duplicate(a,b) {
    let i=0,j=0,count=0;
    while (i<a.length && j<b.length) {
      if (a[i].t<b[j].t) i++;
      else if (a[i].t>b[j].t) j++;
      else {
        if (distance(a[i],b[j])<Math.max(a[i].r,b[j].r)) count++;
        i++; j++;
      }
    }
    return count>.55*Math.min(a.length,b.length);
  }

  globalThis.extractTracks=function extractTracks(frames) {
    if (!Array.isArray(frames) || frames.length<6) return [];
    const {width:w,height:h}=frames[0]||{}, n=w*h;
    if (!Number.isInteger(w) || !Number.isInteger(h) || Math.min(w,h)<24 || n>1e6) return [];
    for (let i=0;i<frames.length;i++) {
      const a=frames[i];
      if (!a || a.width!==w || a.height!==h || a.data?.length!==4*n ||
          !Number.isFinite(a.t) || (i && a.t<=frames[i-1].t)) return [];
    }
    const out=[],mask=new Uint8Array(n),queue=new Int32Array(n),foreground=new Int32Array(n);
    for (let start=0;start<frames.length;) {
      let end=start;
      while (end+1<frames.length && frames[end+1].t-frames[end].t<.2 &&
        stable(frames[end].data,frames[end+1].data,w,h) &&
        stable(frames[start].data,frames[end+1].data,w,h)) end++;
      if (end-start>=5) {
        const bg=median(frames,start,end,n);
        for (const threshold of [56,27]) {
          const groups=[];
          for (let i=start;i<=end;i++) groups.push(components(frames[i],bg,mask,queue,foreground,threshold));
          follow(groups,Math.max(w,h),out);
        }
      }
      start=end+1;
    }
    const tracks=[];
    for (const candidate of out.sort((a,b)=>b.score-a.score)) {
      if (!tracks.some(b=>duplicate(candidate.points,b.points))) tracks.push(candidate);
    }
    return tracks;
  };
})();
