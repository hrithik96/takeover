// A user-selected track belongs to this interaction only. Keep the automatic
// analysis (including any saved simulation) intact when leaving the tool.
let pointSession=null;
const pointCSV=document.createElement('button');
pointCSV.id='pointCSV';pointCSV.textContent='Save CSV';pointCSV.hidden=true;
const followCamera=document.createElement('button');
followCamera.id='followCamera';followCamera.hidden=true;
$('back').before(followCamera,pointCSV);
function releasePoint(){
 const id=pointSession?.pointer;
 if(id==null)return;
 pointSession.pointer=null;$('stage').classList.remove('pulling');
 if(out.hasPointerCapture(id))out.releasePointerCapture(id)
}
function cleanupPoint(){
 if(!pointSession)return;
 releasePoint();stopCamera();
 if(pointSession.preview)pointSession.preview.width=pointSession.preview.height=1;
 pointSession=null;
 followCamera.hidden=pointCSV.hidden=true;$('stage').classList.remove('grab');
 out.setAttribute('aria-label','Interactive video frame');
 ctx.clearRect(0,0,out.width,out.height);show('powerRead',false)
}
function leavePoint(play){
 const t=play?pointSession.path[pointSession.index].t:pointSession.start;
 watch(t,play);
 
 if(!play)$('track').focus({preventScroll:true})
}
// A symmetric filter smooths camera motion without a trailing delay. Keep
// the point within the middle half of the crop unless we hit a source edge.
function planCamera(path){
 for(const p of path){
  let x=0,y=0,total=0;
  for(const q of path){
   const weight=Math.exp(-.5*((q.t-p.t)/.09)**2);
   x+=weight*q.x;y+=weight*q.y;total+=weight
  }
  const origin=(mean,point,size)=>clamp(clamp(mean,point-size/8,point+size/8)-size/4,0,size/2);
  p.left=origin(x/total,p.x,out.width);p.top=origin(y/total,p.y,out.height)
 }
}
function paintCamera(source,w,h,scale){
 const {path,index,playing}=pointSession;
 const t=playing&&!clip.seeking?clamp(clip.currentTime,path[0].t,path.at(-1).t):path[index].t;
 const i=t<path[index].t?Math.max(0,index-1):index;
 const a=path[i],b=path[i+1]||a,u=a===b?0:clamp((t-a.t)/(b.t-a.t),0,1);
 const mix=k=>a[k]+(b[k]-a[k])*u,left=mix('left'),top=mix('top');
 const sw=source.videoWidth||source.width,sh=source.videoHeight||source.height;
 ctx.drawImage(source,left*sw/w,top*sh/h,sw/2,sh/2,0,0,w,h);
 const x=2*(mix('x')-left),y=2*(mix('y')-top);
 ctx.shadowColor='#000c';ctx.shadowBlur=3*scale;
 dot(x,y,15*scale,'#ffda79',2*scale);
 ctx.fillStyle='#0008';ctx.fillRect(0,h-4*scale,w,4*scale);
 ctx.fillStyle='#ffda79';ctx.fillRect(0,h-4*scale,w*(t-path[0].t)/(path.at(-1).t-path[0].t),4*scale)
}
function cameraControls(){
 const s=pointSession;
 followCamera.setAttribute('aria-pressed',String(s.follow));
 followCamera.textContent=s.follow?'Full frame':'Follow camera';
 label(s.follow?'Follow camera · 2×':'Estimated track');
 const tip=s.follow?'Drag left or right to scrub. Arrow keys step through samples. The crop follows the estimated position.':'Click a position or use arrow keys to seek. Check the ring against the video for drift.';
 const action=s.follow?(s.playing?'Pause':s.index===s.path.length-1?'Replay track':s.resume?'Resume':'Play track'):'Play from here';
 controls(s.follow?'Follow the selected detail':'Drag along the trail',tip,action,'Back');
 out.setAttribute('aria-label',tip+' Enter controls playback. Escape goes back.')
}
function stopCamera(){
 const s=pointSession;
 if(!s?.playing)return;
 s.playing=false;s.resume=true;cancelAnimationFrame(s.raf);clip.pause();cameraControls()
}
function toggleCameraPlayback(){
 const s=pointSession;
 if(s.playing){stopCamera();seekPoint(s.index);return}
 if(!s.resume||s.index===s.path.length-1)s.index=0;
 s.pending=false;clip.currentTime=s.path[s.index].t;clip.playbackRate=speed;
 s.playing=true;cameraControls();
 function tick(){
  if(s!==pointSession||!s.playing)return;
  if(!clip.seeking){
   if(clip.ended||clip.currentTime>=s.path.at(-1).t){stopCamera();seekPoint(s.path.length-1);return}
   while(s.index+1<s.path.length&&clip.currentTime>=(s.path[s.index].t+s.path[s.index+1].t)/2)s.index++;
   paintPoint()
  }
  s.raf=requestAnimationFrame(tick)
 }
 clip.play().catch(()=>{if(s===pointSession&&s.playing&&clip.paused){stopCamera();put('tip','Playback stopped. You can still drag through the track.')}});
 tick()
}
followCamera.onclick=()=>{
 const s=pointSession;
 stopCamera();s.follow=!s.follow;s.resume=false;cameraControls();seekPoint(s.index);
 out.focus({preventScroll:true})
};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&pointSession?.playing){stopCamera();seekPoint(pointSession.index)}});
function paintPoint(){
 const {path,index,cursor,preview}=pointSession;
 const w=out.width,h=out.height,b=out.getBoundingClientRect();
 const scale=1/Math.max(.01,Math.min(b.width/w,b.height/h));
 ctx.clearRect(0,0,w,h);ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
 ctx.shadowColor='#000c';ctx.shadowBlur=3*scale;
 if(path){
  // During a seek, show the sampled frame under its own marker immediately.
  put('powerRead',path[index].t.toFixed(3)+' s · Sample '+(index+1)+' of '+path.length);show('powerRead');
  if(clip.seeking||clip.readyState<2){
   preview.getContext('2d').putImageData(path[index].image,0,0);
   if(!pointSession.follow)ctx.drawImage(preview,0,0,w,h)
  }
  if(pointSession.follow){
   ctx.shadowBlur=0;
   paintCamera(clip.seeking||clip.readyState<2?preview:clip,w,h,scale);ctx.restore();return
  }
  ctx.beginPath();ctx.lineWidth=2.5*scale;ctx.strokeStyle='#ffda79';
  for(let i=0;i<=index;i++)ctx.lineTo(path[i].x,path[i].y);
  ctx.stroke();ctx.beginPath();ctx.setLineDash([2*scale,5*scale]);ctx.strokeStyle='#fff';
  for(let i=index;i<path.length;i++)ctx.lineTo(path[i].x,path[i].y);
  ctx.stroke();ctx.setLineDash([]);
 }
 const {x,y}=path?path[index]:cursor;
 dot(x,y,12*scale,'#ffda79',2.5*scale);dot(x,y,2*scale,'#fff',2*scale);ctx.restore()
}
function choosePoint(){
 if(mode!=='watch'||scan||!Number.isFinite(clip.duration))return;
 stop();mode='point';layoutStage();show('overlay');out.tabIndex=0;
 pointSession={start:clip.currentTime,cursor:{x:out.width/2,y:out.height/2}};
 out.setAttribute('aria-label','Move the ring with arrow keys. Shift moves faster. Press Enter to track or Escape to cancel.');
 label('Track a point');controls('Pick a detail to follow','Choose a clear detail midway through the movement. Tap it or move the ring with arrow keys and press Enter.','','Cancel');
 paintPoint();out.focus({preventScroll:true})
}
$('track').onclick=choosePoint;
async function tracePoint(x,y){
 const session=pointSession;
 if(session.busy||session.path)return;
 session.cursor={x,y};session.busy=true;paintPoint();
 controls('Following the point…','Checking nearby frames in both directions.','','Cancel');
 try{
  const frames=await sampleWindow(session.start,3,320,24);
  if(session!==pointSession)return;
  if(!frames?.length)throw Error('No samples');
  const {width,height}=frames[0],sx=out.width/width,sy=out.height/height;
  let seed=0;
  for(let i=1;i<frames.length;i++)if(Math.abs(frames[i].t-session.start)<Math.abs(frames[seed].t-session.start))seed=i;
  const samples=followPoint(frames,seed,x/sx,y/sy);
  if(!samples?.length){
   controls('Try another detail','Choose a textured mark away from the image edge. A smooth area can be hard to follow.','','Cancel');return
  }
  const byTime=new Map(frames.map(f=>[f.t,f]));
  session.preview=canvas(width,height);
  session.path=samples.map(p=>({t:p.t,x:p.x*sx,y:p.y*sy,image:byTime.get(p.t)}));
  const path=session.path;
  session.index=path.findIndex(p=>p.t===frames[seed].t);
  session.width=width;session.height=height;
  planCamera(path);session.follow=false;
  $('stage').classList.add('grab');followCamera.hidden=pointCSV.hidden=false;
  cameraControls();
  seekPoint(session.index)
 }catch{
  if(session===pointSession)controls('Could not read this moment','Go back and scrub to another part of the video.','','Back')
 }finally{session.busy=false}
}
function seekPoint(index){
 const s=pointSession;
 const wasEnd=s.index===s.path.length-1;
 s.index=clamp(index,0,s.path.length-1);
 if(s.follow&&wasEnd!==(s.index===s.path.length-1))cameraControls();
 const t=s.path[s.index].t;
 // Coalesce fast drags so the decoder can finish the current seek.
 s.pending=clip.seeking;
 if(!s.pending&&Math.abs(clip.currentTime-t)>.0005)clip.currentTime=t;
 paintPoint()
}
clip.addEventListener('seeked',()=>{
 if(pointSession?.pending)seekPoint(pointSession.index);
 else if(pointSession?.path)paintPoint()
});
function movePoint([x,y]){
 const {path,index}=pointSession;
 if(pointSession.follow){seekPoint(Math.round((path.length-1)*x/out.width));return}
 let best=index,distance=Infinity;
 for(let i=0;i<path.length;i++){
  // Prefer nearby times where two branches of a path overlap.
  const d=Math.hypot(path[i].x-x,path[i].y-y)+Math.abs(i-index)*out.width*.0001;
  if(d<distance){best=i;distance=d}
 }
 if(best!==index)seekPoint(best)
}
out.addEventListener('pointerdown',e=>{
 const s=pointSession;
 if(!s||!e.isPrimary||e.button!==0)return;
 const p=canvasPoint(e);if(!p)return;
 e.preventDefault();e.stopImmediatePropagation();out.focus({preventScroll:true});
 if(!s.path){tracePoint(...p);return}
 if(s.follow){stopCamera();s.resume=true;cameraControls()}
 s.pointer=e.pointerId;out.setPointerCapture(e.pointerId);$('stage').classList.add('pulling');movePoint(p)
},true);
out.addEventListener('pointermove',e=>{if(pointSession?.pointer===e.pointerId)movePoint(canvasPoint(e,true))});
for(const name of ['pointerup','pointercancel','lostpointercapture'])out.addEventListener(name,e=>{
 if(pointSession?.pointer!==e.pointerId)return;
 if(name==='pointerup')movePoint(canvasPoint(e,true));releasePoint()
});
out.addEventListener('keydown',e=>{
 const s=pointSession;
 if(!s||!['Escape','Enter','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
 e.preventDefault();e.stopImmediatePropagation();
 if(e.key==='Escape'){leavePoint(false);return}
 if(s.busy)return;
 const p=s.cursor;
 if(e.key==='Enter'){if(s.follow)toggleCameraPlayback();else if(s.path)leavePoint(true);else tracePoint(p.x,p.y);return}
 const step=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
 if(s.path){
  if(s.follow){stopCamera();s.resume=true;cameraControls()}
  seekPoint(s.index+step);return
 }
 const delta=step*(e.shiftKey?10:1)*out.width/320;
 if(['ArrowLeft','ArrowRight'].includes(e.key))p.x=clamp(p.x+delta,0,out.width);
 else p.y=clamp(p.y+delta,0,out.height);
 paintPoint()
},true);
for(const id of ['back','primary'])$(id).addEventListener('click',e=>{
 if(!pointSession)return;
 e.stopImmediatePropagation();
 if(id==='primary'&&pointSession.follow)toggleCameraPlayback();else leavePoint(id==='primary')
},true);
pointCSV.onclick=()=>{
 const {path,width,height}=pointSession;
 const rows=['time_s,analysis_width_px,analysis_height_px,tracked_x,tracked_y'];
 for(const p of path)rows.push([p.t,width,height,p.x*width/out.width,p.y*height/out.height].join(','));
 const a=document.createElement('a');a.download='takeover-point.csv';
 a.href=URL.createObjectURL(new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
};
