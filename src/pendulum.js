/* A fixed camera, high-contrast yellow bob and a pin on a vertical support.
   All motion is measured in source pixels and video seconds. */
(() => {
  'use strict';
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const TAU=2*Math.PI;

  function bob(f,x0=0,y0=0,x1=f.width,y1=f.height) {
    let sx=0,sy=0,xx=0,yy=0,n=0;
    for(let y=Math.max(0,Math.floor(y0));y<Math.min(f.height,y1);y++){
      for(let x=Math.max(0,Math.floor(x0));x<Math.min(f.width,x1);x++){
        const i=4*(y*f.width+x),a=f.data[i],b=f.data[i+1];
        if(Math.min(a,b)<151||Math.min(a,b)-f.data[i+2]<51)continue;
        sx+=x;sy+=y;xx+=x*x;yy+=y*y;n++;
      }
    }
    const x=sx/n,y=sy/n,r=Math.sqrt(n/Math.PI);
    if(n<15||xx/n-x*x+yy/n-y*y>1.6*r*r)return null;
    return {x:x+.5,y:y+.5,r,t:f.t};
  }

  function extremum(track,i,dir) {
    // Fit a parabola locally to the motion along the tangent. A single
    // subpixel tracking error at the turn would bias the entire period.
    const n=Math.min(i,track.length-1-i,5),f=track[i];
    let a=0,b=0,c=0,d=0,e=0;
    for(let j=-n;j<=n;j++){
      const p=track[i+j],v=p.y-dir*p.x;
      a+=j*j;b+=j**4;c+=v;d+=j*v;e+=j*j*v;
    }
    const curvature=(e-a*c/(2*n+1))/(b-a*a/(2*n+1));
    if(Math.abs(curvature)<.005)return f.t;
    return f.t+clamp(-d/(2*a*curvature),-1,1)*(track[i+n].t-track[i-n].t)/(2*n);
  }
  function quarter(L,rise) {
    // K(k) via the arithmetic-geometric mean. Retain finite-angle effects.
    let a=1,b=Math.sqrt(1-rise/(2*L));
    for(let i=0;i<5;i++)[a,b]=[(a+b)/2,Math.sqrt(a*b)];
    return Math.PI*Math.sqrt(L)/(2*a);
  }

  globalThis.detectFlight=function detectFlight(frames) {
    if(!Array.isArray(frames)||frames.length<30)return null;
    const {width:w,height:h}=frames[0];
    if(!(w>0&&h>0))return null;
    const track=[];
    for(const f of frames){
      if(f.width!==w||f.height!==h||!Number.isFinite(f.t)||f.data?.length!==w*h*4)return null;
      const p=bob(f,w*.18,h*.3,w*.97,h*.94);
      if(p&&p.r>h*.015&&p.r<h*.065)track.push(p);
    }
    if(track.length<frames.length*.88)return null;
    let left=0;
    track.forEach((p,i)=>{if(p.x<track[left].x)left=i});
    let right=left;
    track.forEach((p,i)=>{if(i>left&&p.x>track[right].x)right=i});
    if(left<10||right-left<12||right>track.length-4)return null;
    const l=track[left],r=track[right],span=r.x-l.x;
    if(span<w*.23||track[0].x<r.x-.2*span||track.at(-1).x>r.x-.04*span)return null;
    const back=track.slice(left,right+1);
    const low=back.reduce((p,q)=>p.y>q.y?p:q);
    const bottom=avg(track.filter(p=>Math.abs(p.x-low.x)<span*.045).map(p=>p.y));
    const rise=bottom-r.y;
    if(!(rise>.05*h&&rise<.36*h&&low.x>l.x+.16*span&&low.x<l.x+.48*span))return null;
    if(Math.abs(l.y-r.y)>.32*rise)return null;
    // Fit the short arc first. The longer arc is ill-conditioned near the
    // vertical, so confirm it with the contrast of the actual dark support.
    let A=0,B=0,C=0,D=0,E=0;
    for(const p of track.filter(p=>p.x<low.x)){
      const x=p.x-low.x,y=p.y-bottom,z=(x*x+y*y)/2;
      A+=x*x;B+=x*y;C+=y*y;D+=x*z;E+=y*z;
    }
    const det=A*C-B*B;
    if(!(det>1))return null;
    const px=low.x+(D*C-B*E)/det,py0=bottom+(E*A-D*B)/det;
    if(!(py0>h*.2&&py0<bottom-rise*1.15&&Math.abs(px-low.x)<span*.12))return null;
    const f=frames.find(u=>u.t===r.t);
    const light=(x,y)=>f.data[4*(w*y+x)+1];
    let pole=0,score=0;
    for(let x=Math.floor(px-.04*w);x<=px+.04*w;x++){
      let n=0;
      for(let y=Math.floor(.12*h);y<bottom;y++)if(light(x,y)<38)n++;
      if(n>score){score=n;pole=x}
    }
    if(score<h*.28)return null;
    let top=0,peak=0;
    for(let y=1;y<h*.15;y++){
      for(let x=pole-2;x<=pole+4;x++){
        const v=light(x,y);
        if(v>peak){peak=v;top=y+.5}
      }
      if(peak>=174)break;
    }
    if(peak<135||top<=0)return null;
    let py=py0,metal=0;
    for(let y=Math.round(py0)-4;y<=Math.round(py0)+4;y++){
      const v=light(pole,y)+light(pole+1,y);
      if(v>metal){metal=v;py=y+.5}
    }
    if(metal<195)return null;
    // Centroid of the pin assembly, distinct from the top edge of its clamp.
    let weight=0,sum=0;
    for(let y=Math.round(py0)-4;y<=Math.round(py0)+4;y++){
      const v=Math.max(0,light(pole,y)+light(pole+1,y)-105);
      weight+=v;sum+=v*(y+.5);
    }
    py=sum/weight;
    const L=bottom-top,S=bottom-py;
    if(!(S>rise*1.05&&S<L*.75))return null;
    const ax=pole+2.5;
    const err=track.map(p=>Math.abs(p.x<px ? Math.hypot(p.x-px,p.y-py)-S :
                                            Math.hypot(p.x-ax,p.y-top)-L));
    if(avg(err)>rise*.12||Math.max(...err)>rise*.28)return null;
    const t=extremum(track,right,1),half=t-extremum(track,left,-1);
    const g=((quarter(L,rise)+quarter(S,bottom-l.y))/half)**2;
    if(!(half>0&&g/L>.05&&g/L<32))return null;
    const damping=clamp(Math.log((bottom-avg(track.slice(0,5).map(p=>p.y)))/rise)/(2*half),0,.06);
    const clean=back.find(p=>p.y>bottom-.30*rise&&p.x<px-2*r.r);
    if(!clean||!Number.isFinite(damping))return null;
    return {t,clean:clean.t,w,h,top,ax,py,px,pole,bottom,g,damping,
            right:r,left:l,spare:clean};
  };

  // Signed distance along the two tangent arcs is continuous at the bottom.
  // Contact changes curvature, with no artificial change to tangential speed.
  function integrate(L,S,rise,g,drag) {
    const dt=1/360,fade=Math.exp(-drag*dt/2);
    const acceleration=s=>-g*Math.sin(s/(s<0?S:L));
    let s=L*Math.acos(1-rise/L),v=0,left=0;
    const samples=[s];
    for(let i=1;i<360*45;i++){
      const prev=v;
      v=v*fade+acceleration(s)*dt/2;
      s+=v*dt;
      v=(v+acceleration(s)*dt/2)*fade;
      samples.push(s);left=Math.min(left,s);
      if(prev>0&&v<=0)break;
    }
    const duration=(samples.length-1)*dt;
    return {duration,left,sample(t){
      const k=clamp(t,0,duration)/dt,i=Math.min(samples.length-2,Math.floor(k));
      return samples[i]+(samples[i+1]-samples[i])*(k-i);
    }};
  }

  function canvas(w,h) {
    const c=document.createElement('canvas');
    c.width=Math.ceil(w);c.height=Math.ceil(h);
    return c;
  }
  const context=c=>c.getContext('2d',{willReadFrequently:true});
  const pixels=c=>context(c).getImageData(0,0,c.width,c.height);

  globalThis.prepareFlight=function prepareFlight(f,still,clean) {
    const W=still.width,H=still.height,k=W/f.w;
    if(W!==clean.width||H!==clean.height||Math.abs(k*f.h-H)>k)return null;
    const ax=k*f.ax,ay=k*f.top,py=k*f.py;
    const bottom=f.bottom*k,L=bottom-ay,frame=pixels(still);
    function refine(img,p) {
      const m=p.r*2*k;
      return bob(img,p.x*k-m,p.y*k-m,p.x*k+m,p.y*k+m);
    }
    const start=refine(frame,f.right),spare=refine(pixels(clean),f.spare);
    if(!start||!spare)return null;
    const R=spare.r*1.055,rise=bottom-start.y;
    const px=(f.pole+1.5)*k,tilt=(px-ax)/(py-ay),axis=y=>ax+tilt*(y-ay);
    const pole=y=>axis(y)-.85*k;
    const xmin=axis(py);
    // Measure the horizontal imaging scale on each side, then interpolate
    // with a small quadratic perspective correction rather than a hard seam.
    const chord=(l,h)=>Math.sqrt(h*(2*l-h));
    const rightX=chord(L,rise),leftX=-chord(bottom-py,bottom-k*f.left.y);
    const rScale=(start.x-axis(start.y))/rightX,lScale=(k*f.left.x-axis(k*f.left.y))/leftX;
    const curve=(rScale-lScale)/(rightX-leftX),scale=rScale-curve*rightX;
    if(!(scale>.7&&scale<1.3&&R>.01*H&&R<.07*H&&rise<L*.8))return null;

    const scene=canvas(W,H),paint=context(scene);
    // Blend the two empty halves along a wedge between the string positions.
    // A broad transition absorbs small exposure changes between the frames.
    const plate=pixels(clean);
    for(let y=0;y<H;y++){
      const depth=clamp(y-ay,0,start.y-ay);
      const left=ax+.05*depth,right=ax+Math.max(.75*k,.7*depth*(start.x-ax)/(start.y-ay));
      for(let x=0;x<right;x++){
        const t=clamp((x-left)/(right-left),0,1),u=t*t*(3-2*t),i=4*(y*W+x);
        for(let j=i;j<i+3;j++)plate.data[j]=frame.data[j]*(1-u)+plate.data[j]*u;
      }
    }
    paint.putImageData(plate,0,0);

    // Lift the metal clamp and reconstruct the hidden support using vertical
    // neighbours above and below the clamp. Keep the board grain outside it.
    const cx=Math.round(pole(py)),cy=Math.round(py),a=Math.round(k*3.7),z=Math.round(13*k);
    const clip=canvas(a*2,a+z),c=context(clip);
    c.beginPath();
    c.roundRect(a-3*k,a-2.65*k,5.95*k,5.9*k,1.05*k);
    c.rect(a-k,a+3.25*k,1.9*k,9.15*k);
    c.clip();c.drawImage(still,-cx+a,-cy+a);
    const patch=paint.getImageData(cx-a,cy-a,2*a,a+z);
    for(let y=0;y<patch.height;y++)for(let x=0;x<patch.width;x++){
      const t=(y+.5)/patch.height;
      for(let j=0;j<3;j++){
        const i=(x+y*patch.width)*4+j;
        patch.data[i]=(1-t)*frame.data[(cx-a+x+(cy-a-1)*W)*4+j]+
          t*frame.data[(cx-a+x+(cy+z)*W)*4+j];
      }
    }
    paint.putImageData(patch,cx-a,cy-a);

    // Preserve a filmed blue height guide, if present, across the moving
    // foreground. The dash pattern is read from the unobscured background.
    const lineY=Math.round(k*(f.left.y-2)),marker=canvas(W,4*k);
    const m=context(marker),ink=m.createImageData(marker.width,marker.height);
    for(let i=0;i<ink.data.length;i+=4){
      const j=i+4*W*lineY;
      ink.data.set([53,126,203,clamp((plate.data[j+2]-plate.data[j+1]-4)*2.5,0,100)],i);
    }
    m.putImageData(ink,0,0);

    // The donor bob is below the filmed height marker and free of the hand.
    // Its actual seam, weave and shading survive the clipped texture transfer.
    const disk=canvas(2.5*R,2.5*R),d=context(disk),half=disk.width/2;
    d.drawImage(clean,half-spare.x,half-spare.y);
    d.globalCompositeOperation='destination-in';
    const mask=d.createRadialGradient(half,half,.93*R,half,half,R*1.09);
    mask.addColorStop(0,'#000');mask.addColorStop(1,'rgba(0,0,0,0)');
    d.fillStyle=mask;d.fillRect(0,0,disk.width,disk.height);
    const baseAngle=Math.atan2(spare.x-px,spare.y-py);
    const yMin=ay+.17*L,yMax=bottom-Math.max(rise*1.05,R*2.5);
    const height=y=>clamp(Number.isFinite(y)?y:py,yMin,yMax);
    const route=y=>integrate(L,bottom-y,rise,f.g*k,f.damping);
    function point(s,y) {
      const r=s<0?bottom-y:L,theta=s/r,X=Math.sin(theta)*r,Y=bottom-r*(1-Math.cos(theta));
      return [axis(Y)+X*(scale+curve*X),Y];
    }
    function draw(ctx,s,y) {
      const [x,b]=point(s,y),u=axis(y);
      ctx.save();ctx.drawImage(scene,0,0);
      const gap=(bottom-b)/rise;
      ctx.save();ctx.translate(x,bottom+2.2*R);ctx.scale(1,.21);
      const shade=ctx.createRadialGradient(0,0,0,0,0,R*(1.8+gap));
      shade.addColorStop(0,'rgba(29,19,16,'+(.17-.11*gap)+')');
      shade.addColorStop(1,'rgba(29,19,16,0)');
      ctx.fillStyle=shade;ctx.fillRect(-3*R,-3*R,6*R,6*R);ctx.restore();
      const theta=Math.atan2(x-(s<0?u:ax),b-(s<0?y:ay));
      ctx.beginPath();ctx.moveTo(ax,ay);
      if(s<0)ctx.lineTo(u,y);
      ctx.lineTo(x,b);ctx.strokeStyle='rgba(0,8,6,.28)';
      ctx.lineWidth=k*.88;ctx.stroke();
      ctx.strokeStyle='rgba(219,225,211,.87)';ctx.lineWidth=.38*k;ctx.stroke();
      ctx.drawImage(clip,pole(y)-a,y-a);
      ctx.save();ctx.translate(x,b);ctx.rotate(-theta);
      ctx.beginPath();ctx.moveTo(0,-.89*R);ctx.quadraticCurveTo(-.15*R,-1.27*R,0,-1.9*R);
      ctx.quadraticCurveTo(.10*R,-1.35*R,0,-.89*R);
      ctx.strokeStyle='rgba(208,214,200,.79)';ctx.lineWidth=.37*k;ctx.stroke();
      ctx.rotate(baseAngle);
      ctx.shadowColor='rgba(0,0,0,.38)';ctx.shadowBlur=.15*R;ctx.shadowOffsetY=.08*R;
      ctx.drawImage(disk,-half,-half);ctx.restore();
      if(b-R<lineY+marker.height){
        ctx.save();ctx.beginPath();ctx.arc(x,b,.98*R,0,TAU);ctx.clip();
        ctx.drawImage(marker,0,lineY);ctx.restore();
      }
      ctx.restore();
    }
    function aim(ctx,x,y) {
      y=height(y);
      const motion=route(y),u=axis(y);
      draw(ctx,motion.sample(0),y);
      ctx.save();ctx.strokeStyle='rgba(251,253,244,.72)';ctx.lineWidth=.5*k;
      ctx.setLineDash([1.2*k,2.35*k]);ctx.beginPath();
      for(let i=0;i<=90;i++)ctx.lineTo(...point(motion.left*i/90,y));
      ctx.stroke();ctx.setLineDash([]);
      ctx.strokeStyle='#ffe169';ctx.lineWidth=.72*k;
      ctx.beginPath();ctx.arc(u,y,7.2*k,0,TAU);ctx.stroke();
      for(const dir of [-1,1]){
        if(dir===-1&&y===yMin||dir===1&&y===yMax)continue;
        ctx.beginPath();ctx.moveTo(u-2.5*k,y+dir*10.8*k);
        ctx.lineTo(u,y+dir*13.2*k);ctx.lineTo(u+2.5*k,y+dir*10.8*k);ctx.stroke();
      }
      ctx.restore();
    }
    function simulate(x,y) {
      y=height(y);
      const motion=route(y),duration=motion.duration;
      const degrees=Math.round(-motion.left/(bottom-y)*360/TAU);
      return {duration,draw(ctx,t){draw(ctx,motion.sample(t),y)},
        result:degrees+'° on the short swing · '+duration.toFixed(2)+' s of video'};
    }
    return {initial:[xmin,py],label:'Drag the peg up or down to change the arc.',aim,simulate};
  };
})();
