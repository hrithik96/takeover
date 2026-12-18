/* Cue rendered in a local image strip. Distances are metres along the stick.
   The registration maps the ball-centre plane to the source image. */
(() => {
  'use strict';
  const R=.03075, LENGTH=1.42, TIP=.0059, TAU=2*Math.PI;
  const clamp=x=>Math.max(0,Math.min(1,x));
  function smooth(a,b,x){const u=clamp((x-a)/(b-a));return u*u*(3-2*u)}
  const dot=(x,y,a,b)=>x*a+y*b;
  function stroke(t,v,pull){
    const rest=.017,draw=.046+.20*(v-.3)/4.5;
    const start=rest+(.246-rest)*clamp(pull);
    if(t==null)return -start;
    // Short backswing, then a Hermite stroke with nonzero impact velocity.
    if(t<-.142)return -start+(start-draw)*smooth(-.215,-.142,t);
    if(t<0){
      const u=clamp(1+t/.142);
      return -draw*(1-u)*(1-u)*(1+2*u)-.142*.77*v*u*u*(1-u);
    }
    // After momentum transfer the stick is slower than the departing ball.
    const brake=.082+.006*v,reach=.265*v*brake;
    if(t<brake){const u=t/brake;return reach*u*(2-u)}
    return reach-(reach+.63)*smooth(brake,.42,t);
  }
  function radius(s){
    return TIP+.0028*Math.max(0,s-.02)+.0058*Math.max(0,s-.30)-.002*Math.max(0,s-.72);
  }
  // Derive the projected vertical from the local Jacobian of the cloth.
  // Its shorter principal axis recedes up the image. The ratio of the
  // principal scales approximates the sine of the camera elevation.
  function camera(reg,x,y){
    const p=reg.project(x,y),a=reg.project(x+.006,y),b=reg.project(x,y+.006);
    const xx=a[0]-p[0],xy=a[1]-p[1],yx=b[0]-p[0],yy=b[1]-p[1];
    const scale=reg.radiusAt(x,y)/R;
    const tilt=Math.atan2(2*(xx*xy+yx*yy),xx*xx+yx*yx-xy*xy-yy*yy)*.5;
    const sin=clamp(Math.abs(xx*yy-xy*yx)/(.006*scale)**2);
    const cos=Math.sqrt(1-sin*sin);
    return [Math.sin(tilt)*cos,-Math.cos(tilt)*cos,scale];
  }
  // A local strip keeps the resolution proportional to the visible shaft,
  // even when a long diagonal crosses the full frame. Reuse it when aiming.
  let strip,buf,pen;
  function allocate(w,h){
    if(strip&&strip.width>=w&&strip.height>=h)return;
    if(!strip)strip=document.createElement('canvas');
    strip.width=Math.max(strip.width,Math.ceil(w/128)*128);
    strip.height=Math.max(strip.height,Math.ceil(h/16)*16);
    pen=strip.getContext('2d');
    buf=pen.createImageData(strip.width,strip.height);
  }
  // For each transverse normal, evaluate diffuse light, a warm overhead
  // strip reflected in the lacquer and the blue bounce from the cloth.
  const light=new Float32Array(257*4);
  function illuminate(tx,ty,h,a){
    for(let i=0;i<=256;i++){
      const n=i/128-1,w=Math.sqrt(1-n*n);
      const nx=-ty*n-tx*h*w,ny=tx*n-ty*h*w,nz=a*w;
      const key=-.19*nx-.89*ny+.415*nz;
      const spec=Math.max(0,-.12*nx-.58*ny+.806*nz);
      light[4*i]=w;
      light[4*i+1]=.26+.69*clamp(.215+.94*key)+.06*nz;
      light[4*i+2]=Math.pow(spec,55)*.8+Math.pow(spec,10)*.2;
      light[4*i+3]=clamp(ny*.81+.12)*(1-.28*nz);
    }
  }
  // The near side of each circular section is displaced along the image
  // axis. This makes the joint, ferrule and chalked dome wrap the cue.
  function raster(stations,begin,end,maxR,tx,ty,h,a){
    const sx=Math.min(2,2600/(end-begin)),sy=Math.min(3,112/(2*maxR));
    const width=Math.ceil((end-begin)*sx),height=2*Math.ceil(maxR*sy);
    allocate(width,height);
    const stride=4*strip.width,data=buf.data;
    const first=stations[0],last=stations[stations.length-1];
    illuminate(tx,ty,h,a);
    let j=1;
    for(let i=0;i<width;i++){
      const x=begin+(i+.5)/sx;
      while(j<stations.length-1&&stations[j].x<x)j++;
      const l=stations[j-1],r=stations[j];
      const ds=(r.s-l.s)/(r.x-l.x),s0=l.s+(x-l.x)*ds;
      const rad=l.r+(r.r-l.r)*clamp((x-l.x)/(r.x-l.x));
      for(let k=0,z=i*4;k<height;k++,z+=stride){
        const n=(k+.5-height*.5)/(sy*rad);
        if(Math.abs(n)>=1){data[z+3]=0;continue}
        const idx=4*Math.round(128*(1+n)),w=light[idx],brightness=light[idx+1];
        const shine=light[idx+2],bounce=light[idx+3];
        const s=s0+h*rad*w*ds;
        let red,green,blue,gloss=21,lambert=brightness;
        if(s<.0019){
          // Rounded, chalk-covered leather face. Its apex lies at s=0.
          const dx=x-.0019*a*first.scale;
          const cap=first.r*w*Math.hypot(h,a*.0019/TIP);
          if(dx < -cap){data[z+3]=0;continue}
          red=67;green=121;blue=149;gloss=3;
          lambert=.6+.22*brightness+.13*w;
        }else if(s<.0067){
          const edge=s<.0028||s>.00585;
          red=edge?32:83;green=edge?35:56;blue=edge?30:40;gloss=6;
        }else if(s<.0215){
          red=250;green=246;blue=223;gloss=36;
        }else if(s<.715){
          // Broad, longitudinal grain stays attached to the moving wood.
          const grain=3.7*Math.sin(30*n+5*s)+2.1*Math.sin(65*n-15*s)+2*Math.cos(s*44+4*n);
          const warm=smooth(.12,.70,s);
          red=231+grain;green=216+grain-24*warm;blue=170+grain-35*warm;
        }else if(s<.756){
          const band=s>.721&&s<.729||s>.742&&s<.746;
          red=band?197:37;green=band?184:33;blue=band?154:32;gloss=113;
        }else if(s<1.37){
          const wood=s<1.045;
          const grain=wood?9*Math.sin(18*n+25*s)+5*Math.cos(45*n+21*s):0;
          red=wood?89+grain:40;green=wood?45+.34*grain:35;blue=wood?29+.21*grain:33;
          gloss=wood?117:24;
        }else{
          if(x>last.x+h*last.r*w){data[z+3]=0;continue}
          const band=s<1.379;
          red=band?176:28;green=band?151:26;blue=band?104:25;gloss=band?102:10;
        }
        const reflection=shine*gloss;
        data[z]=red*lambert+reflection;
        data[z+1]=green*lambert+reflection+10*bounce;
        data[z+2]=blue*lambert+reflection+23*bounce;
        data[z+3]=255;
      }
    }
    pen.putImageData(buf,0,0,0,0,width,height);
    return {width,height,sx,sy};
  }
  function shadow(ctx,reg,near,far){
    // A long, soft area source above the cloth. The shadow widens and fades
    // as the rear of the stick rises, and never spills off the table.
    ctx.save();
    ctx.beginPath();
    for(const [x,y] of [[-1.42,-.71],[1.42,-.71],[1.42,.71],[-1.42,.71]]){
      const p=reg.project(x,y);
      if(x<0&&y<0)ctx.moveTo(...p);else ctx.lineTo(...p);
    }
    ctx.closePath();ctx.clip();
    const dx=far.gx-near.gx,dy=far.gy-near.gy,len=Math.hypot(dx,dy);
    ctx.translate(near.gx,near.gy);ctx.rotate(Math.atan2(dy,dx));
    for(let i=0;i<8;i++){
      const scale=.42+i*.32;
      const w1=(near.r+near.z*near.scale*.20)*scale;
      const w2=(far.r+far.z*far.scale*.22)*scale;
      const g=ctx.createLinearGradient(0,0,len,0);
      const alpha=.049*Math.exp(-.34*scale*scale-4*near.z);
      g.addColorStop(0,'rgba(3,10,21,0)');
      g.addColorStop(.032,'rgba(3,10,21,'+alpha+')');
      g.addColorStop(1,'rgba(3,10,21,'+alpha*.23+')');
      ctx.fillStyle=g;
      ctx.beginPath();ctx.moveTo(-w1,0);ctx.lineTo(0,-w1);ctx.lineTo(len,-w2);
      ctx.lineTo(len,w2);ctx.lineTo(0,w1);ctx.closePath();ctx.fill();
    }
    ctx.restore();
  }
  globalThis.drawCue=function drawCue(ctx,reg,layout,angle,power,side,t,pull=0){
    if(t!=null&&t>=.42)return;
    const [x,y]=layout[0],vx=Math.cos(angle),vy=Math.sin(angle);
    const [zx,zy,scale]=camera(reg,x,y);
    // The impulse at right offset 0.4 R × side matches physics.js.
    const offset=.4*R*side,rear=Math.sqrt(R*R-offset*offset);
    const cx=x+vy*offset-vx*rear,cy=y-vx*offset-vy*rear;
    const reach=Math.min(vx?(cx+Math.sign(vx)*1.42)/vx:Infinity,vy?(cy+Math.sign(vy)*.71)/vy:Infinity);
    const slope=Math.min(.19,Math.max(.052,.014/Math.max(.04,reach)));
    const advance=stroke(t,power,pull);
    const lift=t==null?0:.057*smooth(.115,.42,t);
    const stations=[];
    for(let j=0;j<=24;j++){
      const s=LENGTH*j/24,d=s-advance;
      const wx=cx-vx*d,wy=cy-vy*d,z=R+slope*d+lift;
      const px=reg.radiusAt(wx,wy)/R,[xx,yy]=reg.project(wx,wy);
      const [gx,gy]=reg.project(wx+.15*z,wy-.065*z);
      if(!Number.isFinite(xx+yy+px+gx+gy)||px>4*scale)return;
      stations.push({s,z,scale:px,r:radius(s)*px,gx:gx-zx*R*px,gy:gy-zy*R*px,
        u:xx+zx*(z-R)*px,v:yy+zy*(z-R)*px});
    }
    const first=stations[0],last=stations.at(-1);
    const dx=last.u-first.u,dy=last.v-first.v,len=Math.hypot(dx,dy);
    if(!(len>1))return;
    const tx=dx/len,ty=dy/len;
    let maxR=0;
    for(let j=0;j<stations.length;j++){
      const p=stations[j];
      p.x=dot(p.u-first.u,p.v-first.v,tx,ty);
      if(j&&p.x<=stations[j-1].x)return;
      maxR=Math.max(maxR,p.r);
    }
    const a=clamp(stations[1].x/(stations[1].s*first.scale));
    const h=Math.sign(-dot(tx,ty,zx,zy))*Math.sqrt(1-a*a);
    const extent=maxR+2;
    // Cull the invisible length before shading.
    let start=-extent,stop=len+extent;
    for(const [pos,dir,size] of [[first.u,tx,ctx.canvas.width],[first.v,ty,ctx.canvas.height]]){
      if(Math.abs(dir)<1e-6)continue;
      const lo=(-extent-pos)/dir,hi=(size+extent-pos)/dir;
      start=Math.max(start,Math.min(lo,hi));stop=Math.min(stop,Math.max(lo,hi));
    }
    if(stop<=start)return;
    ctx.save();
    ctx.globalAlpha*=t==null?1:1-smooth(.23,.42,t);
    const behind=h<0;
    if(behind&&(t==null||t<.07)){
      // At shallow viewing angles, the ball masks the tip on the far side.
      const flight=t>0?Math.max(0,power*t-.981*t*t):0;
      const centre=reg.project(x+flight*vx,y+flight*vy);
      ctx.beginPath();ctx.rect(-1,-1,ctx.canvas.width+2,ctx.canvas.height+2);
      ctx.moveTo(centre[0]+scale*R,centre[1]);ctx.arc(...centre,scale*R,0,TAU);
      ctx.clip('evenodd');
    }
    shadow(ctx,reg,first,last);
    const img=raster(stations,start,stop,extent,tx,ty,h,a);
    ctx.translate(first.u,first.v);ctx.rotate(Math.atan2(ty,tx));
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    // Match the slight optical softness of a video frame.
    if('filter' in ctx)ctx.filter='blur('+Math.min(1.6,.047*R*scale)+'px)';
    ctx.drawImage(strip,0,0,img.width,img.height,start,-img.height/(2*img.sy),img.width/img.sx,img.height/img.sy);
    ctx.restore();
  };
})();
