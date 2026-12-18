// if(model.kind==='descent'&&['reversal','settled'].includes(model.parameters.profile)&&points.length>=6)
//   photo=prepareRephoto(frames,scaledPoints); // match preparePhoto sampling (include brief tracks)
(() => {
  'use strict';
  const clamp=x=>Math.max(0,Math.min(1,x));
  const median=a=>a.slice().sort((a,b)=>a-b)[a.length>>1];
  const image=f=>f.canvas.getContext('2d').getImageData(0,0,f.canvas.width,f.canvas.height);
  function surface(w,h){
    const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d');
  }
  // Fit one hue from the interiors of the observed objects. The reference
  // is independent of brightness, camera position and the gallery labels.
  function hue(views){
    const color=[0,1,2].map(c=>median(views.map(({p,img})=>{
      const samples=[];
      for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
        const x=Math.floor(p.x+i*.12*p.r),y=Math.floor(p.y+j*.12*p.r);
        if(x>=0&&y>=0&&x<img.width&&y<img.height)samples.push(img.data[4*(y*img.width+x)+c]);
      }
      return median(samples);
    })));
    const avg=color.reduce((a,b)=>a+b)/3;
    const v=color.map(c=>c-avg),len=Math.hypot(...v);
    if(len<22)return null;
    return (d,i)=>{
      const a=d[i],b=d[i+1],c=d[i+2],m=(a+b+c)/3;
      const dot=(v[0]*a+v[1]*b+v[2]*c)/len;
      return dot>Math.max(11,len*.30)&&dot*dot>.68*((a-m)**2+(b-m)**2+(c-m)**2);
    };
  }
  const directions=Array.from({length:64},(_,i)=>[Math.cos(i*Math.PI/32),Math.sin(i*Math.PI/32)]);
  function fit(view,radius,test){
    const {p,img:{width:w,height:h,data}}=view;
    const mask=new Uint8Array(w*h);
    for(let y=Math.max(0,Math.floor(p.y-2.3*radius));y<Math.min(h,p.y+2.4*radius);y++){
      for(let x=Math.max(0,Math.floor(p.x-2*radius));x<Math.min(w,p.x+2*radius);x++){
        const i=y*w+x;mask[i]=+test(data,i*4);
      }
    }
    function score(x,y,r){
      let sum=0,n=0,edge=0;
      for(const [u,v] of directions){
        if(y+1.20*r*v<0||y+1.20*r*v>=h)continue;
        const at=f=>mask[Math.floor(y+v*f*r)*w+Math.floor(x+u*f*r)];
        const left=at(.93),right=at(1.07);
        sum+=at(.70)+left+at(.98)-at(1.02)-right-at(1.19);
        edge+=left&&!right?1:0;n++;
      }
      if(n<30)return null;
      return {x,y,r,t:p.t,edge:edge/n,quality:sum/(3*n)-.15*Math.abs(1-r/radius)};
    }
    let best=null;
    for(const step of [.10,.033,.011]){
      const init=best||{...p,r:radius},count=best?3:4;
      for(let i=-count;i<=count;i++)for(let j=-count;j<=count;j++)for(let k=-count;k<=count;k++){
        const candidate=score(init.x+radius*step*i,init.y+radius*step*j,init.r+radius*step*k);
        if(candidate&&(!best||candidate.quality>best.quality))best=candidate;
      }
    }
    if(!best)return null;
    // A square can score well on the axial rays. Check protruding corners.
    let corners=0,total=0;
    for(const [u,v] of directions){
      if(Math.min(Math.abs(u),Math.abs(v))<.55)continue;
      const x=Math.floor(best.x+1.13*best.r*u),y=Math.floor(best.y+1.13*best.r*v);
      if(y<0||y>=h)continue;
      corners+=mask[y*w+x];total++;
    }
    best.corners=corners/total;
    return best;
  }
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function stationary(views,w,h,r){
    const base=views[0];
    for(const {o,img:{data}} of views.slice(1)){
      let strong=0,changed=0;
      for(let y=1;y<h;y+=4)for(let x=1;x<w;x+=4){
        const i=4*(y*w+x);
        if(Math.abs(x-o.x)<1.45*r&&Math.abs(y-o.y)<1.7*r||
           Math.abs(x-base.o.x)<1.45*r&&Math.abs(y-base.o.y)<1.7*r)continue;
        let delta=0;
        for(let c=0;c<3;c++)delta=Math.max(delta,Math.abs(data[i+c]-base.img.data[i+c]));
        if(delta>26)changed+=16;
        if(delta>55)strong+=16;
      }
      if(changed>.018*w*h||strong>.42*r*r)return false;
    }
    return true;
  }
  function sprite({img,o}){
    const a=Math.ceil(o.r*1.06),g=surface(2*a,2*a),cut=g.createImageData(2*a,2*a);
    const x0=Math.round(o.x)-a,y0=Math.round(o.y)-a;
    for(let v=0;v<2*a;v++)for(let u=0;u<2*a;u++){
      const x=x0+u,y=y0+v;
      if(x<0||x>=img.width||y<0||y>=img.height)continue;
      const alpha=clamp((o.r-Math.hypot(x+.5-o.x,y+.5-o.y))/(o.r*.035));
      const n=4*(v*2*a+u),i=4*(y*img.width+x);
      for(let c=0;c<3;c++)cut.data[n+c]=img.data[i+c];
      cut.data[n+3]=alpha*255;
    }
    g.putImageData(cut,0,0);
    return {canvas:g.canvas,x:o.x-x0,y:o.y-y0,r:o.r};
  }
  // Recover only the environment *outside* each measured ball footprint.
  // As the simulated ball descends, switch in the recorded lower scene,
  // including any visible reflection and the actual contact shadow.
  function surroundings({o,img},r,contact){
    const radius=contact?2.7*r:1.45*r;
    const left=Math.max(0,Math.floor(o.x-radius)),top=Math.floor(o.y);
    const width=Math.min(img.width-left,Math.ceil(2*radius)),height=Math.min(img.height-top,Math.ceil(radius*2));
    const g=surface(width,height),patch=g.createImageData(width,height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const dx=left+x-o.x,dy=top+y-o.y,d=Math.hypot(dx,dy);
      const coverage=clamp((d-o.r*1.045)/(.055*r))*clamp((radius-d)/(.35*r))*clamp(dy/(.3*r));
      if(!coverage)continue;
      const i=4*((top+y)*img.width+left+x),j=4*(y*width+x);
      for(let c=0;c<3;c++)patch.data[j+c]=img.data[i+c];
      patch.data[j+3]=255*coverage;
    }
    g.putImageData(patch,0,0);
    return {canvas:g.canvas,left,top,y:o.y};
  }
  function prepare(frames,points){
    if(!Array.isArray(frames)||!Array.isArray(points)||frames.length<6||frames.length>20)return null;
    const {width:w,height:h}=frames[0]?.canvas||{};
    if(!(Number.isInteger(w)&&Number.isInteger(h)&&w>=80&&h>=80&&w*h*frames.length<=16e6))return null;
    const ordered=(a,i,list)=>Number.isFinite(a?.t)&&(!i||a.t>list[i-1].t);
    if(!frames.every(ordered)||!points.every(ordered))return null;
    const map=new Map(points.map(p=>[p.t,p]));
    const views=[];
    for(const f of frames){
      const p=map.get(f.t);
      if(!p||!(p.x>0&&p.y>=0&&p.x<w&&p.y<h&&p.r>0&&Number.isFinite(p.r))||
        f.canvas?.width!==w||f.canvas.height!==h||typeof f.canvas.getContext!=='function')return null;
      views.push({p,img:image(f)});
    }
    const test=hue(views),initial=median(views.map(v=>v.p.r));
    if(!test||initial<10||initial>Math.min(w,h)*.22||views.some(({p})=>p.x<2*initial||w-p.x<2*initial))return null;
    for(const v of views){
      const o=v.o=fit(v,initial,test);
      if(!o||o.edge<.40||o.quality<.45||dist(o,v.p)>.6*initial)return null;
    }
    // A clipped entry can include the release fixture and overestimate the
    // radius. Drop only that first texture sample, retaining the measured
    // trajectory and all checks on the remaining whole views.
    const first=views[0].o,typical=median(views.map(v=>v.o.r));
    if(views.length>6&&first.y<first.r&&first.r>1.23*typical)views.shift();
    const r=median(views.map(v=>v.o.r)),center=median(views.map(v=>v.o.x));
    if(median(views.map(v=>v.o.corners))>.48)return null;
    if(median(views.map(v=>v.o.edge))<.68||views.some(({o})=>Math.abs(o.x-center)>.38*r||Math.abs(o.r-r)>.23*r))return null;
    if(!stationary(views,w,h,r))return null;
    const sorted=views.slice().sort((a,b)=>a.o.y-b.o.y);
    const high=sorted[0],low=sorted.at(-1),span=low.o.y-high.o.y;
    if(span<1.42*r||low.o.y+r>h||Math.abs(low.o.x-high.o.x)>.40*r)return null;
    const whole=views.filter(({o})=>o.y>=.96*o.r&&o.y+o.r<h&&o.edge>.60&&Math.abs(o.r-r)<.12*r);
    if(whole.length<2)return null;
    const source=whole.slice().sort((a,b)=>b.o.quality-a.o.quality)[0];
    // A short excursion can leave a lens-shaped area always occluded.
    // Only use these plates for motion inside the measured vertical corridor.
    const plate=surface(w,h),clean=plate.createImageData(w,h);
    let hidden=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const a=Math.hypot(x-high.o.x,y-high.o.y)-high.o.r;
      const b=Math.hypot(x-low.o.x,y-low.o.y)-low.o.r;
      const blend=clamp(.5+(a-b)/(.10*r));
      if(Math.max(a,b)<0)hidden++;
      const i=4*(y*w+x);
      for(let c=0;c<3;c++)clean.data[i+c]=high.img.data[i+c]*blend+low.img.data[i+c]*(1-blend);
      clean.data[i+3]=255;
    }
    if(hidden>.65*r*r)return null;
    plate.putImageData(clean,0,0);
    const tile=sprite(source);
    const environment=[];
    let previous=high.o.y;
    for(const v of sorted){
      if(v!==low&&(v.o.y-previous<.22*r||low.o.y-v.o.y<.34*r||v.o.edge<.6))continue;
      environment.push(surroundings(v,r,v===low));
      previous=v.o.y;
    }
    let released=false;
    return {
      points:views.map(({o:{x,y,r,t}})=>({x,y,r,t})),
      draw(ctx,t,pose){
        if(released||!Number.isFinite(t+pose?.x+pose?.y))return;
        ctx.save();ctx.drawImage(plate.canvas,0,0);
        for(const layer of environment){
          ctx.globalAlpha=clamp(1+(pose.y-layer.y)/(.48*r));
          if(ctx.globalAlpha>0)ctx.drawImage(layer.canvas,layer.left,layer.top);
        }
        ctx.globalAlpha=1;
        const s=r/tile.r;
        ctx.drawImage(tile.canvas,pose.x-tile.x*s,pose.y-tile.y*s,tile.canvas.width*s,tile.canvas.height*s);
        ctx.restore();
      },
      release(){released=true;for(const c of [plate.canvas,...environment.map(e=>e.canvas),tile.canvas])c.width=c.height=1}
    };
  }
  globalThis.prepareRephoto=function prepareRephoto(frames,points){
    try{return prepare(frames,points)}catch(e){if(['SecurityError','InvalidStateError'].includes(e.name))return null;throw e}
  };
})();
