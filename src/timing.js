// Locate sustained changes between image samples. This is a replay aid.
// Exposure changes and scene cuts are not reliable indicators of action.
(() => {
  'use strict';
  const median=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length*.5)];
  globalThis.motionTimeline=frames=>{
    if(!Array.isArray(frames)||frames.length<6)return null;
    const {width:w,height:h}=frames[0]||{};
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<16||h<16)return null;
    const values=[0];
    for(let i=0;i<frames.length;i++){
      const f=frames[i],p=frames[i-1];
      if(!f||f.data?.length!==4*w*h||f.width!==w||f.height!==h||
          !Number.isFinite(f.t)||(p&&p.t>=f.t))return null;
      if(i===0)continue;
      const tiles=new Float32Array(48);
      let active=0;
      for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
        const k=(y*w+x)*4;
        const a=f.data,b=p.data;
        const delta=(Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2]))/3;
        if(delta<19)continue;
        active++;
        tiles[Math.floor(y*6/h)*8+Math.floor(x*8/w)]+=Math.min(90,delta-18);
      }
      const floor=median(Array.from(tiles));
      const signal=tiles.reduce((sum,v)=>sum+Math.max(0,v-floor),0);
      values.push(active>w*h*.15?0:signal/(w*h));
    }
    const smooth=values.map((v,i)=>(v+(values[i-1]||0)*.6+(values[i+1]||0)*.6)/2.2);
    const peak=Math.max(...smooth);
    if(peak<.009||values.filter(v=>v>.2*peak).length<2)return null;
    const center=smooth.indexOf(peak);
    let lo=center,hi=center;
    while(lo>0&&smooth[lo-1]>=peak*.25&&frames[center].t-frames[lo].t<1.5)lo--;
    while(hi+1<frames.length&&smooth[hi+1]>=peak*.25&&frames[hi].t-frames[center].t<1.5)hi++;
    const start=Math.max(0,frames[lo].t-.25);
    const end=Math.min(frames.at(-1).t,frames[hi].t+.25);
    return {start,end,peak:frames[center].t,profile:frames.map((f,i)=>({t:f.t,value:smooth[i]/peak}))};
  };
})();
