// Inject into the player closure. Keep the original decoder as the clock so
// stalls, pausing and frame inspection never advance the simulated pendulum.
let tetherDispose=null;
function cleanupTether(){tetherDispose?.();tetherDispose=null}
$('tether').onclick=async()=>{
 if(mode!=='watch')return;
 stop();clearExtra();mode='tether';layoutStage();
 const origin=clip.currentTime,scale=1200/Math.max(out.width,out.height);
 const surface=canvas(Math.round(out.width*scale),Math.round(out.height*scale));
 const w=surface.width,h=surface.height,g=surface.getContext('2d');
 if($('stage').getBoundingClientRect().top<0)$('stage').scrollIntoView({block:'start'});
 surface.id='tetherView';surface.tabIndex=0;surface.setAttribute('role','application');
 surface.setAttribute('aria-label','Move the pivot with arrow keys and press Enter to attach. Then adjust the pull with left and right and press Enter to release. Escape closes.');
 $('stage').append(surface);
 const panel=document.createElement('div');panel.className='row';panel.style.margin='12px 0';
 $('stage').after(panel);
 function button(text,click){
  const b=document.createElement('button');b.textContent=text;b.className='small';b.onclick=click;panel.append(b);return b;
 }
 const launch=button('Release',play),compareBob=button('Show original',()=>{
  original=!original;compareBob.textContent=original?'Show swing':'Show original';
  surface.style.cursor=original?'default':'grab';label(original?'Recorded video':'Simulated pendulum',!original);draw();
 });
 const reset=button('Move pivot',pick);
 const suggest=button('Suggest a pivot',()=>{
  cursor=candidates.shift();suggest.hidden=!candidates.length;draw();attach(cursor);
 });
 const meter=document.createElement('span');meter.className='mono';meter.style.minWidth='22ch';panel.append(meter);
 button('Done',()=>watch(clip.currentTime));
 let live=true,frames,seed,path,states,raf,drag=null,original=false,angle=0,length;
 let cursor=[w/2,h*.4],candidates=[];
 tetherDispose=()=>{
  live=false;cancelAnimationFrame(raf);clip.pause();clip.playbackRate=speed;
  clip.removeEventListener('seeked',draw);clip.removeEventListener('pause',draw);
  panel.remove();surface.remove();surface.width=surface.height=1;
 };
 clip.addEventListener('seeked',draw);clip.addEventListener('pause',draw);
 function pick(){
  clip.pause();cancelAnimationFrame(raf);path=states=null;original=false;drag=null;
  if(clip.currentTime!==origin)clip.currentTime=origin;
  suggest.hidden=!candidates.length;surface.style.cursor='crosshair';launch.hidden=compareBob.hidden=reset.hidden=true;
  compareBob.textContent='Show original';meter.textContent='';label('Swing · choose a pivot',true);
  controls('Where should the pendulum hang?','Pick a distinct corner or marking with room below it. You can also use the arrow keys and Enter.');draw();
 }
 function ring(x,y,r,fill,stroke,width){
  g.beginPath();g.arc(x,y,r,0,2*PI);g.fillStyle=fill;g.fill();g.lineWidth=width;g.strokeStyle=stroke;g.stroke();
 }
 function draw(){
  g.clearRect(0,0,w,h);
  const unit=clamp(Math.min(w,h)/240,1,4);
  if(!states){
   if(frames){ring(...cursor,7*unit,'#0b192852','#fff',unit);ring(...cursor,2*unit,'#ffda79','#162435',unit*.65)}
   return;
  }
  const t=clamp(clip.currentTime,path[0].t,path.at(-1).t);
  let i=states.length-1;while(i&&states[i].t>t)i--;
  const s=states[i];
  const deg=Math.round(Math.atan2(s.x-s.px,s.y-s.py)*180/PI);
  meter.textContent=(t-path[0].t).toFixed(2)+' / '+(path.at(-1).t-path[0].t).toFixed(2)+' s'+(original?'':`  ·  ${deg}°`);
  launch.textContent=clip.paused?(t>=path.at(-1).t-.01?'Replay':i?'Resume':'Release'):'Pause';
  if(original)return;
  g.save();g.lineCap='round';g.lineJoin='round';
  // Ghost arc at rest and a fading history during the swing.
  if(i===0){
   g.setLineDash([2*unit,4*unit]);g.beginPath();g.arc(s.px,s.py,length,0,PI);g.strokeStyle='#ffffffc9';g.lineWidth=unit;g.stroke();g.setLineDash([]);
  }
  g.shadowColor='#041321cc';g.shadowBlur=unit*2;
  for(let j=i;j>0&&t-states[j].t<.62;j-=4){
   const a=states[j],b=states[Math.max(0,j-4)];
   g.globalAlpha=.9*(1-(t-a.t)/.62);g.strokeStyle='#ffda79';g.lineWidth=unit*2;
   g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke();
  }
  g.globalAlpha=1;g.beginPath();g.moveTo(s.px,s.py);g.lineTo(s.x,s.y);
  g.strokeStyle='#102131';g.lineWidth=3*unit;g.stroke();g.strokeStyle='#fff6d8';g.lineWidth=1.35*unit;g.stroke();
  ring(s.px,s.py,4.5*unit,'#12232e','#89f8dc',1.6*unit);ring(s.px,s.py,unit,'#fff','#fff',unit*.5);
  const r=unit*8,metal=g.createRadialGradient(s.x-.33*r,s.y-.45*r,.04*r,s.x,s.y,r);
  metal.addColorStop(0,'#fffbe3');metal.addColorStop(.45,'#ffda79');metal.addColorStop(1,'#bc651c');
  ring(s.x,s.y,r,metal,'#241d13',unit);g.restore();
 }
 function attach([x,y]){
  if(!frames||clip.seeking)return;
  const f=frames[seed],points=followPoint(frames,seed,x*f.width/w,y*f.height/h);
  if(!points.length||points.at(-1).t-points[0].t<.3){
   put('tip','The tracker lost this point too quickly. Choose a sharper detail or try a different moment.');return;
  }
  path=points.map(p=>({t:p.t,x:p.x*w/f.width,y:p.y*h/f.height}));
  const p=path[0];
  length=Math.min(.28*Math.min(w,h),h-p.y-.045*Math.min(w,h));
  if(length<.08*Math.min(w,h)){
   path=null;put('tip','There is too little room below this track. Pick a point higher in the frame.');return;
  }
  angle=(p.x>w/2?-1:1)*PI/4;
  suggest.hidden=true;launch.hidden=compareBob.hidden=reset.hidden=false;launch.classList.add('gold');
  surface.style.cursor='grab';label('Simulated pendulum',true);
  controls('Pull the gold bob and let go','The replay starts at the first tracked frame. Drag to set the angle or use ← → and Enter. The 0.5 m rod and gravity scale are illustrative.');
  prepare();
 }
 function prepare(){
  clip.pause();cancelAnimationFrame(raf);if(Math.abs(clip.currentTime-path[0].t)>.0001)clip.currentTime=path[0].t;
  states=solveTether(path,length,angle);draw();
 }
 function play(){
  if(!states||drag!==null)return;
  if(!clip.paused){clip.pause();return}
  if(clip.currentTime>=path.at(-1).t-.01)clip.currentTime=path[0].t;
  clip.playbackRate=speed;
  clip.play().catch(()=>{if(live&&states&&clip.paused)draw()});
  function tick(){
   if(!live||!states)return;
   if(!clip.seeking&&clip.currentTime>=path.at(-1).t){clip.pause();clip.currentTime=path.at(-1).t}
   draw();if(!clip.paused)raf=requestAnimationFrame(tick);
  }
  cancelAnimationFrame(raf);tick();
 }
 function point(e){
  const b=surface.getBoundingClientRect(),s=Math.min(b.width/w,b.height/h);
  return [(e.clientX-b.left-b.width/2)/s+w/2,(e.clientY-b.top-b.height/2)/s+h/2];
 }
 function pullBob(e){
  const [x,y]=point(e),p=path[0];
  angle=clamp(Math.atan2(x-p.x,y-p.y),-PI*.5,PI*.5);prepare();
 }
 surface.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||!frames||original)return;
  const [x,y]=point(e);if(x<0||x>w||y<0||y>h)return;
  surface.focus({preventScroll:true});e.preventDefault();
  if(!states){cursor=[x,y];draw();attach(cursor);return}
  drag=e.pointerId;surface.setPointerCapture(drag);surface.style.cursor='grabbing';pullBob(e);
 };
 surface.onpointermove=e=>{if(drag===e.pointerId)pullBob(e)};
 surface.onpointerup=e=>{if(drag===e.pointerId){pullBob(e);drag=null;surface.style.cursor='grab';play()}};
 surface.onpointercancel=surface.onlostpointercapture=()=>{drag=null;surface.style.cursor=states?'grab':'crosshair'};
 surface.onkeydown=e=>{
  if(e.key==='Escape'){watch(clip.currentTime);return}
  if(!frames)return;
  if(e.key==='Enter'){e.preventDefault();if(states)play();else attach(cursor);return}
  const d=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].indexOf(e.key);
  if(d<0||original)return;e.preventDefault();const dir=d%2?1:-1;
  if(states){angle=clamp(angle+dir*PI/36,-PI/2,PI/2);prepare()}
  else{const k=d>>1;cursor[k]=clamp(cursor[k]+dir*(e.shiftKey?2:12),0,k?h:w);draw()}
 };
 pick();put('tip','Reading nearby frames…');surface.focus({preventScroll:true});
 try{
  const batch=await sampleWindow(origin,4,320,15);if(!live)return;
  if(!batch||batch.length<3)throw Error('Short sample');
  frames=batch;seed=frames.reduce((best,f,i)=>Math.abs(f.t-origin)<Math.abs(frames[best].t-origin)?i:best,0);
  // Rank visually distinct corners with changes across nearby frames.
  // A suggestion still has to pass the same tracking test as a manual pick.
  const {width:fw,height:fh,data}=frames[seed];
  const near=frames[seed+2]||frames[seed-2]||frames[0],ranked=[];
  for(let y=10;y<Math.min(fh-6,fh*.78);y+=4)for(let x=10;x<fw-10;x+=4){
   let xx=0,xy=0,yy=0,change=0;
   for(let dy=-4;dy<=4;dy+=2)for(let dx=-4;dx<=4;dx+=2){
    const q=4*((y+dy)*fw+x+dx)+1;
    const a=data[q+4]-data[q-4],b=data[q+4*fw]-data[q-4*fw];
    xx+=a*a;xy+=a*b;yy+=b*b;change+=Math.abs(near.data[q]-data[q]);
   }
   const strength=(xx*yy-xy*xy)/(1+xx+yy);
   if(strength>1000)ranked.push({x,y,score:strength*(1+change/100)});
  }
  for(const c of ranked.sort((a,b)=>b.score-a.score)){
   const p=[c.x*w/fw,c.y*h/fh];
   if(candidates.every(q=>dist(p,q)>.12*Math.min(w,h)))candidates.push(p);
   if(candidates.length===8)break;
  }
  pick();
 }catch{if(live)controls('Unable to read nearby frames','Choose Done and try another part of the clip.')}
};
