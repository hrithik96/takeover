// Adjust launch velocity, preserving the detected physical takeoff time.
function jumpEngine(rig,jump,start){
 const apex=jump.takeoff+jump.flight*.5;
 const scale=out.height/jump.frameHeight;
 const floor=jump.floor*scale,rise=rig.rise*out.height/jump.renderHeight;
 const center=jump.points.reduce((sum,p)=>sum+p.x,0)/jump.points.length*scale;
 const x=clamp(center+out.height*.32,out.width*.1,out.width*.91);
 const speed=y=>clamp(Math.sqrt(Math.max(0,(floor-y)/rise)),.75,1.35);
 const headline=p=>Math.round(jump.height*p*p*100)+' cm estimated rise · '+(jump.flight*p).toFixed(2)+' s airborne';
 return {initial:[x,floor-rise*1.16**2],photo:true,title:'Change the jump',
  label:'Drag the gold marker up or down. Release to compare a simulated jump with the recording.',
  aim(c,_,y){
   const p=speed(y),at=floor-rise*p*p;
   rig.draw(c,jump.takeoff+(apex-jump.takeoff)*p,p);
   put('title',headline(p));
   c.save();c.lineWidth=2;c.strokeStyle='#152033';c.beginPath();c.moveTo(x,floor);c.lineTo(x,floor-rise*1.35**2);c.stroke();
   c.beginPath();c.arc(x,at,Math.max(6,out.height*.022),0,2*PI);c.fillStyle='#ffda79';c.fill();c.stroke();c.restore()
  },
  simulate(_,y){
   const p=speed(y);
   return {duration:rig.duration(p)-start,result:headline(p),draw:(c,t)=>rig.draw(c,start+t,p)}
  }};
}
$('changeJump').onclick=async()=>{
 if(mode!=='watch'||!activity?.jump)return;
 const a=activity,j=a.jump;
 if(!a.engine){
  const saved=clip.currentTime;
  stop();mode='preparing';layoutStage();controls('Fitting the jump…','Checking the silhouette from takeoff to landing.');
  try{
   const frames=await sampleWindow((j.takeoff+j.landing)/2,j.flight+.56,Math.min(out.width,640),30);
   if(activity!==a)return;
   j.renderHeight=frames[0].height;
   const rig=prepareAthlete(frames,j);
   if(!rig)throw Error('Incompatible pose');
   a.t=frames[0].t;a.engine=jumpEngine(rig,j,a.t);
  }catch{
   if(activity===a){watch(saved);put('tip','The outline changed too much to redraw this jump. You can still review the airtime.');show('changeJump',false)}
   return;
  }
 }
 begin();setSpeed(.5)
};
