// A moving fragment on a larger rotating object can look like a gliding body.
// Require displacement and a ring of comparatively stable surroundings.
(() => {
  'use strict';
  globalThis.isolatedTranslation=(frames,{points,radius:r})=>{
    const first=points[0],last=points.at(-1);
    const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    if(!(r>0&&distance(first,last)>=6*r))return false;
    const {width:w,height:h}=frames[0];
    const data=new Map(frames.map(f=>[f.t,f.data]));
    let votes=0,checked=0;
    for(let i=0;i<points.length;i+=Math.ceil(points.length/12)){
      const p=points[i],a=data.get(p.t);
      const b=data.get(distance(p,first)>distance(p,last)?first.t:last.t);
      if(!a||!b)continue;
      let body=0,surround=0,n=0,m=0;
      for(let y=Math.max(0,Math.floor(p.y-4*r));y<Math.min(h,p.y+4*r);y++){
        for(let x=Math.max(0,Math.floor(p.x-4*r));x<Math.min(w,p.x+4*r);x++){
          const d=((x+.5-p.x)**2+(y+.5-p.y)**2)/(r*r);
          if(d>16||(d>1&&d<2.25))continue;
          const k=4*(y*w+x);
          const changed=Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2])>65;
          if(d<=1){n++;body+=Number(changed)}
          else{m++;surround+=Number(changed)}
        }
      }
      checked++;
      if(body/n>.45&&surround/m<.18)votes++;
    }
    return checked>=4&&votes>=.65*checked;
  };
})();
