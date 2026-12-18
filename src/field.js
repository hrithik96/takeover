// Screen-space flow experiment. The backdrop is always recorded footage.
(() => {
  'use strict';
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  const zeros=n=>new Float32Array(n);
  function luminance({width,height,data}) {
    const gray=new Uint8Array(width*height);
    for(let i=0,j=0;i<gray.length;i++,j+=4)gray[i]=(data[j]+2*data[j+1]+data[j+2])>>2;
    return gray;
  }
  // Match sparse 9px patches on a bounded displacement window. Prefer the
  // shorter displacement if multiple candidates explain an edge equally well.
  function estimate(a,b,grid,dt) {
    const {w,h,n,m}=grid,u=zeros(n*m),v=zeros(n*m),active=[];
    function cost(i,shift,limit){
      let sum=0;
      for(let y=-4;y<=4;y+=2){
        const j=i+y*w;
        for(let k=j-4;k<=j+4;k+=2)sum+=Math.abs(a[k]-b[k+shift]);
        if(sum>=limit)break;
      }
      return sum;
    }
    for(let y=0;y<m;y++)for(let x=0;x<n;x++){
      const px=Math.floor((x+.5)*w/n),py=Math.floor((y+.5)*h/m);
      if(px<10||py<10||px>=w-10||py>=h-10)continue;
      const i=px+py*w,base=cost(i,0,Infinity);
      if(base<125)continue;
      let best=base,dx=0,dy=0;
      for(let j=-6;j<=6;j++)for(let k=-6;k<=6;k++){
        const score=cost(i,j*w+k,best)+.75*(k*k+j*j);
        if(score<best){best=score;dx=k;dy=j}
      }
      if(best>base*.72)continue;
      const p=x+y*n,gain=Math.min(1,(base-best)/250)/dt;
      u[p]=gain*dx*n/w;v[p]=gain*dy*m/h;active.push(p);
    }
    return {u,v,active};
  }
  // u and v live on right and bottom faces. Closed boundaries, backward
  // divergence and forward pressure gradient give a five-point Laplacian.
  function project(u,v,n,m) {
    const d=zeros(n*m),p=zeros(n*m);
    for(let i=n-1;i<u.length;i+=n)u[i]=0;
    v.fill(0,v.length-n);
    for(let i=0;i<d.length;i++)d[i]=u[i]+v[i]-(i%n?u[i-1]:0)-(i>=n?v[i-n]:0);
    for(let k=0;k<24;k++)for(let i=0;i<d.length;i++){
      let sum=-d[i],count=0;
      if(i%n){sum+=p[i-1];count++}
      if(i%n<n-1){sum+=p[i+1];count++}
      if(i>=n){sum+=p[i-n];count++}
      if(i+n<d.length){sum+=p[i+n];count++}
      p[i]=sum/count;
    }
    for(let i=0;i<d.length;i++){
      if(i%n<n-1)u[i]-=p[i+1]-p[i];
      if(i+n<d.length)v[i]-=p[i+n]-p[i];
    }
  }
  function sample(a,x,y,n,m){
    x=clamp(x,0,n-1);y=clamp(y,0,m-1);
    const i=Math.min(n-2,Math.floor(x)),j=Math.min(m-2,Math.floor(y)),k=i+j*n;
    x-=i;y-=j;
    return (1-y)*((1-x)*a[k]+x*a[k+1])+y*((1-x)*a[k+n]+x*a[k+n+1]);
  }
  globalThis.createField=(frames,width,height,video)=>{
    if(!Array.isArray(frames)||frames.length<4||!frames[0])return null;
    const {width:w,height:h}=frames[0];
    if(!Number.isInteger(w)||!Number.isInteger(h)||Math.min(w,h)<40||Math.max(w,h)>1024)return null;
    if(frames.some((f,i)=>!f||f.width!==w||f.height!==h||f.data?.length!==4*w*h||
      !Number.isFinite(f.t)||(i&&f.t<=frames[i-1].t)))return null;
    width=width||w;height=height||h;
    const step=Math.max(5,Math.max(w,h)/40),n=Math.max(5,Math.round(w/step)),m=Math.max(5,Math.round(h/step));
    const grid={w,h,n,m},flow=[];
    let prev=luminance(frames[0]);
    for(let i=1;i<frames.length;i++){
      const next=luminance(frames[i]);
      flow.push(estimate(prev,next,grid,frames[i].t-frames[i-1].t));prev=next;
    }
    // Prefer the first sustained activity near the peak, ignoring isolated cuts.
    const scores=flow.map(({active},i)=>Math.min(active.length,flow[i+1]?.active.length||0,flow[i+2]?.active.length||0));
    const start=scores.findIndex(x=>x>=Math.max(2,.35*Math.max(...scores)));
    if(start<0)return null;
    const t=frames[start].t,duration=Math.min(4,frames.at(-1).t-t);
    if(duration<.25)return null;
    const density=zeros(n*m);
    for(const f of flow.slice(start,start+4))for(const i of f.active){
      for(let y=Math.max(0,Math.floor(i/n)-2);y<=Math.min(m-1,Math.floor(i/n)+2);y++)
        for(let x=Math.max(0,i%n-2);x<=Math.min(n-1,i%n+2);x++)
          density[x+y*n]+=1/(1+(x-i%n)**2+(y-Math.floor(i/n))**2);
    }
    const peak=density.indexOf(Math.max(...density)),cx=peak%n+.5,cy=Math.floor(peak/n)+.5;
    const sx=width/n,sy=height/m,origin=[cx*sx,cy*sy];
    const initial=[origin[0]+(cx<n/2?1:-1)*.23*width,origin[1]];
    let buffer,index=-1;
    function backdrop(c,time){
      const absolute=t+time;
      if(video?.readyState>=2&&Math.abs(video.currentTime-absolute)<.08){c.drawImage(video,0,0,width,height);return}
      let i=start;
      while(i+1<frames.length&&absolute>=(frames[i].t+frames[i+1].t)/2)i++;
      if(!buffer){buffer=document.createElement('canvas');buffer.width=w;buffer.height=h}
      if(index!==i){
        const ctx=buffer.getContext('2d'),image=ctx.createImageData(w,h);
        image.data.set(frames[i].data);ctx.putImageData(image,0,0);index=i;
      }
      c.drawImage(buffer,0,0,width,height);
    }
    const count=360,hz=30,radius=Math.min(n,m)*.16;
    function simulate(x,y){
      const dx=x/sx-cx,dy=y/sy-cy,gain=Math.min(2.7,32/Math.max(1,Math.hypot(dx,dy)));
      const u=zeros(n*m),v=zeros(n*m),force=zeros(n*m),states=[];
      for(let i=0;i<u.length;i++)force[i]=Math.exp(-((i%n+.5-cx)**2+(Math.floor(i/n)+.5-cy)**2)/(radius*radius));
      let seed=43,k=start;
      const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      for(let frame=0;frame<=Math.ceil(duration*hz);frame++){
        const time=frame/hz;
        while(k+1<flow.length&&frames[k+1].t<=t+time)k++;
        const measured=flow[k],push=gain*Math.exp(-time*.94);
        for(let i=0;i<u.length;i++){
          u[i]=.78*u[i]+.22*(measured.u[i]+push*dx*force[i]);
          v[i]=.78*v[i]+.22*(measured.v[i]+push*dy*force[i]);
        }
        project(u,v,n,m);
        const points=zeros(2*count),last=states.at(-1),active=measured.active;
        for(let i=0;i<count;i++){
          let a=last?.[2*i],b=last?.[2*i+1];
          if(!last||(frame+i)%57===0){
            if(i%2&&active.length){
              const j=active[Math.floor(random()*active.length)];
              a=j%n+random();b=Math.floor(j/n)+random();
            }else{
              const angle=random()*Math.PI*2,r=Math.sqrt(random())*radius*1.45;
              a=cx+r*Math.cos(angle);b=cy+r*Math.sin(angle);
            }
          }else{
            const du=sample(u,a-1,b-.5,n,m),dv=sample(v,a-.5,b-1,n,m);
            a+=du/hz;b+=dv/hz;
          }
          points[2*i]=clamp(a,0,n);points[2*i+1]=clamp(b,0,m);
        }
        states.push(points);
      }
      return {duration,result:'Simulated particles · Recorded video',draw(c,time){
        time=clamp(time,0,duration);backdrop(c,time);
        const frame=Math.round(time*hz),now=states[frame];
        c.save();c.lineCap='round';c.beginPath();
        for(let i=0;i<count;i++){
          const past=states[frame-Math.min(5,frame,(frame+i)%57)];
          c.moveTo(sx*past[2*i],sy*past[2*i+1]);c.lineTo(sx*now[2*i]+.01,sy*now[2*i+1]);
        }
        c.strokeStyle='#072435aa';c.lineWidth=step*width/w*.17;c.stroke();
        c.strokeStyle='#88fff0';c.lineWidth=step*width/w*.095;c.stroke();c.restore();
      }};
    }
    return {initial,origin,t,simulate,title:'Stir the particles',
      summary:'Simulated particles follow estimated image motion. The recording stays unchanged.',
      label:'Drag the gold handle to push the particles. Drag farther for a stronger push. Release to play.',
      aim(c,x,y){
        backdrop(c,0);c.save();const unit=Math.min(width,height)/180;
        c.lineCap='round';c.shadowColor='#07172f';c.shadowBlur=3*unit;
        c.strokeStyle='#88fff0';c.lineWidth=unit*1.5;
        c.beginPath();c.arc(...origin,9*unit,0,Math.PI*2);c.stroke();
        c.strokeStyle='#ffda79';c.lineWidth=unit*2;
        c.beginPath();c.moveTo(...origin);c.lineTo(x,y);c.stroke();
        c.beginPath();c.arc(x,y,5*unit,0,Math.PI*2);c.fillStyle='#ffda79';c.fill();c.restore();
      }};
  };
})();
