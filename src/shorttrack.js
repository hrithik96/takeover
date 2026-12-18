// Short, predominantly straight motions in stationary shots. Each point
// is a measured component centre on a consecutive input frame.
(() => {
  'use strict';
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const ratio=(a,b)=>Math.max(a/b,b/a);
  const color=(a,b)=>Math.hypot(a.u-b.u,a.v-b.v);

  // Test against both ends of the clip. A held object can be stationary
  // in the first frame and a landed object can be stationary in the last.
  // Save the foreground once for the different saturation thresholds.
  function foreground(frame,first,last,pixels,flags) {
    const {width:w,height:h,data:d}=frame,n=w*h;
    const tiles=new Uint16Array(48),minimum=Math.ceil(.05*n/48);
    let length=0,active=0;
    for (let i=0;i<n;i++) {
      const k=i*4,r=d[k],g=d[k+1],b=d[k+2];
      const a=r-first[k],c=g-first[k+1],e=b-first[k+2];
      const x=r-last[k],y=g-last[k+1],z=b-last[k+2];
      const delta=Math.max(a*a+c*c+e*e,x*x+y*y+z*z);
      if(delta<25*25)continue;
      if(delta>42*42) {
        const cell=Math.floor((i%w)*8/w)+8*Math.floor(i*6/n);
        if(++tiles[cell]===minimum && ++active>17)return -1;
      }
      const sat=Math.max(r,g,b)-Math.min(r,g,b);
      const bits=(sat>=20?1:0)|(sat>=42?2:0)|(sat>=72?4:0)|(delta>=82*82?8:0);
      if(bits) {
        flags[i]=bits;
        pixels[length++]=i;
      }
    }
    return length;
  }

  function blobs(frame,length,pass,{mask,pixels,queue,flags}) {
    const {width:w,height:h,data:d,t}=frame,n=w*h;
    let changed=0;
    mask.fill(0);
    for(let q=0;q<length;q++) {
      const i=pixels[q];
      if(flags[i]&pass) {mask[i]=1;changed++;}
    }
    if(changed>n*.18 || changed<9)return [];
    const result=[];
    for(let q=0;q<length;q++) {
      const p=pixels[q];
      if (!mask[p]) continue;
      queue[0]=p;
      mask[p]=0;
      let count=1,left=w,right=0,top=h,bottom=0,sx=0,sy=0,su=0,sv=0,light=0;
      for(let j=0;j<count;j++) {
        const a=queue[j],k=4*a,x=a%w,y=(a/w)|0;
        const u=d[k]-d[k+1],v=d[k+2]-d[k+1];
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        sx+=x+.5;sy+=y+.5;su+=u;sv+=v;light+=d[k+1];
        for(let dir=0;dir<4;dir++) {
          if ((dir===0 && !x) || (dir===1 && x===w-1)) continue;
          const b=dir===0?a-1:dir===1?a+1:dir===2?a-w:a+w;
          if (!mask[b]) continue;
          const l=4*b;
          if (Math.abs(d[l]-d[l+1]-u)+Math.abs(d[l+2]-d[l+1]-v)>75 || Math.abs(d[l+1]-d[k+1])>90) continue;
          queue[count++]=b;
          mask[b]=0;
        }
      }
      const width=right-left+1,height=bottom-top+1,shape=ratio(width,height),fill=count/(width*height);
      if(count<Math.max(9,.00015*n)||count>n*.055||shape>3.2||fill<.37||
          left===0||right===w-1) continue;
      result.push({x:sx/count,y:sy/count,r:Math.sqrt(count/Math.PI),t,light:light/count,u:su/count,v:sv/count,shape,fill});
    }
    return result.length<=20?result:[];
  }

  // Prediction only ranks observed matches. Losing a detection always
  // ends that track and a later detection must start a new one.
  function follow(groups,scale,out) {
    let paths=[];
    for(const group of groups) {
      const edges=[];
      for(const path of paths) {
        const a=path.at(-1),prev=path.at(-2);
        for(const b of group) {
          const dt=b.t-a.t,size=ratio(a.r,b.r),hue=color(a,b),step=dist(a,b);
          const light=Math.abs(a.light-b.light);
          if (dt>.2||step>Math.min(scale*Math.min(.25,dt*4),a.r*7+8)||size>1.8||hue>85||light>88)continue;
          const dx=prev?(a.x-prev.x)*dt/(a.t-prev.t):0,dy=prev?(a.y-prev.y)*dt/(a.t-prev.t):0;
          const err=Math.hypot(b.x-a.x-dx,b.y-a.y-dy);
          const cost=err/(a.r+Math.hypot(dx,dy)+.05*scale)+2*(size-1)+hue/65+light/80;
          edges.push({path,b,cost});
        }
      }
      edges.sort((a,b)=>a.cost-b.cost);
      const used=new Set(),linked=new Set(),next=[];
      for(const {path,b} of edges) {
        if(used.has(b)||linked.has(path)) continue;
        linked.add(path);used.add(b);path.push(b);next.push(path);
      }
      for(const path of paths) if(!linked.has(path)) finish(path,scale,out);
      for(const b of group) if(!used.has(b)) next.push([b]);
      paths=next;
    }
    for(const path of paths)finish(path,scale,out);
  }

  function finish(path,scale,out){
    if(path.length<4)return;
    let start=0,end=path.length-1;
    const rest=(a,b)=>dist(a,b)<Math.max(.65,.13*a.r);
    // Quantization noise can move an otherwise stationary silhouette by a
    // fraction of its radius. Check a group of samples before a fast release.
    for(let i=5;i+3<=end;i++){
      const p=path[i];
      if(path[i+1].y-p.y<.5*p.r || path[i+2].y-path[i+1].y<.4*p.r ||
          path[i+3].y-p.y<2*p.r || Math.abs(path[i+3].x-p.x)>p.r)continue;
      if(rest(path[i-1],p)&&path.slice(0,i).every(q=>dist(q,p)<.52*p.r)){
        start=i;
        break;
      }
    }
    while(start<end && rest(path[start],path[start+1]))start++;
    while(start<end && rest(path[end],path[end-1]))end--;
    if(end-start<3)return;
    // End a steep descent at a reversal or abrupt lateral deflection.
    const origin=path[start];
    for(let i=start+3;i<end;i++) {
      const a=path[i],b=path[i+1],dx=a.x-origin.x,dy=a.y-origin.y;
      if(dy<2*origin.r || Math.abs(dx)>.2*dy)continue;
      const lateral=Math.abs((b.x-a.x)-dx*(b.y-a.y)/dy);
      if(b.y<a.y-.15*a.r || lateral>Math.max(.5*a.r,2)) {
        end=i;
        break;
      }
    }
    // Preserve the release observation for abrupt drops from rest.
    if(start>0 && path[start+1].y-origin.y>.65*origin.r &&
        path[start+2].y-path[start+1].y>.4*origin.r && path[end].y-origin.y>2*origin.r &&
        Math.abs(path[end].x-origin.x)<origin.r && rest(path[start-1],origin))start--;
    const points=path.slice(start,end+1);
    let far=origin;
    let travel=0,extent=0,radius=0,quality=0,longest=0,moves=0,largest=0,smallest=Infinity;
    for(let i=0;i<points.length;i++){
      const a=points[i];
      if(i) {
        const step=dist(a,points[i-1]);
        travel+=step;
        longest=Math.max(longest,step);
        if(step>Math.max(.7,.15*a.r))moves++;
      }
      largest=Math.max(largest,a.r);
      smallest=Math.min(smallest,a.r);
      const displacement=dist(a,origin);
      if(displacement>extent) {extent=displacement;far=a;}
      radius+=a.r;
      quality+=a.fill/Math.sqrt(a.shape);
    }
    radius/=points.length;
    if (radius<2.7 || largest>2*smallest || extent<Math.max(.1*scale,2.25*radius) ||
        moves<3 || travel>2.55*extent || longest>.61*travel || quality/points.length<.4)return;
    // Prefer tracks with little side-to-side jumping. Project onto the
    // line to the farthest point, so a rebound retains its full travel.
    const ex=(far.x-origin.x)/extent,ey=(far.y-origin.y)/extent;
    let residual=0;
    for (let j=1;j<points.length;j++) {
      const a=points[j-1],b=points[j];
      residual+=Math.abs((b.x-a.x)*ey-(b.y-a.y)*ex);
    }
    if(residual>.42*travel)return;
    const score=quality/points.length*Math.sqrt(extent/scale*points.length)/(1+4*residual/travel);
    out.push({points:points.map(({t,x,y,r})=>({t,x,y,r})),score});
  }

  globalThis.shortTracks=function(frames){
    if (!Array.isArray(frames) || frames.length<4) return [];
    const {width:w,height:h}=frames[0]||{},n=w*h;
    if (!Number.isInteger(w) || !Number.isInteger(h) || Math.min(w,h)<24 || n>1e6) return [];
    for(let i=0;i<frames.length;i++){
      const f=frames[i];
      if (!f || f.width!==w || f.height!==h || f.data?.length!==4*n ||
          !Number.isFinite(f.t) || (i && f.t<=frames[i-1].t)) return [];
    }
    const workspace={
      mask:new Uint8Array(n),flags:new Uint8Array(n),
      pixels:new Int32Array(n),queue:new Int32Array(n)
    };
    const passes=[[],[],[],[]],out=[];
    for(const f of frames){
      const count=foreground(f,frames[0].data,frames.at(-1).data,workspace.pixels,workspace.flags);
      // A distributed change makes the endpoint references unreliable.
      if(count<0)return [];
      for(let p=0;p<passes.length;p++)passes[p].push(blobs(f,count,1<<p,workspace));
    }
    for(const groups of passes)follow(groups,Math.max(w,h),out);
    // The same object often survives several colour thresholds.
    const selected=[];
    for(const track of out.sort((a,b)=>b.score-a.score)){
      const key=track.points[Math.floor(track.points.length/2)];
      if(!selected.some(a=>a.points.some(p=>p.t===key.t && dist(p,key)<Math.max(p.r,key.r)))) selected.push(track);
    }
    return selected;
  };
})();
