/* Image-based ball compositor. Coordinates and radii are in source pixels.
   The plate supplies the light field and is read only at initialization. */
(() => {
  'use strict';
  const clamp = x => Math.max(0, Math.min(1, x));
  const smooth = (a,b,x) => { const u=clamp((x-a)/(b-a)); return u*u*(3-2*u); };
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const norm = a => {const d=Math.hypot(...a);return a.map(x=>x/d);};
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const combine = (v,a,b,c) => [0,1,2].map(i=>v[0]*a[i]+v[1]*b[i]+v[2]*c[i]);
  const sphere = (u,v) => [u,v,Math.sqrt(Math.max(0,1-u*u-v*v))];
  // Local frame: X away from the viewer, Y to their left, Z vertical.
  function basis(x,y,width,height) {
    const az=Math.atan((x/width-.5)/1.72);
    const elev=.553+(y/height-.5)*.24;
    const toward=[-Math.cos(elev)*Math.cos(az),Math.cos(elev)*Math.sin(az),Math.sin(elev)];
    const right=[-Math.sin(az),-Math.cos(az),0];
    return [right,cross(right,toward),toward];
  }
  function rotate(v,q){
    const [a,b,c,w]=q, [x,y,z]=v;
    const tx=2*(b*z-c*y), ty=2*(c*x-a*z), tz=2*(a*y-b*x);
    return [x+w*tx+b*tz-c*ty,y+w*ty+c*tx-a*tz,z+w*tz+a*ty-b*tx];
  }
  function surface(w,h){
    const canvas=document.createElement('canvas');
    canvas.width=w; canvas.height=h;
    return [canvas,canvas.getContext('2d')];
  }
  globalThis.buildBalls = function buildBalls(stillCanvas,scene){
    const W=stillCanvas.width,H=stillCanvas.height;
    if(!W||!H||scene.balls.length!==3)throw Error('Expected a paused frame and three ball centers.');
    const pixels=stillCanvas.getContext('2d').getImageData(0,0,W,H).data;
    function rgb(x,y,k){
      x=Math.max(0,Math.min(W-1.001,x-.5));y=Math.max(0,Math.min(H-1.001,y-.5));
      const i=Math.floor(x),j=Math.floor(y),dx=x-i,dy=y-j,p=4*(j*W+i)+k;
      return (1-dy)*(pixels[p]*(1-dx)+pixels[p+4]*dx)+dy*(pixels[p+4*W]*(1-dx)+pixels[p+4*W+4]*dx);
    }
    const sample=(i,u,v,k)=>{const [x,y,r]=scene.balls[i];return rgb(x+r*u,y+r*v,k);};
    // Estimate a soft shadow from the white ball's unobstructed contact zone.
    // Mirror its visible half around the contact line, retaining cloth detail.
    const [shadow,sh]=surface(144,88),sd=sh.createImageData(144,88);
    const cloth=[0,1,2].map(k=>(sample(1,-1.95,1,k)+sample(1,1.95,1,k))*.5);
    for(let j=0;j<88;j++)for(let i=0;i<144;i++){
      const u=(i+.5-72)/32,v=(j+.5-44)/32;
      const s=1.064+Math.abs(v)*.84, gain=smooth(2.2,1.16,Math.abs(u))*smooth(.87,.16,Math.abs(v));
      const k=4*(i+j*144);
      const a=clamp(1-sample(1,u,s,2)/Math.max(40,cloth[2]));
      const fit=.8*Math.exp(-u*u*1.57-v*v*8.5)+.15*Math.exp(-u*u*.64-v*v*4);
      sd.data[k]=0;sd.data[k+1]=7;sd.data[k+2]=18;
      sd.data[k+3]=Math.round(255*clamp(.68*a+.32*fit)*gain);
    }
    sh.putImageData(sd,0,0);
    // A small supersampled irradiance map retains the camera's natural
    // highlight, chroma subsampling and focus. Paint moves, illumination stays.
    const size=76, radius=32, n=size*size;
    const normals=new Float32Array(n*3);
    const points=[];
    for(let i=0;i<n;i++){
      const u=(i%size+.5-size/2)/radius, v=(Math.floor(i/size)+.5-size/2)/radius;
      const [a,b,c]=sphere(u,v);
      normals[3*i]=a;normals[3*i+1]=b;normals[3*i+2]=c;
      if(u*u+v*v<.992)points.push(i);
    }
    // Detect small dark spots relative to a ring of neighbours on the ball.
    // Only keep mutually near-orthogonal candidates on a projected sphere.
    function measure(id) {
      if(id===2) return [];
      const value=(u,v)=>sample(id,u,v,0)*.34+sample(id,u,v,1)*.56+sample(id,u,v,2)*.10;
      const candidates=[];
      for(let j=-15;j<=15;j++)for(let i=-15;i<=15;i++){
        const u=i/16,v=j/16;
        if(u*u+v*v>.806)continue;
        let surrounding=0,count=0;
        for(let r=0;r<16;r++){
          const a=r*Math.PI/8,X=u+.232*Math.cos(a),Y=v+.232*Math.sin(a);
          if(X*X+Y*Y<.86){surrounding+=value(X,Y);count++;}
        }
        if(count<8)continue;
        const center=value(u,v),contrast=surrounding/count-center;
        if(contrast<=20)continue;
        // Both sides of a spot are brighter along several diameters.
        // A dark limb or straight cushion edge fails this test.
        let best=0,second=0;
        for(let j=0;j<8;j++){
          const a=j*Math.PI/8,U=.22*Math.cos(a),V=.22*Math.sin(a);
          const peak=Math.min(value(u+U,v+V),value(u-U,v-V))-center;
          if(peak>best){second=best;best=peak;}
          else if(peak>second)second=peak;
        }
        if(second>5)candidates.push({u,v,score:Math.min(contrast,second*2.8),
          depth:contrast/(center+contrast),n:sphere(u,v)});
      }
      const marks=[];
      for(const m of candidates.sort((a,b)=>b.score-a.score)){
        if(!marks.length&&m.score<32)break;
        if(marks.every(l=>Math.abs(dot(l.n,m.n))<.34))marks.push(m);
        if(marks.length===3)break;
      }
      return marks;
    }
    const state=scene.balls.map(([x,y,r],id)=>{
      const [layer,g]=surface(size,size), frame=g.createImageData(size,size);
      // Estimate the original axes from two visible markings on each cue
      // ball. Opposite poles are paired and all three axes are perpendicular.
      const marks=measure(id);
      const a=marks[0]?.n||[0,0,1];
      const b=marks[1]?.n||[0,1,0];
      const c=norm(cross(a,b));
      const axes=[a,cross(c,a),c].map(v=>combine(v,...basis(x,y,W,H)));
      // A foreground rail can cover the lower hemisphere. Estimate the
      // visible fraction from the first persistent red-to-blue transition.
      let lip=1;
      if(id===2){
        const blue=v=>sample(2,0,v,2)>sample(2,0,v,0);
        for(let j=1;j<=25;j++)if(blue(j/32)&&blue((j+1)/32)){
          lip=j/32;break;
        }
      }
      const join=Math.max(-.12,lip-.22);
      const incident=v=>(sample(1,-.21,v,1)+sample(1,.21,v,1))*.5;
      const ref=Math.max(45,incident(join));
      for(let i=0;i<n;i++){
        const u=normals[3*i],v=normals[3*i+1],d=Math.sqrt(u*u+v*v);
        const opacity=smooth(1.127,.905,d);
        if(!opacity)continue;
        const uc=Math.min(.935,Math.abs(u));
        for(let k=0;k<3;k++){
          let value=sample(id,u,v,k);
          if(id<2){
            for(const m of marks){
              const repair=smooth(.315,.135,Math.hypot(u-m.u,v-m.v));
              if(!repair)continue;
              const bound=Math.sqrt(Math.max(.001,.82-v*v));
              const s=(m.u>0?-1:1)*Math.min(bound,.706,Math.max(.19,uc));
              value+=(sample(id,s,v,k)-value)*repair;
            }
            // Repair the cue if it touches the silhouette.
            if(id===0){
              const cut=smooth(.79,.96,-u)*smooth(.415,.188,Math.abs(v+.033));
              value+=(sample(0,uc,v,k)-value)*cut;
            }
          }else if(lip<1&&v>join-.09){
            // Continue the last clear latitude around a sphere. Transfer
            // the white ball's measured shading to the red lacquer, pulling
            // the edges inward and retaining reflected blue cloth at grazing
            // angles. This avoids a flat band or a second overhead glint.
            const slope=Math.sqrt((1-join*join)/Math.max(.012,1-v*v));
            const lateral=Math.sign(u)*Math.min(.93,uc*slope);
            const ring=sample(2,lateral,join,k);
            const shade=clamp(incident(Math.min(.98,v))/ref);
            const rim=smooth(.78,1.05,d)*(.28+.72*uc);
            const body=ring*(.055+.945*shade)+[0,9,23][k]*(1-shade);
            const fill=body+rim*(cloth[k]*.55-body*.55);
            value+=(fill-value)*smooth(join-.09,join+.08,v);
          }
          frame.data[4*i+k]=value;
        }
        frame.data[4*i+3]=Math.round(255*opacity);
      }
      g.putImageData(frame,0,0);
      const ink=marks.length?Math.max(.26,Math.min(.58,marks[0].depth)):0;
      return {layer,g,frame,base:frame.data.slice(),axes,ink};
    });
    // Average the exposure samples on a reusable local tile. 'lighter'
    // adds premultiplied samples, so the opaque centre stays opaque. Blending
    // faint copies directly on the table would leave a translucent trail.
    const [tile,paint]=surface(144,116),[exposure,acc]=surface(208,180);
    const stamp=(g,layer,x,y,r)=>{
      g.drawImage(shadow,x-2.25*r,y+(1.044-1.375)*r,4.5*r,2.75*r);
      const half=r*size/(2*radius);
      g.drawImage(layer,x-half,y-half,2*half,2*half);
    };
    return function drawBall(ctx,index,x,y,r,q=[0,0,0,1],dx=0,dy=0){
      if(!state[index]||!Number.isFinite(x+y+r)||r<=0)return;
      const {layer,g,frame,base,axes,ink}=state[index];
      // dx and dy are source pixels travelled in a 1/60 second exposure.
      // Bound an anomalous displacement to the tile's one-diameter margin.
      const distance=Math.hypot(dx,dy);
      const span=Number.isFinite(distance)?Math.min(distance/r,1.94):0;
      if(ink){
        const basisNow=basis(x,y,W,H);
        const [a,b,c]=axes.map(v=>{const u=rotate(v,q);return basisNow.map(k=>dot(u,k));});
        const dest=frame.data;
        dest.set(base);
        for(let j=0;j<points.length;j++){
          const i=points[j],k=3*i, u=normals[k],v=normals[k+1],w=normals[k+2];
          const m=Math.max(Math.abs(a[0]*u+a[1]*v+a[2]*w),Math.abs(b[0]*u+b[1]*v+b[2]*w),Math.abs(c[0]*u+c[1]*v+c[2]*w));
          if(m<.956)continue;
          // Apparent size includes the lens point-spread function. Limbs
          // soften near grazing incidence rather than crossing the silhouette.
          const gain=ink*Math.exp((m-1)*124)*smooth(.05,.46,w);
          const z=4*i, amount=gain*(.4*base[z]+.6*base[z+1]);
          dest[z]-=amount*.88;dest[z+1]-=amount;dest[z+2]-=amount*.94;
        }
        g.putImageData(frame,0,0);
      }
      if(span<.035){stamp(ctx,layer,x,y,r);return;}
      paint.clearRect(0,0,tile.width,tile.height);
      stamp(paint,layer,72,38,radius);
      acc.clearRect(0,0,exposure.width,exposure.height);
      acc.globalCompositeOperation='lighter';
      // Choose divisors of 255 for exact opaque coverage in 8-bit canvases.
      const taps=span<.18?3:span<.35?5:15;
      acc.globalAlpha=1/taps;
      const step=radius*span/(taps*distance);
      for(let j=0;j<taps;j++){
        const t=(j-(taps-1)*.5)*step;
        acc.drawImage(tile,32+dx*t,32+dy*t);
      }
      const scale=r/radius;
      ctx.drawImage(exposure,x-104*scale,y-70*scale,208*scale,180*scale);
    };
  };
})();
