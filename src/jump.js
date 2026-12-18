// A single full-body jump against a still, locally uniform backdrop.
// Estimate flight time from shoe clearance. No spatial calibration required.
(() => {
  'use strict';
  const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
  const heightFor=t=>9.80665*t*t/8;
  const luma=(d,i)=>(d[i]*3+d[i+1]*6+d[i+2])/10;

  // Temporal variation isolates the moving area. Compare its pixels to the
  // stationary scene on either side, so the old position leaves no ghost.
  function silhouettes(frames,w,h){
    const lo=new Uint8Array(w*h).fill(255),hi=new Uint8Array(w*h);
    for(const {data} of frames){
      for(let j=0;j<lo.length;j++){
        const v=luma(data,j*4);
        if(v<lo[j])lo[j]=v;
        if(v>hi[j])hi[j]=v;
      }
    }
    const cols=new Uint32Array(w),rows=new Uint32Array(h);
    let total=0,maxChange=0;
    for(let j=0;j<lo.length;j++)if(hi[j]-lo[j]>32){
      maxChange=Math.max(maxChange,hi[j]-lo[j]);cols[j%w]++;rows[Math.floor(j/w)]++;total++;
    }
    const extent=counts=>{
      let a=0,b=counts.length-1,n=0;
      while(a<b&&n+counts[a]<=total*.005)n+=counts[a++];
      n=0;
      while(b>a&&n+counts[b]<=total*.005)n+=counts[b--];
      return [a,b];
    };
    const [left,right]=extent(cols),[top,bottom]=extent(rows);
    const span=bottom-top,width=right-left;
    if(span<.47*h||width<.065*span||width>.68*span||
       left<6||right>w-7||bottom>=h-3||total<.042*span*span)return null;
    const bg=[];
    for(let y=0;y<h;y++){
      const band=[];
      for(let k=2;k<=6;k++)for(const x of [left-k,right+k]){
        band.push(lo[y*w+x]);
      }
      bg.push(median(band));
    }
    const samples=frames.map(({data,t})=>{
      let first=h,last=-1,count=0,sx=0,sy=0;
      const xs=new Float64Array(h),ns=new Uint16Array(h);
      for(let y=Math.max(0,top-3);y<=Math.min(h-1,bottom+3);y++){
        for(let x=left-2;x<=right+2;x++){
          const i=y*w+x;
          if(hi[i]-lo[i]<25||Math.abs(luma(data,i*4)-bg[y])<Math.max(42,.39*maxChange))continue;
          xs[y]+=x;ns[y]++;
        }
        if(ns[y]<Math.max(2,Math.round(.017*span)))continue;
        first=Math.min(first,y);last=y;
        count+=ns[y];sx+=xs[y];sy+=ns[y]*y;
      }
      let contacts=0,x=0;
      for(let y=Math.max(0,last-Math.round(span*.035));y<=last;y++){
        x+=xs[y];contacts+=ns[y];
      }
      if(count<.02*span*span||last-first<.29*span||last>=h-1)return null;
      return {t,x:x/contacts,y:last,r:span*.025,cx:sx/count,cy:sy/count,size:last-first};
    });
    return {samples,span};
  }

  globalThis.detectJump=function detectJump(frames){
    if(!Array.isArray(frames)||frames.length<9)return null;
    const {width:w,height:h}=frames[0]||{};
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<48||h<80)return null;
    for(let i=0;i<frames.length;i++){
      const f=frames[i];
      if(!f||f.width!==w||f.height!==h||f.data?.length!==w*h*4||
         !Number.isFinite(f.t)||(i&&f.t<=frames[i-1].t))return null;
    }
    const scene=silhouettes(frames,w,h);
    if(!scene)return null;
    const {samples:s,span}=scene;
    if(s.some(p=>!p))return null;
    const floor=median(s.map(p=>p.y)),slack=Math.max(2,.016*span);
    // Require one continuous flight, bracketed on both sides by still feet.
    let a=s.findIndex(p=>floor-p.y>slack);
    let b=a;
    if(a<3)return null;
    while(b<s.length&&floor-s[b].y>slack)b++;
    if(b>s.length-3||b-a<3)return null;
    // Recover partly lifted shoes at low frame rates only when their
    // separation increases from an adjacent contact sample.
    if(a>3&&floor-s[a-1].y>=2&&s[a-2].y>s[a-1].y)a--;
    if(b<s.length-3&&floor-s[b].y>=2&&s[b+1].y>s[b].y)b++;
    const ground=s.slice(0,a).concat(s.slice(b));
    if(ground.some(p=>floor-p.y>slack||p.y-floor>span*.06))return null;
    const air=s.slice(a,b),rise=Math.max(...air.map(p=>floor-p.y));
    if(rise<.055*span||rise>.38*span)return null;
    const x=median(ground.map(p=>p.cx));
    if(s.some(p=>Math.abs(p.cx-x)>.16*span||Math.abs(p.x-x)>.2*span))return null;
    // A rigid falling object cannot crouch and extend. Require the body to
    // rise along with the shoes, rather than a knee lift or a lost track.
    const apex=air.find(p=>floor-p.y===rise);
    const approach=s.slice(0,a).map(p=>p.size),crouch=Math.min(...approach);
    if(Math.max(...approach)-crouch<.05*span||apex.size-crouch<.07*span||
       median(ground.map(p=>p.cy))-apex.cy<.045*span)return null;
    const dt=Math.max(...s.slice(a,b+1).map((p,i)=>p.t-s[a+i-1].t));
    if(dt>.115)return null;
    // A quadratic through measured clearance refines sub-frame crossings.
    // Solve the normal equations using time relative to the first air frame.
    let u=0,v=0,z=0,q=0,m=0,n=0,k=0;
    for(const p of air){
      const t=p.t-air[0].t,y=floor-p.y;
      u+=t;v+=t*t;z+=t**3;q+=t**4;m+=y;n+=t*y;k+=t*t*y;
    }
    const N=air.length,A=v-u*u/N,B=z-u*v/N,C=q-v*v/N,D=n-u*m/N,E=k-v*m/N;
    const acc=(A*E-B*D)/(A*C-B*B),vel=(D-B*acc)/A,offset=(m-vel*u-acc*v)/N;
    const peak=-vel/(2*acc),half=Math.sqrt(peak*peak-offset/acc);
    if(!(acc<0&&Number.isFinite(half)))return null;
    const takeoff=air[0].t+peak-half,landing=air[0].t+peak+half,flight=landing-takeoff;
    if(flight<.24||flight>.85||takeoff<s[a-1].t-dt||takeoff>s[a].t||
       landing<s[b-1].t||landing>s[b].t+dt)return null;
    for(const p of air){
      const t=p.t-air[0].t;
      if(Math.abs(offset+t*(vel+acc*t)-(floor-p.y))>Math.max(slack,.18*rise))return null;
    }
    const height=heightFor(flight);
    return {takeoff,landing,flight,height,uncertainty:heightFor(flight+dt)-height,
      timingUncertainty:dt,points:s.map(({t,x,y,r},i)=>({t,x,y:i<a||i>=b?floor:y,r})),floor};
  };
})();
