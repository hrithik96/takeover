// Four-lane rolling-race adapter. All geometry comes from decoded frames.
// The supported shape family is inferred from four distinct colours, straight
// paths, release from rest, timing ratios and lane-specific finish signals.
(() => {
  'use strict';
  const sq=x=>x*x;
  const inertia=[2/3,2/5,1,1/2]; // spherical shell, sphere, hoop, solid cylinder
  function region(frame,flagsOnly=false) {
    const {width:w,height:h,data:d}=frame,n=w*h, seen=new Uint8Array(n),q=new Int32Array(n);
    const groups=[[],[],[],[]];
    for(let i=0,j=0;i<n;i++,j+=4){
      const r=d[j],g=d[j+1],b=d[j+2];
      seen[i]=flagsOnly?(g-Math.max(r,b)>72?1:0):
        (r-g>41 && r-b>41 && g>15)?1:
        (r-g>13 && g-b>22 && r-b>46)?2:
        (g-r>9 && r-b>15 && g-b>33)?3:
        (b-g>14 && g-r>18 && b-r>41)?4:0;
    }
    for(let i=0;i<n;i++){
      const c=seen[i];if(!c)continue;
      q[0]=i;seen[i]=0;
      let m=1,l=w,r=0,u=h,v=0;
      for(let j=0;j<m;j++){
        const p=q[j],x=p%w,y=(p/w)|0;
        l=Math.min(l,x);r=Math.max(r,x);u=Math.min(u,y);v=Math.max(v,y);
        for(let yy=Math.max(0,y-1);yy<=Math.min(y+1,h-1);yy++){
          for(let k=yy*w+Math.max(0,x-1);k<=yy*w+Math.min(w-1,x+1);k++)if(seen[k]===c){seen[k]=0;q[m++]=k;}
        }
      }
      if(m>=Math.max(7,n*.00025))groups[c-1].push({x:(l+r+1)/2,y:(u+v+1)/2,w:r-l+1,h:v-u+1,m});
    }
    return groups.map(group=>group.sort((a,b)=>b.m-a.m));
  }
  function fit(track,T) {
    const a=track[0],samples=track.filter(q=>q.t>T);
    const den=samples.reduce((s,q)=>s+sq(q.x-a.x),0);
    if(den<1||samples.length<7)return null;
    const slope=samples.reduce((s,q)=>s+(q.y-a.y)*(q.x-a.x),0)/den;
    let best=null;
    for(let p=-.15;p<=.315;p+=.005){
      let xs=0,ss=0;
      for(const q of samples){
        const z=sq((q.t-T)/a.run), f=z/(1-p*z);
        xs+=(q.x-a.x)*f;ss+=f*f;
      }
      const k=xs/ss;
      let err=0;
      for(const q of samples) {
        const z=sq((q.t-T)/a.run);
        err+=sq(q.x-a.x-k*z/(1-p*z))+sq(q.y-a.y-slope*(q.x-a.x));
      }
      err=Math.sqrt(err/samples.length);
      if(!best||err<best.err)best={p,k,err,slope,x:a.x,y:a.y};
    }
    return best;
  }

  globalThis.detectRace=function detectRace(frames) {
    if(!Array.isArray(frames)||frames.length<18)return null;
    const first=frames[0], last=frames.at(-1);
    if(!first||!last||last.t-first.t<2||first.width<140)return null;
    const w=first.width,h=first.height;
    if(frames.some((f,i)=>f.width!==w||f.height!==h||f.data?.length!==w*h*4||!Number.isFinite(f.t)||(i&&f.t<=frames[i-1].t)))return null;
    const flags=region(last,true)[0].filter(b=>b.w>b.h*.75&&b.w<w*.11&&b.h<h*.15).slice(0,4).sort((a,b)=>a.y-b.y);
    if(flags.length!==4)return null;
    // The final sampled frame must be clear of rolling bodies.
    if(region(last).some(g=>g.some(blob=>blob.m>w*h*.00075)))return null;
    const qs=region(first).map(g=>g[0]);
    if(qs.some((b,i)=>!b||b.x>w*.48||b.x>flags[i].x-w*.2||b.m<w*h*.00075||b.m>w*h*.03||
      b.w/b.h<.55||b.w/b.h>1.75||(i>0&&(b.y<=qs[i-1].y||b.x>=qs[i-1].x))))return null;
    const stamp=flags.map(b=>{
      for(let k=1;k<frames.length;k++){
        const data=frames[k].data;
        let count=0;
        for(let y=Math.max(0,Math.floor(b.y-b.h/2));y<Math.min(h,b.y+b.h/2);y++){
          for(let x=Math.max(0,Math.floor(b.x-b.w/2));x<Math.min(w,b.x+b.w/2);x++){
            const z=4*(y*w+x);
            if(data[z+1]>Math.max(data[z],data[z+2])+72)count++;
          }
        }
        if(count>b.m*.55)return (frames[k].t+frames[k-1].t)/2;
      }
      return NaN;
    });
    if(stamp.some(t=>!Number.isFinite(t))||Math.max(...stamp)-Math.min(...stamp)<.15)return null;
    const tracks=qs.map((q,i)=>[{...q,t:first.t}]);
    for(let i=1;i<frames.length;i++){
      const f=frames[i]; if(f.t>Math.max(...stamp))break;
      const groups=region(f);
      for(let j=0;j<4;j++){
        if(f.t>stamp[j]-.12)continue;
        const prev=tracks[j].at(-1), q=groups[j][0];
        if(!q||q.m<qs[j].m*.45||q.m>qs[j].m*3||q.x<prev.x-w*.012||
          Math.hypot(q.x-prev.x,q.y-prev.y)>w*(.4*(f.t-prev.t)+.025))continue;
        tracks[j].push({...q,t:f.t});
      }
    }
    if(tracks.some(t=>t.length<12||t.at(-1).x-t[0].x<w*.22))return null;
    let best=null;
    // A single release time and incline govern all four lanes. Perspective
    // foreshortening is estimated independently on each image-space line.
    for(let T=first.t+.1;T<Math.min(...stamp)-.6;T+=.02){
      const base=stamp.reduce((s,v,j)=>s+(v-T)/Math.sqrt(1+inertia[j]),0)/4;
      const run=inertia.map(k=>base*Math.sqrt(1+k));
      const terr=Math.hypot(...run.map((r,j)=>stamp[j]-T-r));
      if(terr>.28)continue;
      for(let j=0;j<4;j++)tracks[j][0].run=run[j];
      const fits=tracks.map(track=>fit(track,T));
      if(fits.some(f=>!f))continue;
      const cost=fits.reduce((s,f)=>s+sq(f.err),0)+sq(terr*w*.10);
      if(!best||cost<best.cost)best={T,base,run,fits,cost};
    }
    if(!best||best.fits.some((f,j)=>f.err>Math.max(2.7,w*.009)||f.slope<.04||f.slope>1.2||
      Math.abs(f.x+f.k/(1-f.p)-flags[j].x)>w*.17))return null;
    const selected=frames.filter(f=>f.t<=best.T-.18).at(-1);
    if(!selected)return null;
    const flagsFromStart=flags.every(b=>{
      const d=first.data;let count=0;
      for(let y=Math.max(0,Math.floor(b.y-.5*b.h));y<Math.min(h,b.y+.5*b.h);y++){
        for(let x=Math.max(0,Math.floor(b.x-.5*b.w));x<Math.min(w,b.x+.5*b.w);x++){
          const p=4*(y*w+x);if(d[p]>d[p+1]+65)count++;
        }
      }
      return count>b.m*.55;
    });
    if(!flagsFromStart)return null;
    return {t:selected.t,clean:last.t,spec:{w,h,flags,qs,...best}};
  };
})();
(() => {
  'use strict';
  const sat=v=>Math.max(0,Math.min(1,v)), TAU=2*Math.PI;
  // Each sphere is shaded in its instantaneous rolling frame. Orthographic
  // disk texture samples use the positive visible hemisphere z=sqrt(1-x²-y²).
  function sphereLayer(red) {
    const canvas=document.createElement('canvas'), N=72;
    canvas.width=canvas.height=N;
    const ctx=canvas.getContext('2d'),frame=ctx.createImageData(N,N),d=frame.data, pixels=[];
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      const a=(x+.5)*2/N-1,b=(y+.5)*2/N-1,r2=a*a+b*b;
      if(r2>=1)continue;
      const c=Math.sqrt(1-r2),i=(y*N+x)*4;
      const diffuse=sat(-.35*a-.78*b+.34*c), gloss=Math.pow(sat(-.235*a-.471*b+.85*c),30);
      pixels.push([i,a,b,c,Math.max(.18,.64+.48*diffuse-.19*b),gloss]);
      d[i+3]=255*sat(c*7);
    }
    const rgb=red?[205,75,54]:[224,188,127];
    return function(angle){
      const s=Math.sin(angle+1.58),co=Math.cos(angle+1.58);
      for(const [i,a,b,c,light,shine] of pixels){
        const normal=.99*(co*a+s*b)+.14*c, band=.93+.115*Math.cos(12*normal);
        for(let j=0;j<3;j++)d[i+j]=rgb[j]*light*band+shine*52;
      }
      ctx.putImageData(frame,0,0);return canvas;
    };
  }
  // Cast parallel rays into a short rolling cylinder. Each cached sample
  // belongs to its end cap, outer surface, or (for the hoop) inner wall.
  function cylinderLayer(hollow){
    const canvas=document.createElement('canvas'),N=108,extent=1.46;
    canvas.width=canvas.height=N;
    const ctx=canvas.getContext('2d'),frame=ctx.createImageData(N,N),d=frame.data,pixels=[];
    const nx=-.58,ny=.37,L2=nx*nx+ny*ny,L=Math.sqrt(L2),nz=Math.sqrt(1-L2);
    const half=.82,bore=hollow?.91:0;
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      const a=((x+.5)*2/N-1)*extent,b=((y+.5)*2/N-1)*extent;
      const dot=a*nx+b*ny,cap=(half-dot)/nz;
      const radius2=a*a+b*b+cap*cap-half*half;
      let z=cap,light=.87;
      if(radius2>1||radius2<bore*bore){
        const inner=radius2<bore*bore,rad=inner?bore:1;
        const disc=dot*dot+L2*(rad*rad-a*a-b*b);
        if(disc<=0)continue;
        z=(dot*nz+(inner?-1:1)*Math.sqrt(disc))/L2;
        const axial=dot+nz*z;
        if(Math.abs(axial)>half)continue;
        const nxp=(a-axial*nx)/rad,nyp=(b-axial*ny)/rad,nzp=(z-axial*nz)/rad;
        const diffuse=-.31*nxp-.84*nyp+.44*nzp;
        light=inner?.48+.58*sat(-diffuse):.60+.54*sat(diffuse);
      }
      const u=(a*ny-b*nx)/L, v=nz*dot/L-z*L;
      const i=(y*N+x)*4;
      pixels.push([i,u*u-v*v,2*u*v,light]);
      d[i+3]=255;
    }
    const rgb=hollow?[183,218,108]:[116,181,220];
    return function(display,r,spin){
      const s=Math.sin(2*spin),c=Math.cos(2*spin);
      for(const [i,u,v,light] of pixels){
        const value=(u*c+v*s>0?1.13:.90)*light;
        for(let j=0;j<3;j++)d[i+j]=rgb[j]*value;
      }
      ctx.putImageData(frame,0,0);
      const e=extent*r;
      display.drawImage(canvas,-e,-e,2*e,2*e);
    };
  }
  globalThis.prepareRace=function prepareRace(result,stillCanvas,laterCanvas){
    if(!result?.spec||!stillCanvas||!laterCanvas)return null;
    const {w,h,flags,qs,run,fits}=result.spec,W=stillCanvas.width,H=stillCanvas.height,sx=W/w,sy=H/h;
    const initial=[qs[2].x*sx,qs[2].y*sy],sl=fits[2].slope*sy/sx;
    const length=Math.hypot(1,sl), ux=1/length,uy=sl/length;
    const push=(x,y)=>sat(((x-initial[0])*ux+(y-initial[1])*uy)/(.55*W));
    const spheres=[sphereLayer(true),sphereLayer(false)],cylinders=[cylinderLayer(true),cylinderLayer(false)];
    const plate=document.createElement('canvas');plate.width=W;plate.height=H;
    const pc=plate.getContext('2d',{willReadFrequently:true});
    pc.drawImage(laterCanvas,0,0,W,H);
    const later=pc.getImageData(0,0,W,H).data;
    // Verify that the launch area is now clear at full resolution too.
    for(const q of qs){
      const p=(Math.floor(q.y*sy)*W+Math.floor(q.x*sx))*4;
      if(Math.max(later[p],later[p+1],later[p+2])-Math.min(later[p],later[p+1],later[p+2])>60)return null;
    }
    const patches=flags.map(b=>{
      const x=Math.max(0,Math.floor((b.x-.5*b.w-1)*sx)),y=Math.max(0,Math.floor((b.y-.5*b.h-1)*sy));
      return [x,y,Math.min(W-x,Math.ceil((b.w+2)*sx)),Math.min(H-y,Math.ceil((b.h+2)*sy))];
    });
    // Restore the actual flag cloth in front of a body in the next lane.
    const cloth=patches.map(([x,y,w,h])=>[stillCanvas,plate].map((src,k)=>{
      const flag=document.createElement('canvas');flag.width=w;flag.height=h;
      const fc=flag.getContext('2d');
      fc.drawImage(src,x,y,w,h,0,0,w,h);
      const img=fc.getImageData(0,0,w,h),d=img.data;
      for(let i=0;i<d.length;i+=4)d[i+3]=255*sat((d[i+k]-Math.max(d[i+(1-k)],d[i+2])-8)/56);
      fc.putImageData(img,0,0);
      return flag;
    }));
    const label='Push the green ring downhill to beat gold.';
    function aim(ctx,x,y){
      ctx.drawImage(stillCanvas,0,0,W,H);
      const q=qs[2],r=q.h*sy*.63,p=push(x,y);
      ctx.save();ctx.translate(...initial);
      ctx.shadowColor='rgba(9,40,47,.5)';ctx.shadowBlur=W*.004;
      ctx.lineWidth=Math.max(1.5,W*.0042);ctx.strokeStyle='#0d5040';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.stroke();
      ctx.strokeStyle='#fff';ctx.lineWidth=Math.max(1,W*.0025);ctx.stroke();
      ctx.rotate(Math.atan(sl));const L=Math.max(r*2.6,p*.55*W),tip=W*.014;
      ctx.strokeStyle='#0a5845';ctx.lineWidth=W*.005;ctx.lineCap='round';ctx.lineJoin='round';
      if(p<.04)ctx.setLineDash([W*.01,W*.011]);
      ctx.beginPath();ctx.moveTo(r+W*.01,0);ctx.lineTo(L,0);ctx.stroke();ctx.setLineDash([]);
      ctx.beginPath();ctx.moveTo(L-tip,-tip*.7);ctx.lineTo(L,0);ctx.lineTo(L-tip,tip*.7);ctx.stroke();ctx.restore();
    }
    function simulate(x,y){
      // Distance in ramp lengths, time in seconds. No slip on a constant slope:
      // acceleration = g sin(theta)/(1+I/mR²), fitted from the four lanes.
      // The pointing direction specifies added initial rolling speed for green.
      const v=push(x,y)*.205;
      const times=run.map((T,j)=>j===2?2/(Math.hypot(v,2/T)+v):T);
      const delta=times[1]-times[2],winner=delta>0?'Green':'Gold';
      const result=Math.abs(delta)<.005?'Photo finish · less than 0.01 s apart':winner+' wins by '+Math.abs(delta).toFixed(2)+' s';
      const duration=Math.max(...times)+.33;
      function draw(ctx,time){
        let t=Math.max(0,Math.min(time,duration));
        if(t<1e-4){ctx.drawImage(stillCanvas,0,0,W,H);return;}
        ctx.save();ctx.drawImage(plate,0,0);
        for(let j=0;j<4;j++)if(t<times[j])ctx.drawImage(stillCanvas,...patches[j],...patches[j]);
        for(let j=0;j<4;j++){
          const s=(j===2?v*t:0)+(t/run[j])**2;
          if(j>0)ctx.drawImage(cloth[j][Number(t>=times[j])],patches[j][0],patches[j][1]);
          if(s>1.55)continue;
          const f=fits[j],q=qs[j],sc=1/(1-f.p*s),dx=f.k*s*sc;
          const px=(f.x+dx)*sx,py=(f.y+dx*f.slope)*sy;
          const r=(q.w*sx+q.h*sy)*.25*sc*(j>=2?.81:1);
          const spin=f.k*Math.hypot(sx,sy*f.slope)*s/(r/sc);
          ctx.save();ctx.translate(px,py);
          ctx.save();ctx.globalAlpha*=sat((1.05-s)/.09);ctx.translate(.41*r,.66*r);ctx.rotate(j>=2?-.44:-.28);
          ctx.scale((j>=2?1.32:1.04)*r,.62*r);
          const shadow=ctx.createRadialGradient(0,0,.15,0,0,1);
          shadow.addColorStop(0,'rgba(10,12,17,.73)');shadow.addColorStop(.81,'rgba(10,12,17,.52)');
          shadow.addColorStop(1,'rgba(10,12,17,0)');
          ctx.fillStyle=shadow;ctx.fillRect(-1,-1,2,2);ctx.restore();
          if(j<2)ctx.drawImage(spheres[j](spin),-r,-r,r*2,r*2);
          else cylinders[j-2](ctx,r,spin);
          ctx.restore();
        }
        if(t<.13){ctx.globalAlpha=(1-t/.13)**2;ctx.drawImage(stillCanvas,0,0,W,H);}
        ctx.restore();
      }
      return {duration,draw,result,times};
    }
    return {initial,label,aim,simulate};
  };
})();
