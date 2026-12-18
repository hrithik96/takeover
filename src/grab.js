// Find a visible subject that can serve as a one-to-one playback handle.
// No extrapolation or interpolation: points[k] is measured at frames[i+k].
(() => {
  'use strict';
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const colour = (a,b) => Math.hypot(a.red-b.red,a.green-b.green,a.blue-b.blue);
  const ratio = (a,b) => Math.max(a/b,b/a);
  const minimum = .8-1e-6;

  // A moving camera commonly displaces many distant edges at once. Compare
  // small tiles, so a sparse textured background still has a vote.
  function stable(a,b,w,h) {
    if (b.t-a.t>.19) return false;
    const left=a.data,right=b.data;
    let large=0,total=0,tiles=0;
    const cols=8,rows=6,counts=new Uint16Array(cols*rows);
    const stride=Math.max(1,Math.floor(Math.min(w,h)/72));
    const threshold=Math.max(1,Math.floor(w*h/(cols*rows*stride*stride)*.045));
    for (let y=0; y<h; y+=stride) {
      const row=Math.floor(y*rows/h)*cols;
      for (let x=0; x<w; x+=stride) {
        const k=4*(x+y*w);
        const ds=Math.abs(left[k]-right[k])+Math.abs(left[k+1]-right[k+1])+Math.abs(left[k+2]-right[k+2]);
        if(ds>55) {
          large++;
          const cell=row+Math.floor(x*cols/w);
          if(++counts[cell]===threshold)tiles++;
        }
        total++;
      }
    }
    return large<.19*total && tiles<17;
  }

  // Estimate the static scene from the current shot only. A seven-sample
  // temporal median is sufficient for a compact object crossing the image.
  function background(frames,first,last,n) {
    const samples=Array.from({length:7},(_,i)=>frames[first+Math.round(i*(last-first)/6)].data);
    const bg=new Uint8Array(4*n),v=new Uint8Array(7);
    for(let k=0; k<4*n; k++) {
      if(k%4===3) continue;
      for(let i=0; i<7; i++) {
        const x=samples[i][k];
        let j=i;
        while(j>0 && v[j-1]>x) {v[j]=v[j-1];j--}
        v[j]=x;
      }
      bg[k]=v[3];
    }
    return bg;
  }

  function candidates(data,bg,w,h,mask,core,queue,weak) {
    const n=w*h, minArea=Math.max(7,n*.00009), threshold=weak?29*29:47*47;
    let changed=0;
    for(let p=0; p<n; p++) {
      const k=p*4, r=data[k]-bg[k],g=data[k+1]-bg[k+1],b=data[k+2]-bg[k+2];
      changed+=mask[p]=r*r+g*g+b*b>threshold?1:0;
    }
    if(changed<minArea || changed>.2*n) return [];
    // Remove narrow attachment points such as a thread and isolated noise.
    core.fill(0);
    for(let y=1; y<h-1; y++) for(let p=y*w+1; p<(y+1)*w-1; p++) {
      if(mask[p] && mask[p-1]+mask[p+1]+mask[p-w]+mask[p+w]===4) core[p]=1;
    }
    const out=[];
    for(let p=w+1; p<n-w-1; p++) {
      if(!core[p])continue;
      let area=1,l=w,r=0,u=h,d=0,red=0,green=0,blue=0,contrast=0,sx=0,sy=0;
      queue[0]=p;core[p]=0;
      for(let index=0; index<area; index++) {
        const q=queue[index],x=q%w,y=(q/w)|0,k=q*4;
        l=Math.min(l,x);r=Math.max(r,x);u=Math.min(u,y);d=Math.max(d,y);
        sx+=x+.5;sy+=y+.5;
        red+=data[k];green+=data[k+1];blue+=data[k+2];
        contrast+=Math.abs(data[k]-bg[k])+Math.abs(data[k+1]-bg[k+1])+Math.abs(data[k+2]-bg[k+2]);
        for(let j=q-w; j<=q+w; j+=w) for(let v=j-1; v<=j+1; v++) {
          if(core[v]) {core[v]=0;queue[area++]=v}
        }
      }
      const width=r-l+1,height=d-u+1,fill=area/(width*height);
      if(l<2||r>w-3||u<2||d>h-3||area<minArea||area>n*.075||
          ratio(width,height)>(weak?3.9:2.8) || fill<.36 || contrast/area<(weak?67:91))continue;
      out.push({x:sx/area,y:sy/area,r:1+Math.sqrt(area/Math.PI),area,
        red:red/area,green:green/area,blue:blue/area,fill,contrast:contrast/area});
    }
    if(out.length>14) return [];
    // Do not choose one of two visually interchangeable handles.
    return out.filter(a=>!out.some(b=>a!==b && ratio(a.area,b.area)<1.8 && colour(a,b)<44));
  }

  function follow(groups,frames,first,last,scale) {
    let best=null;
    for(let i=first; i<last && frames[last].t-frames[i].t>=minimum; i++) {
      for(const a of groups[i]) {
        const path=[[a.x,a.y,a.r]];
        let prev=a, vx=0, vy=0, walk=0, quality=0, quiet=0;
        for(let j=i+1;j<=last;j++) {
          const dt=frames[j].t-frames[j-1].t, dt0=j===i+1?dt:frames[j-1].t-frames[j-2].t;
          const px=vx*dt/dt0,py=vy*dt/dt0;
          const expected=Math.hypot(px,py);
          let chosen=null, cost=Infinity, runner=Infinity;
          for(const b of groups[j]) {
            const hue=colour(a,b), growth=ratio(a.area,b.area);
            if(growth>2.45 || ratio(prev.area,b.area)>1.8 || hue>88 || colour(prev,b)>72)continue;
            const step=distance(prev,b),err=Math.hypot(b.x-prev.x-px,b.y-prev.y-py);
            if(step>scale*Math.min(.19,dt*1.9))continue;
            // Decoded presentations can be uneven at a 10 Hz sample rate.
            // Permit variable speed along the path, not side-to-side jumps.
            if(j>i+1 && (err>Math.max(1.5,a.r*1.2)+expected*1.1 ||
              Math.abs(px*(b.y-prev.y)-py*(b.x-prev.x))>expected*(a.r*.8+.43*step)))continue;
            const value=err/(a.r+expected)+hue/61+(growth-1)*.7;
            if(value<cost) {runner=cost;cost=value;chosen=b} else runner=Math.min(runner,value);
          }
          if(!chosen || runner-cost<.27)break;
          const b=chosen, step=distance(prev,b), travel=distance(a,b);
          if(step<Math.max(.45,a.r*.09)) quiet++;else quiet=0;
          if(quiet>1 || (j===i+1 && quiet))break;
          if(walk>2*a.r && travel<distance(a,prev)-.2)break;
          vx=b.x-prev.x;vy=b.y-prev.y;prev=b;
          path.push([b.x,b.y,b.r]);
          walk+=step;
          quality+=Math.min(1,b.contrast/240)*Math.min(1,b.fill/.65)/(1+.18*cost);
          const duration=frames[j].t-frames[i].t;
          if(duration<minimum || quiet || travel<Math.max(scale*.115,3.9*Math.min(a.r,b.r)) || walk>1.46*travel)continue;
          // A forward drag must never cross an already visited part of the path.
          const dx=b.x-a.x,dy=b.y-a.y;
          let straight=true;
          for(let k=1;k<path.length;k++) {
            if((path[k][0]-path[k-1][0])*dx+(path[k][1]-path[k-1][1])*dy<-.2*travel) {
              straight=false;break;
            }
          }
          if(!straight)continue;
          const score=Math.sqrt(duration)*travel/scale*(travel/walk)*quality/(j-i)*Math.min(1,a.r/4);
          if(!best||score>best.score)best={i,j,score,points:path.slice()};
        }
      }
    }
    return best;
  }

  globalThis.findGrab=function findGrab(frames) {
    if(!Array.isArray(frames)||frames.length<6)return null;
    const {width:w,height:h}=frames[0]||{}, n=w*h;
    if(!Number.isInteger(w)||!Number.isInteger(h)||Math.min(w,h)<24||n>1e6||
       frames.some((f,i)=>!f||f.width!==w||f.height!==h||f.data?.length!==4*n||
         !Number.isFinite(f.t)||(i>0 && f.t<=frames[i-1].t)))return null;
    const mask=new Uint8Array(n),core=new Uint8Array(n),queue=new Int32Array(n);
    let best=null;
    for(let i=0; i<frames.length;) {
      let end=i;
      while(end+1<frames.length && stable(frames[end],frames[end+1],w,h))end++;
      if(frames[end].t-frames[i].t>=minimum) {
        const bg=background(frames,i,end,n),groups=[];
        // Lower the threshold only if silhouettes were lost to motion blur.
        for(const weak of [false,true]) {
          for(let j=i;j<=end;j++) groups[j]=candidates(frames[j].data,bg,w,h,mask,core,queue,weak);
          const result=follow(groups,frames,i,end,Math.max(w,h));
          if(!result)continue;
          if(!best||result.score>best.score)best=result;
          break;
        }
      }
      i=end+1;
    }
    return best;
  };
})();
