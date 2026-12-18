// const rig = prepareAthlete(frames, jump); // full-size {t, canvas} or {t, width, height, data}
// rig.draw(ctx, absoluteTimeSeconds, launchSpeedMultiplier); rig.duration(power); rig.landing(power)
// See docs/athlete.md. Frontal, hands overhead, dark clothes on a bright plain set only.
(() => {
  'use strict';
  const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
  const point=(x,y,z=0)=>({x,y,z});
  const add=(a,b)=>point(a.x+b.x,a.y+b.y,a.z+b.z);
  const sub=(a,b)=>point(a.x-b.x,a.y-b.y,a.z-b.z);
  const mul=(a,k)=>point(a.x*k,a.y*k,a.z*k);
  const sides=['left','right']; // viewer's left and right
  function read(f){
    const c=f.canvas;
    return c?c.getContext('2d').getImageData(0,0,c.width,c.height):f;
  }
  function fit(frame,cx,floor){
    const {width:w,height:h,data:d}=read(frame);
    const gray=(x,y)=>{
      const i=4*(y*w+x);
      return (d[i]+d[i+1]+d[i+2])/3;
    };
    function row(y,l,r,cut=165){
      let n=0,sum=0;
      for(let x=Math.round(l);x<=Math.round(r);x++)if(gray(x,y)<cut){sum+=x;n++}
      return n?sum/n:NaN;
    }
    function end(l,r,step,cut){
      for(let y=step>0?0:Math.min(h-1,Math.round(floor+.015*h));y>=0&&y<h;y+=step){
        const x=row(y,l,r,cut);
        if(Number.isFinite(x))return point(x,y);
      }
    }
    const crown=end(cx-.022*h,cx+.022*h,1,130);
    if(!crown)return null;
    const shoes=[end(cx-.21*h,cx-.032*h,-1,125),end(cx+.032*h,cx+.21*h,-1,125)];
    if(!shoes.every(Boolean)||Math.abs(shoes[0].y-shoes[1].y)>.046*h)return null;
    const H=(shoes[0].y+shoes[1].y)/2-crown.y;
    if(H<.45*h||H>.85*h||Math.min(cx,w-cx)<.4*H)return null;
    const at=f=>Math.round(crown.y+f*H);
    const center=row(at(.36),cx-.16*H,cx+.16*H,100);
    if(!Number.isFinite(center)||Math.abs(center-cx)>.045*H)return null;
    const bind={head:point(crown.x,crown.y+.09*H,.03*H),neck:point(center,at(.17)),pelvis:point(center,at(.51))};
    const bones=[['head','neck',.08],['neck','pelvis',.5]];
    for(const [i,s] of sides.entries()){
      const sign=i?1:-1, shoe=shoes[i];
      const sideRow=(y,a,b,cut)=>row(y,center+sign*(i?a:b)*H,center+sign*(i?b:a)*H,cut);
      const tip=end(center+(i?.067:-.30)*H,center+(i?.30:-.067)*H,1,194);
      if(!tip||tip.y>at(.06)||tip.y<at(-.36)||sign*(shoe.x-center)<.075*H)return null;
      const elbowY=Math.round(tip.y+.54*(at(.195)-tip.y));
      const elbowX=sideRow(elbowY,.084,.29,207),kneeX=sideRow(at(.735),.025,.24,192);
      const ankleX=sideRow(at(.91),.055,.23,150);
      if(![elbowX,kneeX,ankleX].every(Number.isFinite))return null;
      // Orthographic lift. The forward knee and the arm's depth branch are priors.
      const shoulder=point(center+sign*.097*H,at(.20));
      const elbow=point(elbowX,elbowY,.03*H);
      tip.z=elbow.z+Math.sqrt(Math.max(0,(.25*H)**2-(tip.x-elbow.x)**2-(tip.y-elbow.y)**2));
      const joints={Shoulder:shoulder,Elbow:elbow,Tip:tip,Hip:point(center+sign*.058*H,at(.51)),
        Knee:point(kneeX,at(.735),.032*H),Ankle:point(ankleX,at(.91)),Toe:point(shoe.x,shoe.y,.06*H)};
      for(const [key,p] of Object.entries(joints))bind[s+key]=p;
      for(const [a,b,m] of [['Shoulder','Elbow',.03],['Elbow','Tip',.02],['Hip','Knee',.10],['Knee','Ankle',.045],['Ankle','Toe',.015]])bones.push([s+a,s+b,m]);
    }
    return {frame,H,center,bind,bones};
  }

  // Rotate each segment in its parent frame, preserving its 3D length.
  function rotate(v,pitch,roll){
    const y=v.y*Math.cos(pitch)-v.z*Math.sin(pitch),z=v.y*Math.sin(pitch)+v.z*Math.cos(pitch);
    return point(v.x*Math.cos(roll)-y*Math.sin(roll),v.x*Math.sin(roll)+y*Math.cos(roll),z);
  }
  function articulate({bind,bones},dy,effort){
    const joints={...bind};
    for(const [i,s] of sides.entries()){
      const side=i?1:-1;
      const limb=(a,b,pitch,roll)=>{
        joints[s+b]=add(joints[s+a],rotate(sub(bind[s+b],bind[s+a]),pitch,side*roll));
      };
      const reach=Math.max(0,effort),bend=Math.abs(effort);
      const swing=effort<0?.48*bend:(i?1.22:1)*Math.pow(reach,.78);
      limb('Shoulder','Elbow',-.17*reach,.64*swing);
      limb('Elbow','Tip',-.14*reach,.48*swing);
      limb('Hip','Knee',.27*bend,.045*effort);
      limb('Knee','Ankle',-.31*bend,-.07*effort);
      limb('Ankle','Toe',-.14*bend,-.045*effort);
    }
    // Limb swings must not push the center of mass off the ballistic arc.
    let offset=point(0,dy);
    for(const [a,b,m] of bones)offset=add(offset,mul(sub(add(bind[a],bind[b]),add(joints[a],joints[b])),m/2));
    for(const k in joints)joints[k]=add(joints[k],offset);
    return joints;
  }

  // Attach foreground texels to adjacent segments. The two weights allow soft
  // bends at elbows, knees and ankles without rotating the shirt or the face.
  function texture(model){
    const {frame,bind:b,H,center}=model;
    const {width:w,height:h,data:d}=read(frame);
    const plate=new Uint8ClampedArray(d),texels=[];
    const l=Math.round(center-.33*H),r=Math.round(center+.33*H);
    const bottom=Math.min(h-1,Math.ceil(Math.max(b.leftToe.y,b.rightToe.y)+.01*H));
    const blend=x=>{const f=clamp(.5+x);return f*f*(3-2*f)};
    for(let y=0;y<h;y++){
      const separators=sides.map((s,i)=>{
        if(y<b.head.y-.11*H)return 0;
        if(y>b.head.y+.041*H)return .05*H;
        let best=.061*H,score=-Infinity;
        for(let a=Math.round(.054*H);a<.072*H;a++){
          const n=4*(y*w+Math.round(center)+(i?1:-1)*a);
          const value=d[n+1]-Math.abs(a-.064*H);
          if(value>score){score=value;best=a}
        }
        return best;
      });
      for(let x=l+1;x<r;x++){
        const i=4*(y*w+x),u=4*(y*w+l),v=4*(y*w+r),f=(x-l)/(r-l);
        const contrast=Math.max(...[0,1,2].map(c=>d[u+c]*(1-f)+d[v+c]*f-d[i+c]));
        const floor=y>b.pelvis.y+.37*H;
        const shadow=blend((y-model.floorY)/(.025*H)-.5);
        for(let c=0;c<3;c++)plate[i+c]=shadow*model.floorData[i+c]+(1-shadow)*(d[u+c]*(1-f)+d[v+c]*f);
        if(y>bottom||contrast<(floor?70:13))continue;
        const side=x<center?0:1,s=sides[side],start=2+side*5;
        let a=1,k=1,mix=0;
        if(y<b[s+'Shoulder'].y+.06*H && Math.abs(x-center)>separators[side]){
          const upper=blend((b[s+'Shoulder'].y-y)/(.14*H)-.09);
          const inner=blend((Math.abs(x-center)/H-.082)/.068);
          const edge=1-(1-inner)*blend((y-b.head.y-.045*H)/(.08*H));
          if(upper*edge<1){k=start;mix=upper*edge}
          else{a=start;k=a+1;mix=blend((b[s+'Elbow'].y-y)/(.095*H))}
        }else if(y>b.pelvis.y){
          a=start+2;k=a+1;mix=blend((y-b[s+'Knee'].y)/(.12*H));
          if(y<b.pelvis.y+.12*H){k=a;a=1;mix=blend((y-b.pelvis.y)/(.12*H)-.5)}
          if(y>b[s+'Ankle'].y-.05*H){a=start+3;k=a+1;mix=blend((y-b[s+'Ankle'].y)/(.10*H))}
        }
        texels.push({x,y,i,a,k,mix});
      }
    }
    return {plate,texels,d};
  }
  function render(model,joints,image,buffer){
    const {bind,bones}=model,{width:w,height:h,data:out}=image;
    const {plate,texels,d}=model.skin??=texture(model);
    out.set(plate);buffer.fill(0);
    // Project the new 3D axes orthographically. Longitudinal scale follows
    // foreshortening, while the transverse extent retains the limb's width.
    const transforms=bones.map(([a,b])=>{
      const p=bind[a],q=joints[a],u=sub(bind[b],p),v=sub(joints[b],q);
      const L=Math.hypot(u.x,u.y),M=Math.hypot(v.x,v.y);
      const A=v.x*u.x/(L*L)+v.y*u.y/(M*L),B=v.x*u.y/(L*L)-v.y*u.x/(M*L);
      const C=v.y*u.x/(L*L)-v.x*u.y/(M*L),D=v.y*u.y/(L*L)+v.x*u.x/(M*L);
      return {A,B,C,D,X:q.x-A*p.x-B*p.y,Y:q.y-C*p.x-D*p.y};
    });
    for(const {x,y,i,a,k,mix} of texels){
      const p=transforms[a],q=transforms[k];
      const X=(p.X+p.A*x+p.B*y)*(1-mix)+(q.X+q.A*x+q.B*y)*mix;
      const Y=(p.Y+p.C*x+p.D*y)*(1-mix)+(q.Y+q.C*x+q.D*y)*mix;
      const left=Math.floor(X),top=Math.floor(Y);
      if(left<0||top<0||left>=w-1||top>=h-1)continue;
      for(let j=top;j<=top+1;j++)for(let m=left;m<=left+1;m++){
        const weight=(1-Math.abs(X-m))*(1-Math.abs(Y-j)),n=4*(j*w+m);
        for(let c=0;c<3;c++)buffer[n+c]+=weight*(d[i+c]-plate[i+c]);
        buffer[n+3]+=weight;
      }
    }
    for(let i=0;i<buffer.length;i+=4)if(buffer[i+3]){
      for(let c=0;c<3;c++)out[i+c]=plate[i+c]+buffer[i+c]/Math.max(.38,buffer[i+3]);
    }
  }
  function prepare(frames,jump){
    if(!Array.isArray(frames)||frames.length<3||!jump?.points?.length)return null;
    const {takeoff,landing:end,flight}=jump;
    const {width:w,height:h}=frames[0]?.canvas||frames[0]||{};
    if(!(w>=96&&h>=128&&flight>0&&end>takeoff&&frames[0].t<=takeoff&&frames.at(-1)?.t>=end))return null;
    if(w*h>1280*720||frames.some((f,i)=>!Number.isFinite(f?.t)||(i&&f.t<=frames[i-1].t)||(f.canvas||f).width!==w||(f.canvas||f).height!==h||(!f.canvas&&f.data?.length!==w*h*4)))return null;
    const scale=h/(jump.frameHeight||h);
    const floor=jump.floor*scale;
    if(!(floor>.45*h&&floor<h)||!jump.points.every(p=>Number.isFinite(p?.x)))return null;
    const cx=jump.points.map(p=>p.x*scale).sort((a,b)=>a-b)[jump.points.length>>1];
    const air=frames.filter(f=>f.t>=takeoff&&f.t<=end);
    if(air.length*w*h>12e6)return null;
    const models=air.map(f=>fit(f,cx,floor));
    if(models.length<3||models.some(m=>!m))return null;
    const apex=models.reduce((a,b)=>Math.max(a.bind.leftToe.y,a.bind.rightToe.y)<Math.max(b.bind.leftToe.y,b.bind.rightToe.y)?a:b);
    const floorData=read(apex.frame).data,floorY=Math.max(apex.bind.leftToe.y,apex.bind.rightToe.y)+2;
    for(const model of models){
      model.floorData=floorData;
      model.floorY=floorY;
      model.com=model.bones.reduce((y,[a,b,m])=>y+m*(model.bind[a].y+model.bind[b].y)/2,0);
    }
    const rise=floor-Math.min(...models.map(m=>(m.bind.leftToe.y+m.bind.rightToe.y)/2));
    if(!(rise>.03*h&&rise<.23*h))return null;
    const speed=p=>clamp(Number.isFinite(p)?p:1,.75,1.35);
    const landing=p=>takeoff+flight*speed(p);
    const duration=p=>frames.at(-1).t+landing(p)-end;
    const nearest=(arr,t,time)=>arr.reduce((a,b)=>Math.abs(time(a)-t)<=Math.abs(time(b)-t)?a:b);
    function sample(t,power){
      const p=speed(power),land=landing(p),phase=clamp((t-takeoff)/(flight*p));
      const sourceTime=t<takeoff?t:t>land?t-land+end:takeoff+phase*flight;
      const frame=nearest(frames,sourceTime,f=>f.t);
      const model=nearest(models,sourceTime,m=>m.frame.t);
      const arc=4*phase*(1-phase),dy=rise*(1-p*p)*arc;
      // When source textures repeat or skip, remove their sampled vertical
      // motion before applying the continuous ballistic displacement.
      const correction=p===1?0:apex.com+rise*(1-arc)-model.com;
      const joints=articulate(model,dy+correction,(p-1)*arc/.35);
      return {frame,model,pose:{sourceTime,landing:land,phase,joints,dy,centerY:model.com+dy+correction,airborne:t>=takeoff&&t<=land}};
    }
    let image,buffer,canvas;
    function draw(ctx,t,power=1){
      const {frame,model,pose}=sample(t,power);
      const altered=pose.airborne&&speed(power)!==1;
      if(!altered&&frame.canvas)ctx.drawImage(frame.canvas,0,0,ctx.canvas.width,ctx.canvas.height);
      else{
        image??=ctx.createImageData(w,h);
        if(altered)render(model,pose.joints,image,buffer??=new Float32Array(w*h*4));
        else image.data.set(frame.data);
        if(ctx.canvas.width===w&&ctx.canvas.height===h)ctx.putImageData(image,0,0);
        else{
          if(!canvas){canvas=document.createElement('canvas');canvas.width=w;canvas.height=h}
          canvas.getContext('2d').putImageData(image,0,0);ctx.drawImage(canvas,0,0,ctx.canvas.width,ctx.canvas.height);
        }
      }
      return pose;
    }
    return {draw,pose:(t,power)=>sample(t,power).pose,duration,landing,rise};
  }
  globalThis.prepareAthlete=function prepareAthlete(frames,jump){
    try{return prepare(frames,jump)}catch(e){if(['SecurityError','InvalidStateError'].includes(e.name))return null;throw e}
  };
})();
