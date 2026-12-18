// const bridge = createBridge(still, scene, reg, order, sampleId); // 'pool' | 'second'
// Use bridge.angle for initial aim when available. Inside matte.end's callback:
// if (!(a.round===1 && a.bridge?.draw(ctx,a.layout,turn,relative,pull?.amount??turn.draw??0))) drawCue(...);
(() => {
 'use strict';
 // Hand-traced in the 1000 × 528 source frames at the start of the stroke.
 // Angles are table-space directions whose projected, elevated shaft meets
 // the finger opening. The two cameras have different registrations.
 const shots={
  pool:{angle:-2.45,x:193,y:325,left:0,right:161,
   shape:'M-20 -20 H53 L52 75 L128 231 L151 281 L155 326 L98 332 L54 293 L50 548 H-20 Z',
   front:'M113 276 Q110 284 111 290 L90 550 H1020 V-20 H140 Z'},
  second:{angle:.60,x:501.5,y:291,left:538,right:1000,
   shape:'M544 344 L551 294 L600 285 L650 297 L662 199 L728 178 L800 225 L922 221 L1020 282 V508 L900 506 L653 426 L600 365 Z',
   front:'M-20 -20 H580 L564 307 Q560 311 562 318 L539 545 H-20 Z'}
 };
 globalThis.createBridge=function createBridge(still,scene,reg,order,sampleId){
  const shot=shots[sampleId];
  if(!shot||!Object.hasOwn(shots,sampleId)||order[0]!==0||still.width!==1000||still.height!==528)return null;
  const [x,y]=scene.balls[0];
  if(Math.hypot(x-shot.x,y-shot.y)>2)return null;
  // Cut out every source sphere, including shadows and compressed edges.
  const {angle,left,right}=shot;
  const layer=document.createElement('canvas');layer.width=right-left;layer.height=still.height;
  const mask=layer.getContext('2d'),front=new Path2D(shot.front);
  mask.translate(-left,0);
  mask.filter='blur(4px)';mask.fill(new Path2D(shot.shape));mask.filter='none';
  mask.globalCompositeOperation='destination-out';
  for(const [u,v,r] of scene.balls){mask.beginPath();mask.arc(u,v,r*2.1,0,Math.PI*2);mask.fill()}
  mask.globalCompositeOperation='source-in';mask.drawImage(still,0,0);
  const [ox,oy]=reg.layout[0];
  return {angle,draw(ctx,layout,turn,t,pull=0){
   const [a,b]=layout[0],delta=turn.angle-angle;
   if(t>=.42||turn.side!==0||Math.cos(delta)<Math.cos(.027)||Math.hypot(a-ox,b-oy)>1e-6)return false;
   // Keep the rear shaft and hand exactly where photographed. Reveal the
   // sliding front section only on the ball side of the index finger.
   const fade=Math.min(1,Math.max(0,(t-.105)/.11));
   if(fade===1)return true;
   ctx.save();
   ctx.globalAlpha*=1-fade*fade*(3-2*fade);
   ctx.drawImage(layer,left,0);ctx.clip(front);
   // Leave a visible gap even when foreshortening hides the normal rest
   // distance. The stroke function drops this offset before acceleration.
   const rest=sampleId==='second' ? .105 : .07;
   drawCue(ctx,reg,layout,turn.angle,turn.power,turn.side,t,rest+(1-rest)*pull);
   ctx.restore();return true;
  }};
 };
})();
