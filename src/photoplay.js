// A fixed camera, one round subject, and two disjoint views of the surface.
// The returned renderer owns only the clean plate and cropped sprite layers.
(() => {
  'use strict';
  const clamp=x=>Math.min(1,Math.max(0,x));
  function smooth(x) { x=clamp(x); return x*x*(3-2*x); }
  function surface(w,h) {
    const c=document.createElement('canvas');
    c.width=w; c.height=h;
    return c.getContext('2d');
  }
  const median=a=>a.slice().sort((a,b)=>a-b)[a.length>>1];
  function sample(points,t) {
    let j=1;
    while(j<points.length-1 && points[j].t<t) j++;
    const a=points[j-1],b=points[j],f=clamp((t-a.t)/(b.t-a.t));
    return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,r:a.r+(b.r-a.r)*f,t};
  }
  function pixels(frame) {
    const c=frame.canvas;
    const g=c.getContext('2d');
    if(!g)throw new DOMException('Unable to read source canvas','InvalidStateError');
    return g.getImageData(0,0,c.width,c.height);
  }

  // Prefer a chromatic difference when present. Ordinary cast shadows can
  // change brightness more than the ball itself does against a light floor.
  function measure(d,b,w,h,p,r) {
    const left=Math.max(0,Math.floor(p.x-4.5*r)),top=Math.max(0,Math.floor(p.y-4.5*r));
    const width=Math.min(w,Math.ceil(p.x+4.5*r))-left;
    const height=Math.min(h,Math.ceil(p.y+4.5*r))-top;
    const delta=new Uint8Array(width*height),chroma=new Uint16Array(width*height);
    const hist=new Uint32Array(511),lum=new Uint32Array(256);
    for(let j=0;j<height;j++)for(let i=0;i<width;i++) {
      const k=4*((j+top)*w+i+left),u=j*width+i;
      const a=d[k]-b[k],g=d[k+1]-b[k+1],c=d[k+2]-b[k+2];
      const high=Math.max(a,g,c),low=Math.min(a,g,c);
      chroma[u]=high-low;
      delta[u]=Math.max(high,-low);
      hist[chroma[u]]++; lum[delta[u]]++;
    }
    function peak(counts) {
      let n=0;
      for(let i=counts.length-1;i>0;i--)if((n+=counts[i])>.53*r*r)return i;
      return 0;
    }
    const colour=peak(hist),level=peak(lum);
    if(level<24 && colour<35)return null;
    const useColour=colour>Math.max(29,.35*level);
    const signal=useColour?chroma:delta,cut=useColour?Math.max(19,colour*.46):Math.max(18,level*.44);
    let x=0,y=0,count=0;
    for(let j=0;j<height;j++)for(let i=0;i<width;i++) {
      if(signal[j*width+i]<cut)continue;
      x+=i+.5;y+=j+.5;count++;
    }
    if(!count)return null;
    x/=count;y/=count;
    const radius=Math.sqrt(count/Math.PI);
    let outside=0,inside=0,xx=0,xy=0,yy=0;
    for(let j=0;j<height;j++)for(let i=0;i<width;i++) {
      if(signal[j*width+i]<cut)continue;
      const dx=i+.5-x,dy=j+.5-y,q=(dx*dx+dy*dy)/(radius*radius);
      xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;
      if(q>1.08**2)outside++;
      if(q<.78**2)inside++;
    }
    const eccentricity=Math.hypot(xx-yy,2*xy)/(xx+yy);
    x+=left; y+=top;
    if(radius<.56*r||radius>1.85*r||Math.hypot(x-p.x,y-p.y)>2.65*r||
       Math.min(x,w-x,y,h-y)<1.1*radius || inside/count<.55 ||
       outside/count>.14 || eccentricity>.37)return null;
    return {x,y,r:radius,t:p.t,error:outside/count+eccentricity/12,cut,useColour};
  }

  function makeSprite(d,b,w,h,o) {
    const {x,y,r}=o,side=Math.ceil(1.44*r),g=surface(2*side,2*side);
    const tile=g.createImageData(2*side,2*side);
    const l=Math.floor(x)-side,u=Math.floor(y)-side;
    for(let j=0;j<2*side;j++)for(let i=0;i<2*side;i++) {
      const X=l+i,Y=u+j;
      if(X<0||X>=w||Y<0||Y>=h)continue;
      const q=Math.hypot(X+.5-x,Y+.5-y)/r;
      if(q>=1.38)continue;
      const k=4*(Y*w+X),n=4*(j*side*2+i);
      const dr=d[k]-b[k],dg=d[k+1]-b[k+1],db=d[k+2]-b[k+2];
      const hi=Math.max(dr,dg,db),lo=Math.min(dr,dg,db);
      const signal=o.useColour?hi-lo:Math.max(hi,-lo);
      const coverage=clamp((signal/o.cut-.19)/1.62);
      const alpha=Math.max(smooth((.97-q)/.24),coverage*smooth((1.38-q)/.31));
      if(!alpha)continue;
      // Undo partial coverage of the old background at the soft rim.
      for(let c=0;c<3;c++)tile.data[n+c]=b[k+c]+(d[k+c]-b[k+c])/Math.max(.42,alpha);
      tile.data[n+3]=alpha*255;
    }
    g.putImageData(tile,0,0);
    return {canvas:g.canvas,x:x-l,y:y-u};
  }

  // Keep only attenuated light, never RGB texture, in the shadow layer.
  function makeShadow(d,b,w,h,o) {
    const {x,y,r}=o,a=Math.ceil(3.8*r),z=Math.ceil(1.6*r);
    const g=surface(2*a,2*z),tile=g.createImageData(2*a,2*z);
    const l=Math.floor(x)-a,u=Math.floor(y)-z;
    for(let j=0;j<2*z;j++)for(let i=0;i<2*a;i++) {
      const X=l+i,Y=u+j;
      if(X<0||X>=w||Y<0||Y>=h)continue;
      const dx=(X+.5-x)/r,dy=(Y+.5-y)/r,q=Math.hypot(dx,dy);
      const k=4*(Y*w+X),n=4*(j*a*2+i);
      const bright=b[k]+2*b[k+1]+b[k+2];
      const dark=d[k]+2*d[k+1]+d[k+2];
      const attenuation=clamp((bright-dark-10)/Math.max(140,bright));
      const edge=smooth((3.75-q)/.82)*smooth((1.55-Math.abs(dy))/.35);
      const weight=smooth((dy+.34)/.48)*smooth((q-.93)/.26);
      tile.data[n+3]=255*Math.min(.46,attenuation)*edge*weight;
    }
    g.putImageData(tile,0,0);
    return {canvas:g.canvas,x:x-l,y:y-u};
  }

  function renderer(plate,observations,sprite,source,shadows) {
    const clean=surface(plate.width,plate.height);
    clean.putImageData(plate,0,0);
    const r=median(observations.map(o=>o.r));
    const floor=Math.max(...observations.map(o=>o.y));
    const roll=floor-Math.min(...observations.map(o=>o.y))<1.25*r;
    let released=false;
    return {
      points:observations.map(({t,x,y,r})=>({t,x,y,r})),
      draw(ctx,t,pose) {
        if(released||!Number.isFinite(t+pose?.x+pose?.y))return;
        const {x,y}=pose;
        ctx.save();
        ctx.drawImage(clean.canvas,0,0);
        const base=sample(observations,t);
        const lift=Math.max(0,(roll?base.y:floor)-y);
        const strength=Math.exp(-lift/(r*1.8));
        if(strength>.02) {
          let j=1;
          while(j<observations.length-1&&observations[j].t<t)j++;
          const a=observations[j-1],b=observations[j],f=clamp((t-a.t)/(b.t-a.t));
          ctx.save();ctx.translate(x,y+lift);
          for(const i of [j-1,j]) {
            const layer=shadows[i],s=r/observations[i].r;
            ctx.globalAlpha=strength*(i===j?f:1-f);
            ctx.drawImage(layer.canvas,-layer.x*s,-layer.y*s,layer.canvas.width*s,layer.canvas.height*s);
          }
          ctx.globalAlpha=strength;
          ctx.translate(0,.96*r);ctx.scale(r,.23*r);
          const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
          gradient.addColorStop(0,'rgba(0,0,0,.30)');
          gradient.addColorStop(1,'rgba(0,0,0,0)');
          ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);
          ctx.restore();
        }
        const scale=r/source.r;
        ctx.drawImage(sprite.canvas,x-sprite.x*scale,y-sprite.y*scale,
          sprite.canvas.width*scale,sprite.canvas.height*scale);
        ctx.restore();
      },
      release() {
        if(released)return;
        released=true;
        for(const layer of [clean,sprite,...shadows])layer.canvas.width=layer.canvas.height=1;
      }
    };
  }

  function prepare(frames,points) {
    if(!Array.isArray(frames)||!Array.isArray(points)||frames.length<4||points.length<2)return null;
    const w=frames[0]?.canvas?.width,h=frames[0]?.canvas?.height;
    const ordered=(a,i,list)=>Number.isFinite(a?.t)&&(!i||a.t>list[i-1].t);
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0||!frames.every(ordered)||!points.every(ordered)||
       frames.some(f=>f.canvas?.width!==w||f.canvas?.height!==h||typeof f.canvas.getContext!=='function')||
       points.some(p=>!(p.x>=0&&p.x<w&&p.y>=0&&p.y<h&&p.r>0&&Number.isFinite(p.x+p.y+p.r))))return null;
    const poses=frames.map(f=>sample(points,f.t));
    const r=median(poses.map(p=>p.r));
    if(r<6||r>Math.min(w,h)/6)return null;

    // Never vote with an unmasked temporal median. A resting ball can occupy
    // one location in most frames. Patch that entire footprint from a view
    // where the ball and its shadow are demonstrably far away.
    let first=0,last=0,span=0;
    for(let i=0;i<poses.length;i++)for(let j=i+1;j<poses.length;j++) {
      const a=poses[i],b=poses[j],sep=Math.hypot(a.x-b.x,a.y-b.y);
      if(sep>span){span=sep;first=i;last=j}
    }
    if(span<7*r)return null;
    const plate=pixels(frames[first]),bg=plate.data,other=pixels(frames[last]).data;
    const a=poses[first],extent=Math.min(span*.55,7*r);
    for(let y=Math.max(0,Math.floor(a.y-extent));y<Math.min(h,a.y+extent);y++)
      for(let x=Math.max(0,Math.floor(a.x-extent));x<Math.min(w,a.x+extent);x++) {
        const f=smooth((extent-Math.hypot(x+.5-a.x,y+.5-a.y))/(extent*.18));
        for(let k=4*(y*w+x),c=k;c<k+3;c++)bg[c]+=(other[c]-bg[c])*f;
      }
    const observations=[],shadows=[];
    for(let i=0;i<frames.length;i++){
      const d=pixels(frames[i]).data;
      const o=measure(d,bg,w,h,poses[i],r);
      if(!o)return null;
      let severe=0,weak=0,near=0,area=Math.PI*o.r*o.r;
      for(let y=0;y<h;y+=3)for(let x=0;x<w;x+=3) {
        const k=4*(y*w+x),a=d[k]-bg[k],g=d[k+1]-bg[k+1],b=d[k+2]-bg[k+2];
        const hi=Math.max(a,g,b),lo=Math.min(a,g,b),strength=Math.max(hi,-lo);
        if(strength<16)continue;
        const q=((x-o.x)**2+(y-o.y)**2)/(o.r*o.r);
        if(q<1.55**2)continue;
        if(q<4**2) {
          if(hi>16||lo< -90||hi-lo>30)near+=9;
        } else {
          if(strength>=38)severe+=9;
          weak+=9;
        }
      }
      if(severe>Math.max(18,.05*area)||weak>Math.max(90,.38*area)||near>.11*area)return null;
      shadows.push(makeShadow(d,bg,w,h,o));
      observations.push(o);
    }
    // Both measured footprints must lie entirely on their own side of
    // the feathered seam, even when a tracker followed the cast shadow.
    const distance=o=>Math.hypot(o.x-a.x,o.y-a.y);
    if(distance(observations[first])+2.35*observations[first].r>extent*.82 ||
       distance(observations[last])-2.35*observations[last].r<extent)return null;
    const radii=observations.map(o=>o.r);
    if(Math.max(...radii)>Math.min(...radii)*1.47)return null;
    const candidates=observations.filter(o=>o.error<.031);
    if(candidates.length<Math.ceil(.15*observations.length))return null;
    const best=candidates.sort((a,b)=>a.error-b.error)[0];
    const source=pixels(frames[observations.indexOf(best)]).data;
    return renderer(plate,observations,makeSprite(source,bg,w,h,best),best,shadows);
  }
  globalThis.preparePhoto=function preparePhoto(frames,points) {
    try{return prepare(frames,points)}catch(error){if(['SecurityError','InvalidStateError'].includes(error.name))return null;throw error}
  };
})();
