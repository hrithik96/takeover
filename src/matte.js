// Build a ball-free playing surface once from registered source frames.
// In the simulation, original RGB pixels never pass through the playing area.
// Camera movement and the exterior of the table can still come from the film.
globalThis.createMatte=function(still,scene,frames){
 const W=still.width,H=still.height;
 const make=(w,h,read=false)=>{let c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:read})};
 const w=Math.min(W,520),h=Math.round(w*H/W),k=w/W;
 const tiny=make(w,h,true),clean=make(W,H,true);
 const [tl,tr,br,bl]=scene.quad.map(p=>p.map(x=>x*k)),r=scene.balls[0][2]*k;
 const pix=()=>tiny.getImageData(0,0,w,h).data;
 const xAt=(a,b,y)=>a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]);
 const yAt=(a,b,x)=>a[1]+(x-a[0])*(b[1]-a[1])/(b[0]-a[0]);
 const
       T=Math.floor(Math.min(tl[1],tr[1])),B=Math.ceil(Math.max(bl[1],br[1]));
 const top=new Float32Array(w),bot=new Float32Array(w),left=new Float32Array(h),right=new Float32Array(h);
 for(let x=0;x<w;x++){top[x]=yAt(tl,tr,x);bot[x]=yAt(bl,br,x)}
 for(let y=0;y<h;y++){left[y]=xAt(tl,bl,y);right[y]=xAt(tr,br,y)}
 tiny.drawImage(still,0,0,w,h);
 const ref=pix();
 // Track translation against actual rail texture. Sub-pixel minimum of SAD.
 function shift(p,vertical){
  let best=Infinity,offset=0,vals=[];
  const m=Math.ceil(Math.min(24,r*2.8));
  for(let d=-m;d<=m;d++){
    let sum=0,n=0;
    if(vertical){
     for(let x=Math.floor(tl[0]+6);x<tr[0]-6;x+=6){
      for(const y0 of [top[x],bot[x]]){
       for(let y=Math.round(y0)-5;y<=Math.round(y0)+4;y++){
        if(y+d<0||y+d>=h||y<0||y>=h)continue;
        let i=4*(y*w+x)+2;sum+=Math.min(90,Math.abs(ref[i]-p[i+d*w*4]));n++
       }
      }
     }
    }else{
     for(let y=T+9;y<B-9;y+=5){
      for(const x0 of [left[y],right[y]]){
       for(let x=Math.round(x0)-5;x<=Math.round(x0)+4;x++){
        if(x+d<0||x+d>=w||x<0||x>=w)continue;
        let i=4*(y*w+x)+2;sum+=Math.min(90,Math.abs(ref[i]-p[i+d*4]));n++
       }
      }
     }
    }
    let v=vals[d+m]=sum/Math.max(n,1)+Math.abs(d)*.07;if(v<best){best=v;offset=d}
  }
  const i=offset+m;
  return (i>0&&i<2*m)?offset+.5*(vals[i-1]-vals[i+1])/Math.max(.01,vals[i-1]+vals[i+1]-2*best):offset;
 }
 const align=frame=>{
  tiny.drawImage(frame,0,0,w,h);const p=pix(),dx=shift(p,false)/k,dy=shift(p,true)/k;
  // Fill areas exposed by registration from the actual reference frame.
  // Duplicating the moving frame here creates a second cushion at the edge.
  clean.drawImage(still,0,0);if(frame!==still)clean.drawImage(frame,-dx,-dy);
  return clean.getImageData(0,0,W,H)
 };
 // Require late samples of the actual table after the stroke. Only blue
 // observations are eligible for the cloth, even when balls touch a rail.
 if(frames.length<2)return null;
 const inputs=[...frames,still].map(align);
 const land=inputs[frames.length-1],image=clean.createImageData(W,H),data=image.data;
 data.set(land.data);
 const y0=Math.max(1,Math.floor((T-1.6*r)/k)),y1=Math.min(H-2,Math.ceil((B+.45*r)/k));
 const playable=new Uint8Array(W*H);
 let covered=0,blank=0;
 const atY=(p,q,y)=>xAt(p,q,y*k)/k,atX=(p,q,x)=>yAt(p,q,x*k)/k;
 // Repair all pixels within the projected ball envelope, including the
 // parts of the sphere that rise above the far cushion.
 for(let y=y0;y<=y1;y++){
  const xa=Math.max(1,Math.floor(atY(tl,bl,y)-.62*r/k)),xb=Math.min(W-2,Math.ceil(atY(tr,br,y)+.62*r/k));
  for(let x=xa;x<=xb;x++){
   const topY=atX(tl,tr,x),botY=atX(bl,br,x);
   if(y<topY-1.26*r/k||y>botY+.32*r/k)continue;
   const n=y*W+x,i=4*n;
   let best=-1,chosen=null;
   for(const {data:d} of inputs){
    const R=d[i],G=d[i+1],B=d[i+2];
    if(B<R+44||B<G+21||G<R+13)continue;
    // Prefer unshadowed cloth. The small red penalty avoids compressed
    // chromatic rims around the original balls.
    const score=B+.21*G-.56*R;
    if(score>best){chosen=d;best=score}
   }
   playable[n]=1;covered++;
   if(chosen)for(let c=0;c<3;c++)data[i+c]=chosen[i+c];
   else{blank++;playable[n]=2}
  }
 }
 if(!covered||blank>covered*.06)return null;
 // A stationary ball also contaminates nominally blue pixels around its
 // silhouette through shadow, chroma subsampling and compression. Remove
 // that entire footprint before finding left and right cloth samples.
 for(const [cx,cy,rr] of scene.balls){
  for(let y=Math.max(y0,Math.floor(cy-1.4*rr));y<=Math.min(y1,cy+1.9*rr);y++){
   const width=rr*1.71*Math.sqrt(Math.max(0,1-((y-cy-.25*rr)/(1.65*rr))**2));
   for(let x=Math.max(1,Math.floor(cx-width));x<=Math.min(W-2,cx+width);x++){
    if(playable[y*W+x])playable[y*W+x]=2
   }
  }
 }
 // An object may stay still throughout a clip. Interpolate from adjacent
 // clean surface on its row, which preserves the cushion/cloth boundary.
 for(let y=y0;y<=y1;y++){
  let i=y*W,end=i+W;
  for(;i<end;i++){
   if(playable[i]!==2)continue;
   const l=i-1;
   while(i<end&&playable[i]===2)i++;
   const a=l>=y*W&&playable[l]===1?l:i,b=i<end&&playable[i]===1?i:a;
   if(a>=end||playable[a]!==1){if(y<T/k||y>=B/k)continue;return null;}
   for(let m=l+1;m<i;m++){
    const u=(m-l)/(i-l);
    for(let c=0;c<3;c++)data[4*m+c]=data[4*a+c]*(1-u)+data[4*b+c]*u
   }
  }
 }
 clean.putImageData(image,0,0);
 // Keep the original camera's subpixel drift and movement outside the
 // table. Never draw any original video over the restored playing area.
 const border=new Path2D(),quad=[];
 for(let j=0;j<4;j++){
   const [x,y]=scene.quad[j];
   quad.push([x+(j===1||j===2?1:-1)*1.65*r/k,y+(j<2?-2.15:1.12)*r/k]);
   border[j?'lineTo':'moveTo'](...quad[j])
 }
 border.closePath();
 const gpu=globalThis.makeCameraGPU?.(clean.canvas,quad);
 let dx=0,dy=0,stamp=-1,accelerated=false;
 return {
  surface:clean.canvas,
  get renderer(){return accelerated&&gpu?.hardware?gpu.renderer:'Canvas 2D'},
  release(){gpu?.release();clean.canvas.width=clean.canvas.height=tiny.canvas.width=tiny.canvas.height=1},
  start(ctx,video,time,open=false){
   if(video&&time!==stamp){
    tiny.drawImage(video,0,0,w,h);
    const p=pix();dx=shift(p,false)/k;dy=shift(p,true)/k;stamp=time;
   }else if(!video){dx=dy=0;stamp=-1}
   ctx.save();
   accelerated=!!gpu?.draw(ctx,video,dx,dy,open);
   if(!accelerated)ctx.drawImage(open?video:clean.canvas,0,0,W,H);
   ctx.translate(dx,dy);
   if(!accelerated){ctx.save();if(open)ctx.clip(border);ctx.drawImage(clean.canvas,0,0);ctx.restore()}
   ctx.save();
   const by=yAt(bl,br,0)/k,ey=yAt(bl,br,w)/k;
   ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(W,0);ctx.lineTo(W,ey);ctx.lineTo(0,by);ctx.closePath();ctx.clip()
  },
  end(ctx,cue){ctx.restore();if(cue)cue();ctx.restore()}
 }
};
