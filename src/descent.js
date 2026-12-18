// Vertical motion in a stationary shot, including irregular silhouettes.
// The evidence is spatial. Only observations at input timestamps are returned.
(()=>{
  'use strict';
  // Bound the contribution from any pixel, including specular highlights.
  const diff=(a,b,k)=>Math.min(1,Math.max(0,(Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2])-23)/42));

  function profile(frames,i,scratch) {
    const {width:w,height:h,data:d,t}=frames[i];
    const prev=frames[Math.max(0,i-1)].data,next=frames[Math.min(i+1,frames.length-1)].data;
    // Pool changes horizontally. A narrow gap can be a reflection or a
    // quiet stripe within a moving object. Choose the strongest band.
    const {col,lo,hi}=scratch;
    col.fill(0);
    for(let p=0;p<w*h;p++) {
      const a=diff(d,prev,p*4),b=diff(d,next,p*4);
      col[p%w]+=Math.max(a,b);
    }
    let total=0,mass=0,moment=0,end=0,start=0,best=0,x=0,span=0;
    for(let j=0;j<=w;j++) {
      if(col[j]>h*.015) {
        if(!mass)start=j;
        mass+=col[j];moment+=(j+.5)*col[j];end=j;
        total+=col[j];
      }
      if(mass && (j-end>3||j===w)) {
        if(mass>best) { best=mass;x=moment/mass;span=end-start+1; }
        mass=moment=0;
      }
    }
    if(best<w*h*.002 || total>w*h*.25 || best<.42*total || span>.56*w)return null;
    const mid=Math.floor(x),half=Math.max(3,Math.min(Math.round(span*.3),Math.round(w*.028)));
    if(mid-half<0 || mid+half>=w)return null;
    lo.fill(0);hi.fill(0);
    const width=2*half+1;
    // In the centre of that band, build two vertical profiles. The minimum
    // favours material visible now and absent on either side. The maximum
    // also covers a release from rest, a repeated frame or a landing.
    let strong=0,weak=0;
    let run=0,runY=0,runN=0,last=null,support=0,merit=0;
    for(let y=0;y<h;y++){
      let r=0,g=0,b=0;
      for(let j=mid-half;j<=mid+half;j++){
        const k=(y*w+j)*4,a=diff(d,prev,k),c=diff(d,next,k);
        lo[y]+=Math.min(a,c)/width;
        hi[y]+=Math.max(a,c)/width;
        r+=d[k]/width;g+=d[k+1]/width;b+=d[k+2]/width;
      }
      strong+=lo[y];weak+=hi[y];
      // Also measure a continuous dark, bright or saturated surface.
      // This separates a solid body from a moving handle or reflection.
      const sat=Math.max(r,g,b)-Math.min(r,g,b);
      if(Math.max(r,g,b)<70 || sat>38 || Math.min(r,g,b)>198){
        if(last && (last.sat>40)===(sat>40) && Math.abs(last.r-r)+Math.abs(last.g-g)+Math.abs(last.b-b)<55)run++;
        else {run=1;support=0;}
        support+=hi[y];
        const score=Math.sqrt(run)*Math.min(support,run*.25)*(sat>40 && run>h*.14?6:1);
        if(score>merit && run<Math.min(h*.52,span*6) && support>=run*.04){
          merit=score;runN=run;runY=y+1-run*.5;
        }
        last={r,g,b,sat};
      }else last=null;
    }
    function bounds(row,sum) {
      // Exclude the outer tenth of the motion weight on each side.
      let mass=0,top=0,bottom=h;
      for(let y=0;y<h;y++) {
        mass+=row[y];
        if(mass<sum*.1)top=y;
        if(mass<sum*.9)bottom=y;
      }
      return {y:(bottom+top+2)/2,r:(bottom-top)/2};
    }
    const a=bounds(hi,weak),b=bounds(lo,strong);
    if(weak<1)return null;
    const dispersed=b.r>.18*h && b.r>.75*a.r && Math.abs(a.y-b.y)>.12*h;
    const p=strong>Math.max(3,.09*weak) && b.r<=1.25*a.r && b.r<.24*h && !dispersed ? b : a;

    // Neighbour differences alone can place a centre on an empty frame.
    // Require evidence in the present image against the endpoint references.
    function visible(y,radius){
      const top=Math.max(0,Math.floor(y-radius)),bottom=Math.min(h,Math.ceil(y+radius));
      const first=frames[0].data,last=frames.at(-1).data;
      let evidence=0;
      for(let v=top;v<bottom;v++) for(let u=mid-half;u<=mid+half;u++){
        const k=(v*w+u)*4;
        evidence+=Math.max(diff(d,first,k),diff(d,last,k));
      }
      return evidence>(bottom-top)*width*.075;
    }
    if(runN && !visible(runY,runN/2))runN=0;
    return {t,x,y:p.y,r:p.r,mass:best,span,runN,runY,visible:visible(p.y,p.r)};
  }

  // Search contiguous descents. Limit sideways drift and upward jitter,
  // but keep an observed pause on impact for playback.
  function find(points,w,h,uniform,out) {
    for(let start=0;start+3<points.length;start++){
      const a=points[start];
      if(!a)continue;
      let extent=0,side=0,up=0,moves=0,minR=a.r,maxR=a.r,settled=0,peak=a.mass;
      if(uniform && points[start+1] && points[start+1].r>a.r*1.75)continue;
      for(let j=start+1;j<points.length;j++){
        const b=points[j],p=points[j-1];
        if(!b || b.t-p.t>.2 || Math.abs(b.x-a.x)>.055*w || Math.abs(b.x-p.x)>.045*w ||
          Math.abs(b.y-p.y)>h*.35)break;
        const step=b.y-p.y;
        if(step<0)up-=step;
        if(step>h*.005)moves++;
        if(step<h*.006 && extent>.14*h)settled++;else settled=0;
        if(settled>4)break;
        peak=Math.max(peak,b.mass);
        side+=Math.abs(b.x-p.x);
        minR=Math.min(minR,b.r);maxR=Math.max(maxR,b.r);
        extent=Math.max(extent,b.y-a.y);
        if(up>.25*extent+3 || maxR>4.5*minR)break;
        const tooWeak=peak<.009*w*h && (j-start<9 || maxR>1.4*minR);
        if(j-start<3 || tooWeak || extent<.77*maxR || extent<h*.14 ||
           moves<2 || side>.65*extent || b.y<a.y+.84*extent)continue;
        const score=extent/h*Math.pow(j-start+1,.3)*Math.min(1,peak/(.025*w*h))/(1+side/extent+up/extent)*(uniform?1.2:1);
        out.push({start,end:j,score,points,uniform});
      }
    }
  }

  globalThis.descentTracks=function descentTracks(frames) {
    if(!Array.isArray(frames) || frames.length<4)return [];
    const {width:w,height:h}=frames[0]||{};
    if(!Number.isInteger(w) || !Number.isInteger(h) || Math.min(w,h)<24 || w*h>1e6)return [];
    for(let i=0;i<frames.length;i++){
      const f=frames[i];
      if(!f || f.width!==w || f.height!==h || f.data?.length!==4*w*h ||
        !Number.isFinite(f.t) || (i && f.t<=frames[i-1].t))return [];
    }
    const s={col:new Float32Array(w),lo:new Float32Array(h),hi:new Float32Array(h)};
    const points=frames.map((_,i)=>profile(frames,i,s));
    // Sustained widespread movement undermines the fixed-camera assumption.
    if(points.filter(p=>p && p.mass>.04*w*h && p.span>.24*w).length>frames.length*.4)return [];
    const solid=points.map(p=>p && p.runN>h*.115?{...p,y:p.runY,r:p.runN/2}:null);
    const out=[];
    find(points.map(p=>p?.visible?p:null),w,h,false,out);
    find(solid,w,h,true,out);
    const tracks=[];
    for(let {start,end,points,score,uniform} of out.sort((a,b)=>b.score-a.score)){
      if(tracks.some(t=>t.points[0].t<=frames[end].t && t.points.at(-1).t>=frames[start].t))continue;
      // Remove stationary padding around fast motion. Retain up to four
      // nearby observations after a clear stop, before later disturbance.
      const peakStep=Math.max(...points.slice(start+1,end+1).map((p,i)=>p.y-points[start+i].y));
      while(peakStep>.06*h && end-start>3 && Math.abs(points[start+1].y-points[start].y)<.025*h &&
            Math.abs(points[start+2].y-points[start].y)<.025*h)start++;
      if(peakStep>.08*h){
        for(let i=start+1;i<=end-4;i++){
          if(points[i].y-points[i-1].y<.5*peakStep)continue;
          if(points.slice(i+1,i+5).every(p=>Math.abs(p.y-points[i].y)<.35*peakStep)){
            end=i+4;break;
          }
        }
      }
      // Follow an upward return only with continuing appearance evidence.
      if(uniform) {
        const apex=points[end],extent=apex.y-points[start].y;
        let j=end;
        while(points[j+1] && points[j+1].t-points[j].t<=.2 && Math.abs(points[j+1].x-apex.x)<.04*w && points[j+1].y<=points[j].y+2 &&
         points[j+1].r>apex.r*.45 && points[j+1].r<apex.r*1.5 && Math.abs(points[j+1].y-points[j].y)<.25*h)j++;
        if(j-end>=2 && apex.y-points[j].y>.4*extent)end=j;
      }
      if(tracks.some(t=>t.points[0].t<=frames[end].t && t.points.at(-1).t>=frames[start].t))continue;
      tracks.push({points:points.slice(start,end+1).map(({x,y,t,r})=>({x,y,t,r})),score});
    }
    return tracks;
  };
})();
