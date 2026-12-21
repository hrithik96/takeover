(()=>{
'use strict';
const $=id=>document.getElementById(id);
const clip=$('clip'),out=$('overlay'),ctx=out.getContext('2d'),busy=$('busy');
const put=(id,text)=>$(id).textContent=text,show=(id,visible=true)=>$(id).hidden=!visible;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b)), PI=Math.PI;
let controller=null,timeline=null,returnToOriginal=null;
let epoch=0,url='',scan=null,mode='',activity=null,sim=null,speed=1,frameID=0,run=null,hasSeen=false,chosen=null,turn=null,pull=null;
function stop(){cancelExport();$('review').open=false;removeSheet();unpin();disableLoop();cancelAnimationFrame(frameID);frameID=0;run=null;clip.pause()}
function release(v){if(!v)return;v.pause();v.removeAttribute('src');v.load()}
function clear(){
 clearVision();cleanupTools();stopPreview();setWide(false);
 setSpeed(1);returnToOriginal=null;
 resetReview();controller?.abort();activity?.engine?.release?.();
 for(const b of $('examples').children)b.removeAttribute('aria-pressed');
 clearExtra();forgetLine();
 epoch++;stop();activity?.matte?.release?.();release(scan);scan=null;release(clip);if(url)URL.revokeObjectURL(url);url='';hasSeen=false;mode='empty';sim=activity=chosen=turn=null;
 out.width=out.height=1;out.removeAttribute('tabindex');out.setAttribute('aria-label','Interactive video frame');$('file').value='';show('overlay',false);show('clip',false);show('clear',false);show('empty');put('empty','Choose a video or try an example.');put('source','Local player');put('credits','');busy.style.width='0';$('stage').style.aspectRatio='';$('primary').disabled=false;endDrag();for(const b of document.querySelectorAll('[data-spin]'))b.removeAttribute('aria-pressed');layoutStage();
 label('Ready');controls('Try a video','The video stays on your device.');progress(0,0);$('toggle').disabled=$('scrub').disabled=true;
}
function label(s,simulated=false){put('flag',s);$('flag').classList.toggle('sim',simulated)}
function controls(title,tip,primary,back){
 put('title',title);put('tip',tip);show('primary',!!primary);show('back',!!back);
 put('primary',primary||'');put('back',back||'');
}
function clock(t){let frac=Math.floor(((t||0)%1)*10);t=Math.floor(t||0);return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')+'.'+frac}
function progress(t,d){
 $('scrub').max=d||1;$('scrub').value=t;put('time',clock(t)+' / '+clock(d));
 put('toggle',run?.playing||(!clip.paused&&!clip.ended)?'Pause':'Play')
}
function example(encoded){let s=atob(encoded),u=new Uint8Array(s.length);for(let i=0;i<u.length;i++)u[i]=s.charCodeAt(i);return new Blob([u],{type:'video/mp4'})}
function onEvent(v,name,ms=4000){
 return new Promise((resolve,reject)=>{
  function tidy(){clearTimeout(timer);v.removeEventListener(name,ok);v.removeEventListener('error',bad)}
  const ok=()=>{tidy();resolve()},bad=()=>{tidy();reject(Error('decode'))},timer=setTimeout(bad,ms);
  v.addEventListener(name,ok,{once:true});v.addEventListener('error',bad,{once:true})
 })
}
function block(msg){clear();put('empty',msg);controls('Try a different clip','Choose a short H.264 MP4 or WebM that your browser can play.')}
function canvas(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c}
function read(c){return c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height)}
function dist(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])}
function resized(scene,m){return {quad:scene.quad.map(p=>p.map(x=>x*m)),balls:scene.balls.map(p=>p.map(x=>x*m))}}
// Pixel votes over a small ball interior, excluding the lip of the near rail.
function confidence(frame,p,id) {
 let [cx,cy,r]=p,j=0,n=0;
 for(let y=-4;y<=2;y++)for(let x=-4;x<=4;x++){
   if(x*x+y*y>18)continue;
   const i=4*(Math.round(cx+r*x/8)+frame.width*Math.round(cy+r*y/8));
   if(caromColor(frame.data[i],frame.data[i+1],frame.data[i+2])===id+1)j++;
   n++;
 }
 return j/n
}
async function analyse(v,key,source,signal){
 const w=out.width,h=out.height,dur=v.duration;
 const limit=Math.min(dur-.05,10.1),deadline=performance.now()+15000;
 function live(){if(key!==epoch||performance.now()>deadline)throw Error('stop')}
 function snap(width){const c=canvas(width,Math.round(h*width/w));c.getContext('2d',{willReadFrequently:true}).drawImage(v,0,0,c.width,c.height);return c}
 async function seek(t){live();if(Math.abs(t-v.currentTime)>.0005){const ready=onEvent(v,'seeked',2500);v.currentTime=clamp(t,0,dur-.025);await ready}live()}
 const sw=Math.min(820,w),thumb=Math.min(320,w,Math.floor(450*w/h));
 const table=detectCarom(read(snap(sw)));
 const dense=table?null:await decodeSamples(source,{width:thumb,height:Math.round(h*thumb/w),limit,hz:30,signal,
   onProgress:t=>{if(key===epoch)busy.style.width=(10+65*t/limit)+'%'}});
 live();
 const frames=[];
 // Legacy controls use ten samples per second. Preserve actual timestamps for fitting.
 if(dense?.length){
   let i=0;
   for(let k=0;k<=limit*10;k++){
     while(i+1<dense.length&&Math.abs(dense[i+1].t-k/10)<Math.abs(dense[i].t-k/10))i++;
     frames.push({...dense[i],t:k/10})
   }
 }else if(v.videoWidth*v.videoHeight>2073600&&!table){
   frames.push(...await scanLargeVideo(v,limit,thumb,snap,read,live,t=>busy.style.width=(10+80*t/limit)+'%'))
 }
 live();
 const sequential=frames.length>0;
 let rest=null,latest=null,good=0,freeze=null,vanished=0;
 for(let k=0;!sequential&&k<=limit*10;k++){
  const t=k/10;await seek(t);
  const low=read(snap(thumb));frames.push({width:low.width,height:low.height,data:low.data,t});
  if(k%3===0||rest){
   const img=read(snap(sw));
   // After stable geometry is locked, look for the first lost colour at the
   // striker. A shaft or motion blur can merge with a ball at impact.
   if(latest&&t-latest.t<=.36){
    let scores=latest.scene.balls.map((p,i)=>confidence(img,p,i));
    if(scores[2]>.28&&((scores[0]<.41&&scores[1]>.43)||(scores[1]<.13&&scores[0]>.41))){
     freeze={...latest,white:scores[1]<scores[0],found:t};break
    }
   }
   const a=detectCarom(img);
   if(a&&registerTable(a)){
    const steady=rest&&a.quad.every((p,i)=>dist(p,rest.quad[i])<sw*.011);
    if(steady&&good>=3){
      const delta=a.balls.map((p,i)=>dist(p,rest.balls[i])/rest.balls[i][2]);
      if(Math.max(delta[0],delta[1])>.95&&delta[2]<1.1&&latest){
        freeze={...latest,white:delta[1]>delta[0]*1.5&&delta[0]<.95,found:t};break
      }
    }
    if(!steady||!a.balls.every((p,i)=>dist(p,rest.balls[i])<.52*rest.balls[i][2])){rest=a;good=1;latest=null}
    else {good++;if(good>=3&&a.balls.every((p,i)=>confidence(img,p,i)>.25))latest={t,scene:a}}
    vanished=0;
   }else if(++vanished>=4){rest=null;good=0;latest=null}
  }
  busy.style.width=(10+85*t/limit)+'%';
 }
 if(localClip||visionMode||location.hash==='#ai'){
  // Legacy analysis uses a regular grid. Preserve actual decoded timestamps
  // for the challenge and remove repeated frames from low-rate recordings.
  if(dense?.length){
   const byPixels=new Map(dense.map(f=>[f.data,f]));
   analysisFrames=[...new Set(frames.map(f=>byPixels.get(f.data)))].filter(Boolean);
  }else analysisFrames=frames;
  if(v.videoWidth*v.videoHeight>2073600)replayFrames=dense?.length?dense:frames;
 }
 if(freeze&&freeze.t>.19){
   const id=freeze.white?1:0;
   let lo=freeze.t,hi=freeze.found;
   for(let i=0;i<5;i++){
    const probe=(lo+hi)/2;await seek(probe);
    const frame=read(snap(sw));
    if(confidence(frame,freeze.scene.balls[id],id)>.45)lo=probe;else hi=probe;
   }
   let strike=(lo+hi)/2-.010;
   const t=Math.max(.02,strike-.215);await seek(t);
   let still=snap(w),img=read(still),s=detectCarom(img)||resized(freeze.scene,w/sw);
   let reg=registerTable(s);
   if(reg&&s.balls.every((p,i)=>dist(p,freeze.scene.balls[i].map(x=>x*w/sw))<p[2]*.72&&confidence(img,p,i)>.22)){
    const order=freeze.white?[1,0,2]:[0,1,2],layout=order.map(i=>reg.layout[i]);
    const future=[];
    for(const dt of [.59,1.47,2.6,3.32,4.3])if(strike+dt<dur){await seek(strike+dt);future.push(snap(w))}
    const ball=buildBalls(still,s);
    live();const matte=createMatte(still,s,future);if(matte)
    return {type:'carom',still,t,strike,reg,layout,scene:s,order,ball,matte,initial:layout.map(p=>p.slice()),round:1};
   }
 }
 live();
 const race=globalThis.detectRace?.(frames);
 if(race){
   await seek(race.t);const still=snap(w);await seek(race.clean??Math.min(dur-.08,5.8));
   const engine=prepareRace(race,still,snap(w));live();
   if(engine)return {type:'race',still,engine,t:race.t}
 }
 const flight=globalThis.detectFlight?.(frames);
 if(flight){
   await seek(flight.t);const still=snap(w);await seek(flight.clean);
   const engine=prepareFlight(flight,still,snap(w));live();
   if(engine)return {type:'flight',still,engine,t:flight.t}
 }
 const samples=dense?.length?dense:frames;
 const result=await computeTracks(samples,signal);
 live();
 timeline=result.timeline;
 const jump=result.jump;
 if(jump)return {type:'jump',t:jump.takeoff,jump:{...jump,frameHeight:samples[0].height}};
 let observed=null;
 const selection=selectMotion(samples,p=>observed=p,result);
 function sourcePath(points){
   const byTime=new Map(samples.map(f=>[f.t,f]));
   if(!points?.every(p=>byTime.has(p.t)))return null;
   return points.map(p=>{
     const f=byTime.get(p.t);
     return {x:p.x*w/f.width,y:p.y*h/f.height,r:p.r*w/f.width,t:p.t,image:new ImageData(f.data,f.width,f.height)}
   });
 }
 live();
 if(selection){
   const {model,points}=selection;
   const t=model.start;
   await seek(t);
   const still=snap(w);
   const size=samples[0];
   let photo=null;
   const reboundPhoto=model.kind==='descent'&&['reversal','settled'].includes(model.parameters?.profile)&&points.length>=6&&typeof prepareRephoto==='function';
   if(reboundPhoto||(!model.brief&&['roll','glide','flight','bounce'].includes(model.kind)&&points.length>=9)){
     const frames=[],width=Math.min(w,1152,Math.floor(900*w/h)),n=Math.min(points.length,13);
     for(let i=0;i<n;i++){
       const p=points[Math.round(i*(points.length-1)/(n-1))];
       await seek(p.t+.001);
       frames.push({t:p.t,canvas:snap(width)})
     }
     const scale=width/size.width;
     photo=(reboundPhoto?prepareRephoto:preparePhoto)(frames,points.map(p=>({t:p.t,x:p.x*scale,y:p.y*scale,r:p.r*scale})));
     for(const f of frames)f.canvas.width=f.canvas.height=1;
   }
   const engine=motionEngine(still,selection,size.width,size.height,photo);
   return {type:'lab',engine,t,grab:sourcePath(points),selection:{...selection,width:size.width,height:size.height}}
 }
 const track=detectMotion(frames),path=findGrab(frames),plan=planStory(frames,Math.min(dur,frames.at(-1).t+.1));
 const extra={};
 if(!plan.flat){
   for(const cut of [...plan.first,...plan.second]){
    const f=frames[Math.min(frames.length-1,Math.round(cut.thumb*10))];
    cut.preview=new ImageData(f.data,f.width,f.height);
   }
   extra.plan=plan;
 }
 if(path)extra.grab=path.points.map(([x,y,r],i)=>{
   const f=frames[path.i+i];
   return {x:x*w/f.width,y:y*h/f.height,r:r*w/f.width,t:f.t,image:new ImageData(f.data,f.width,f.height)}
 });
 if(!path&&observed&&observed.length>=4){
   const grab=sourcePath(observed);
   if(grab)return {...extra,type:'grab',grab,t:grab[0].t}
 }
 if(!track)return path?{...extra,type:'grab',t:frames[path.i].t}:extra.plan?{...extra,type:'edit',t:0}:null;
 const t=frames[track.i].t;await seek(t);
 const still=snap(w),target=frames[track.j].t;await seek(target);
 const end=snap(w);
 return {...extra,type:'predict',t,still,target,end,points:track.points.map(p=>p.map(z=>z*w/thumb))}
}
async function load(file,name,withVision=false){
 clear();localClip=!!file;
 for(const tool of $('tools').children)tool.classList.toggle('recommended',!file&&catalog[name]?.tool===tool.id);
 window.scrollTo(0,0);const key=epoch;
 if(file&&file.size>60*1024*1024)return block('This file exceeds the 60 MiB preview limit.');
 show('clear',true);put('source',file?'Private video':samples[name].label);
 for(const button of $('examples').children)button.setAttribute('aria-pressed',String(button.id===name));
 // Credit links are from the bundled catalog. Local filenames never enter the DOM.
 if(!file&&samples[name].page)showCredit(samples[name]);else $('credits').innerHTML=file?'The selected file is processed locally and is discarded by the player when you clear it.'
   :name==='toss'?'“<a href="https://commons.wikimedia.org/wiki/File:Senkrechter_Wurf_nach_oben_%28Steigzeit%29.webm" target="_blank" rel="noreferrer">Senkrechter Wurf nach oben (Steigzeit)</a>” · Mathe-AC Lernwerkstatt Aachen © 2024, uploaded by Rhetos · Slow motion · Silent resized excerpt at 16 fps. Adaptations including the simulation remain <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>.'
   :name==='jump'?'“<a href="https://commons.wikimedia.org/wiki/File:Conditioning_Drill_1-_Power_Jump.webm" target="_blank" rel="noreferrer">Conditioning Drill 1 — Power Jump</a>” · U.S. Army · Public domain · Trimmed, resized and muted.'
   :['magnet','ball','ramp','basket','rebound','wheel'].includes(name)?samples[name].label+' · <a href="https://physics-iq.github.io/" target="_blank" rel="noreferrer">Physics-IQ</a> · Saman Motamed, Laura Culp, Kevin Swersky, Priyank Jaini and Robert Geirhos · © 2024 DeepMind Technologies Limited · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Resized and transcoded, with interactive playback.'
   :name==='peg'?'“<a href="https://commons.wikimedia.org/wiki/File:Blocked-pendulum-slow-motion.webm" target="_blank" rel="noreferrer">Blocked pendulum</a>” by MikeRun · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a> · Transcoded, slow motion. Adapted footage and simulated variations share this license.'
   :name!=='roll'?'“<a href="https://commons.wikimedia.org/wiki/File:Carom_billiards.webm" target="_blank" rel="noreferrer">Carom billiards</a>” by billclub · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">CC BY 3.0</a> · <a href="https://www.youtube.com/watch?v=q7lMPeZNWVY" target="_blank" rel="noreferrer">Original</a>. Cropped, muted and excerpted from '+(name==='pool'?'0:15':'0:01.25 with stabilization')+'. The interactive attempt is simulated.'
   :'“<a href="https://commons.wikimedia.org/wiki/File:Rolling_Racers_-_Moment_of_inertia.ogv" target="_blank" rel="noreferrer">Rolling Racers</a>” by Lucas V. Barbosa · public domain. An animation, resized and transcoded.';
 label('Opening');put('empty','Opening video…');controls('Finding a moment…','You can watch while the player checks this clip.');
 const v=document.createElement('video');scan=v;v.preload='auto';v.playsInline=true;v.muted=true;
 const source=file||example(samples[name].bytes);
 controller=new AbortController();
 url=URL.createObjectURL(source);
 try{
  const loaded=onEvent(v,'loadeddata',6500);v.src=url;clip.src=url;clip.muted=true;clip.playbackRate=speed;await loaded;
  if(key!==epoch)return;
  const w=v.videoWidth,h=v.videoHeight,d=v.duration;
  if(!Number.isFinite(d)||!w||!h||Math.max(w,h)>8192||w*h>8300000)return block('This video is too large or has an unreadable track.');
  $('stage').style.aspectRatio=w+'/'+h;const ratio=Math.min(1,Math.sqrt(2073600/(w*h)));out.width=Math.floor(w*ratio);out.height=Math.floor(h*ratio);show('clip');show('empty',false);mode='watch';label('Original');progress(0,d);$('toggle').disabled=$('scrub').disabled=false;
  let a=null;
  if(d>=2&&d<=30.1&&w*h<=8300000&&w>=140&&h>=90&&Math.max(w,h)<4097&&h/w<3.2) a=await analyse(v,key,source,controller.signal).catch(error=>{if(key===epoch)console.warn('Analysis unavailable',error.name);return null});
  if(key!==epoch){a?.matte?.release?.();a?.engine?.release?.();return}
  release(v);scan=null;busy.style.width='0';activity=a;if(a?.type==='carom')a.bridge=createBridge(a.still,a.scene,a.reg,a.order,file?null:name);setupReview(a);layoutStage();
  if((file||withVision)&&d>=.35)startVision(analysisFrames,controller.signal);
  analysisFrames=null;
  if(!a){originalControls();return}
  if(clip.paused&&clip.currentTime<.01&&a.type==='lab'){
    clip.currentTime=a.t+(a.selection.model.end-a.t)*.36;
  }
  hasSeen=hasSeen||clip.currentTime>a.t+.08;
  originalControls();
 }catch{if(key===epoch)block('This browser could not open the video.')}
}
function originalControls(){
 if(!activity){
  label('Original');
  if($('explore').hidden)controls('Review the recording','Open Review timing to loop a section or compare poses.');
  else controls('Look closer at the motion','Pick a detail to follow or inspect the frames around this moment.','Smooth slow-mo');
  return
 }
 layoutStage();
 if(activity.type==='lab'){
   const e=activity.engine;
   label(activity.selection.model.brief?'Limited evidence':'Original');controls(e.title,e.summary,'Try a change',activity.previous?'Your replay':'');return
 }
 if(activity.type==='jump'){
   const j=activity.jump;
   label('Jump timing');controls('Air time · '+j.flight.toFixed(2)+' s','About '+Math.round(j.height*100)+' cm of rise if filmed at normal speed with equal center-of-mass height at takeoff and landing. One sampling interval changes this by about '+Math.round(j.uncertainty*100)+' cm.','Review jump');return
 }
 if(activity.type==='grab'){label('Original');controls('Move time with the object','Drag the marked object along its real path, forward or backward.','Drag through time');return}
 if(activity.type==='edit'){
   label('Recorded video');controls('Can you stop at the right moment?','Memorize a frame, then tap when the video reaches it.','Try the challenge');return
 }
 const a=activity,car=a.type==='carom',race=a.type==='race',pend=a.type==='flight';
 label('Original');
 controls(car?'Can you hit both balls?':race?'Can green beat gold?':pend?'What if the peg moved?':'Where will it be in half a second?',
   car?'Take over before contact, then compare your shot with the recording.':(hasSeen?'Practice':'Ready at '+clock(a.t))+' · '+(race?'Change the starting push and watch the race.':pend?'Move the peg to change the swing.':'Choose a point, then see the next frames.'),
   car?'Try this shot':race?'Race the rollers':pend?'Move the peg':'Guess where it goes',a.previous?(a.engine?'Your replay':'Your shot'):'');
}
function updateMoment(){
 const enabled=mode==='watch'&&!scan&&activity?.type!=='carom'&&clip.paused&&!$('review').open&&!!timeline&&!looping;
 const near=enabled&&Math.abs(clip.currentTime-timeline.peak)<.06;
 show('moment',enabled);
 if(enabled)put('moment',near?'Track a point here':'Jump to motion · '+clock(timeline.peak));
}
$('moment').onclick=()=>{
 if(mode!=='watch'||!timeline||scan)return;
 if(Math.abs(clip.currentTime-timeline.peak)<.06){if(!clip.seeking)choosePoint();return}
 clip.currentTime=timeline.peak;
};
$('review').addEventListener('toggle',updateMoment);
function drawer(id,visible){
 if(!visible)$(id).open=false;
 show(id,visible);
}
function layoutStage(){
 updateMoment();
 const watching=mode==='watch',playingAttempt=mode==='sim',split=playingAttempt&&!!run?.split;
 show('insight',watching&&!!$('visionTitle').textContent);
 show('changeJump',watching&&!!activity?.jump);
 $('primary').classList.toggle('gold',!(watching&&activity?.jump));
 drawer('review',watching);
 drawer('explore',watching&&!scan&&clip.duration>=2&&clip.duration<=30.1);
 const analyseHere=watching&&!scan&&clip.duration>=.35&&(localClip||!!visionMode);
 const host=$('explore').hidden?$('reviewButtons'):$('tools');
 if($('askHere').parentNode!==host)host.prepend($('askHere'));
 show('askHere',analyseHere);
 put('askHere',visionMode?'Analyze here with AI':'Analyze motion here');
 drawer('english',mode==='aim'&&activity?.type==='carom');
 const comparisonReady=playingAttempt&&!(activity?.round>1);
 const exportReady=comparisonReady&&typeof VideoEncoder==='function';
 show('saveReplay',exportReady);drawer('replayTools',exportReady);
 const s=$('stage');
 const stack=split&&matchMedia('(max-width:700px) and (orientation:portrait)').matches;
 s.classList.toggle('both',split);s.classList.toggle('stacked',stack);
 if(mode!=='empty'&&clip.videoWidth){
  const {videoWidth:w,videoHeight:h}=clip;
  // Each comparison pane keeps the recording's aspect ratio. CSS sizes the grid gap.
  s.style.setProperty('--pane-ratio',w+'/'+h);s.style.aspectRatio=split?'auto':w+'/'+h;
 }
 show('originalPane',split);show('attemptPane',split);
 if(split)put('attemptPane',activity.type==='lab'&&!activity.engine.photo?'Path overlay':'Simulation');
 show('cut',(watching&&activity?.plan)||mode==='edited');put('cut',mode==='edited'?'Choose again':'Choose the cut');
 // The edit replay needs its action while outside the watch drawer.
 const cut=$('cut');
 const cutParent=mode==='edited'?document.querySelector('.action .buttons'):$('tools');
 if(cut.parentNode!==cutParent)cutParent.append(cut);
 show('grab',watching&&['predict','lab'].includes(activity?.type)&&activity.grab);
 show('nextShot',playingAttempt&&activity?.type==='carom'&&run?.t>=run?.length-.001);
 show('paths',playingAttempt&&activity?.type==='lab'&&activity.engine?.photo);
 if(!$('paths').hidden){$('paths').setAttribute('aria-pressed',String(activity.engine.paths));put('paths',activity.engine.paths?'Hide paths':'Show paths')}
 show('compare',comparisonReady);show('rail',watching||playingAttempt||mode==='empty');put('compare',split?'Single view':'Compare');
}
window.addEventListener('resize',layoutStage);
function watch(t,play=false){
 cleanupTools();
 clearExtra();forgetLine();stop();mode='watch';pull=null;turn=null;sim=null;out.removeAttribute('tabindex');show('powerRead',false);show('overlay',false);show('clip');$('scrub').disabled=false;$('toggle').disabled=false;
 layoutStage();clip.currentTime=clamp(t,0,clip.duration);clip.playbackRate=speed;originalControls();progress(clip.currentTime,clip.duration);if(play)clip.play().catch(()=>{});
}
function dot(x,y,r,color,width=2){
 ctx.lineWidth=width;ctx.strokeStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,PI*2);ctx.stroke()
}
const world=(x,y)=>activity.reg.project(x,y);
function renderShot(relative){
 const a=activity,ready=relative!=null&&clip.readyState>=2&&!clip.seeking&&a.round===1;
 const s=Math.max(0,relative||0),moving=s>0;
 // Aiming, drawing back, striking and replay all use the identical scene.
 // There is no source-video ball layer, including before cue contact.
 a.matte.start(ctx,ready?clip:null,ready?Math.round(clip.currentTime*1000):0,ready&&s>3.4);
 const balls=moving?sim.sample(s):a.layout.map(([x,y])=>({x,y,q:[0,0,0,1]}));
 const before=moving?sim.sample(Math.max(s-1/120,0)):balls,after=moving?sim.sample(s+1/120):balls;
 const positions=balls.map(({x,y,q},j)=>({p:world(x,y),r:a.reg.radiusAt(x,y),q,i:a.order[j],j})).sort((a,b)=>a.p[1]-b.p[1]);
 for(const {p,r,q,i,j} of positions){
  const l=world(before[j].x,before[j].y),h=world(after[j].x,after[j].y);
  a.ball(ctx,i,p[0],p[1],r,q,h[0]-l[0],h[1]-l[1])
 }
 a.matte.end(ctx,()=>a.round===1&&a.bridge?.draw(ctx,a.layout,turn,relative,pull?.amount??turn.draw??0)||drawCue(ctx,a.reg,a.layout,turn.angle,turn.power,turn.side,relative,pull?.amount??turn.draw??0))
}
function aim(){
 const {scene,layout,still,order,engine}=activity;
 if(engine){engine.aim(ctx,...turn.target);return}
 renderShot(null);
 for(const b of document.querySelectorAll('[data-spin]'))b.setAttribute('aria-pressed',+b.dataset.spin===turn.side?'true':'false');
 const a=turn.angle,[u,w]=layout[0],[x,y]=world(u,w),r=activity.reg.radiusAt(u,w);
 // Trace a short ray in table space, clipping at the cushions.
 const co=Math.cos(a),si=Math.sin(a);
 const d=Math.min(.78,co?(Math.sign(co)*1.39-u)/co:Infinity,si?(Math.sign(si)*.68-w)/si:Infinity);
 const [px,py]=world(u+co*d,w+si*d);
 const length=Math.max(.001,Math.hypot(px-x,py-y)),nx=(px-x)/length,ny=(py-y)/length;
 ctx.save();ctx.lineCap='round';ctx.shadowColor='#07132488';ctx.shadowBlur=3;
 dot(x,y,r*1.39,'#fffde9',Math.max(1.5,r*.107));
 const start=r*1.57;
 if(hint)showRoute();
 else if(length>start){
  ctx.beginPath();ctx.moveTo(x+nx*start,y+ny*start);ctx.lineTo(px,py);ctx.lineWidth=Math.max(1.6,r*.11);
  ctx.strokeStyle='#fffdece0';ctx.setLineDash([r*.35,r*.4]);ctx.stroke();ctx.setLineDash([]);
  dot(px,py,r*.24,'#fffbe7',Math.max(1.6,r*.11))
 }
 if(turn.side){ctx.fillStyle='#ffe18a';ctx.beginPath();ctx.arc(x-ny*r*turn.side*.48,y+nx*r*turn.side*.48,r*.16,0,PI*2);ctx.fill()}
 if(pull?.drag){
  ctx.beginPath();ctx.lineWidth=r*.25;ctx.strokeStyle='#ffcf62';ctx.arc(x,y,1.67*r,-PI/2,-PI/2+2*PI*pull.amount);ctx.stroke();
 }ctx.restore()
}
// A recommended shot uses the same 360 Hz simulation as a manual shot.
// Preserve the user's original setup so the suggestion is reversible.
let hint=null,request=0;
function forgetLine(){
 request++;hint=null;put('finder','Find a line');$('finder').disabled=false
}
function showRoute(){
 const s=hint?.simulation;if(!s)return;
 const contacts=new Set();let end=s.duration;
 for(const e of s.events)if(e.kind==='ball'&&e.a===0){
  contacts.add(e.b);if(contacts.size===2){end=e.t;break}
 }
 ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
 ctx.strokeStyle='#ffe6a6';ctx.shadowColor='#102535';ctx.shadowBlur=4;ctx.lineWidth=out.width*.0026;
 const moments=[0,...s.events.filter(e=>e.t<=end).map(e=>e.t),end];
 ctx.beginPath();
 for(let i=0;i<moments.length-1;i++){
   const start=moments[i],last=moments[i+1];
   for(let t=start;t<last;t+=.035){
    const b=s.sample(t)[0];ctx.lineTo(...world(b.x,b.y))
   }
 }
 let last=s.sample(end)[0];ctx.lineTo(...world(last.x,last.y));ctx.stroke();
 for(const e of s.events)if(e.t<=end&&e.a===0){
  const {x,y}=s.sample(e.t)[0],p=world(x,y);
  ctx.fillStyle=e.kind==='rail'?'#ffdb73':'white';ctx.beginPath();ctx.arc(...p,out.width*.0045,0,2*PI);ctx.fill()
 }
 ctx.restore()
}
$('finder').onclick=async()=>{
 const original=turn,a=activity;
 if(mode!=='aim'||a?.type!=='carom'||pull)return;
 if(hint){turn=hint.before;forgetLine();aim();put('tip','Your aim is restored. Click to adjust, or drag for power and release.');return}
 const id=++request,before=structuredClone(turn);
 const alive=()=>request===id&&mode==='aim'&&turn===original&&activity===a;
 $('finder').disabled=true;put('finder','Searching…');turn.locked=true;
 const line=await findLine(a.layout,turn,alive).catch(()=>null);
 if(!alive())return;
 $('finder').disabled=false;
 if(!line){turn=before;forgetLine();put('tip','No line found in this search. Change direction or power and try again.');return}
 hint={before,simulation:line.simulation};put('finder','Restore aim');
 turn={angle:line.angle,power:line.power,side:line.side,draw:(line.power-.3)/4.5,locked:true};
 const delta=(line.angle-before.angle)*180/PI;
 put('tip',(Math.abs(delta)<.005?'Same angle':Math.abs(delta).toFixed(2)+'° '+(delta>0?'left':'right'))+' · '+line.power.toFixed(2)+' m/s · '+line.tried+' '+(line.tried===1?'line tested':'lines tested')+'. Press Shoot to try it.');
 aim()
};

// Drag a measured object through recorded time. A decoded thumbnail responds
// immediately. Replace it with a sharp seek at rest without racing old seeks.
let dragIndex=0,dragID=null,editID=0,edits=[];
function clearExtra(){
 editID++;edits=[];dragID=null;
 $('stage').classList.remove('grab','pulling');show('choose',false);
 for(const e of $('choose').querySelectorAll('canvas'))e.width=e.height=1;
 for(const id of ['choice0','choice1']){$(id).onclick=null;$(id).querySelector('span').textContent=''}
}
function drawGrab(full=false){
 if(mode!=='grab')return;
 const track=activity.grab,p=track[dragIndex],w=out.width,h=out.height;
 if(full)ctx.drawImage(clip,0,0,w,h);
 else{
   const small=canvas(p.image.width,p.image.height);
   small.getContext('2d').putImageData(p.image,0,0);
   ctx.drawImage(small,0,0,w,h)
 }
 const scale=Math.max(1,w/900),r=Math.max(p.r+6*scale,16*scale);
 ctx.save();ctx.lineCap='round';ctx.shadowColor='#000e';ctx.shadowBlur=4*scale;
 ctx.lineWidth=2.2*scale;ctx.strokeStyle='#ffffffd0';ctx.setLineDash([2*scale,6*scale]);
 ctx.beginPath();for(let i=0;i<track.length;i++)ctx.lineTo(track[i].x,track[i].y);ctx.stroke();ctx.setLineDash([]);
 ctx.strokeStyle='#ffda79';ctx.beginPath();for(let i=0;i<=dragIndex;i++)ctx.lineTo(track[i].x,track[i].y);ctx.stroke();
 dot(p.x,p.y,r,'#ffda79',2.8*scale);
 ctx.restore();progress(p.t,clip.duration);
 put('powerRead',p.t.toFixed(3)+' s · Sample '+(dragIndex+1)+' of '+track.length);show('powerRead')
}
function goGrab(i){
 dragIndex=clamp(i,0,activity.grab.length-1);
 const t=activity.grab[dragIndex].t;
 if(!clip.seeking&&clip.readyState>=2&&Math.abs(clip.currentTime-t)<.003)drawGrab(true);
 else{drawGrab();if(!clip.seeking)clip.currentTime=t}
}
clip.addEventListener('seeked',()=>{
 if(mode!=='grab')return;
 const t=activity.grab[dragIndex].t;
 if(Math.abs(clip.currentTime-t)<.02)drawGrab(true);else if(!clip.seeking)clip.currentTime=t
});
function beginGrab(){
 if(!activity?.grab||mode!=='watch')return;
 activity.saved=clip.currentTime;stop();mode='grab';layoutStage();show('clip',false);show('overlay');
 $('stage').classList.add('grab');out.tabIndex=0;out.setAttribute('aria-label','Drag to follow the recorded path. Arrow keys step through time. Enter continues playback.');
 label('Recorded motion');controls('Drag the ring along the path','Move forward or backward through the recording. Arrow keys step through each sample.','Play from here','Back');
 goGrab(0);out.focus({preventScroll:true})
}
function dragTo(point){
 if(!point)return;
 const pts=activity.grab;
 let i=0,min=Infinity;
 for(let j=0;j<pts.length;j++){
  const d=Math.hypot(pts[j].x-point[0],pts[j].y-point[1]);
  if(d<min){min=d;i=j}
 }
 if(dragIndex!==i)goGrab(i)
}
function releaseGrab(e){
 if(e.pointerId!==dragID)return;
 dragID=null;$('stage').classList.remove('pulling');
 if(out.hasPointerCapture(e.pointerId))out.releasePointerCapture(e.pointerId)
}
$('grab').onclick=beginGrab;

// Two choices produce one of four source-only cuts. The interaction starts
// on request and never interrupts ordinary playback.
function startEdit(){
 if(!activity?.plan||mode!=='watch')return;
 activity.saved=clip.currentTime;stop();edits=[];choosePart(0)
}
function drawEdit(t,kind){
 const {focus}=activity.plan;
 const point=focus[Math.min(focus.length-1,Math.max(0,Math.round(t*10)))];
 const w=clip.videoWidth,h=clip.videoHeight,z=kind==='follow'?1.52:1;
 const x=clamp(point.x*w-w/(2*z),0,w-w/z),y=clamp(point.y*h-h/(2*z),0,h-h/z);
 if(clip.readyState>=2)ctx.drawImage(clip,x,y,w/z,h/z,0,0,out.width,out.height)
}
function choosePart(i){
 mode='choose';layoutStage();show('clip',false);show('overlay');out.removeAttribute('tabindex');label('Recorded clips');
 controls(i?'How should it end?':'Choose the first cut','Pick a moment from the recording. A close-up follows the area with the most movement.',null,'Back');
 show('choose');const list=i?activity.plan.second:activity.plan.first;
 for(const [j,part] of list.entries()){
  const b=$('choice'+j),c=b.querySelector('canvas'),im=part.preview;
  c.width=im.width;c.height=im.height;c.getContext('2d').putImageData(im,0,0);
  b.querySelector('span').textContent=part.label+' · '+clock(part.start);
  b.onclick=()=>{if(mode!=='choose')return;edits.push(part);playParts([part],false)}
 }
 $('choice0').focus({preventScroll:true})
}
async function playParts(parts,replay){
 const id=++editID,valid=()=>editID===id&&mode==='cut';
 mode='cut';layoutStage();show('choose',false);label('Your edit · Recorded');
 controls(replay?'Your cut':edits.length===1?'First cut':'Final cut','Playing your selection from the original footage.',null,'Back');
 try{
  for(const part of parts){
   if(!valid())return;
   clip.pause();clip.playbackRate=1;
   if(Math.abs(clip.currentTime-part.start)>.001||clip.seeking){
    const done=onEvent(clip,'seeked');clip.currentTime=part.start;await done
   }
   if(!valid())return;
   drawEdit(part.start,part.kind);await clip.play();
   await new Promise(resolve=>{
    let last=performance.now();
    function update(){
     if(!valid())return resolve();
     const t=clip.currentTime;drawEdit(t,part.kind);
     if(t>=part.end-.012||clip.ended||clip.paused||performance.now()-last>12000){clip.pause();return resolve()}
     requestAnimationFrame(update)
    }update()
   })
  }
  if(!valid())return;
  if(edits.length===1){choosePart(1);return}
  mode='edited';controls('Your two cuts',edits.map(p=>p.label).join(' → '),'Replay edit','Back');
  show('cut');put('cut','Choose again')
 }catch{if(valid())watch(activity.saved)}
}
$('cut').onclick=()=>{if(mode==='edited'){edits=[];choosePart(0)}else startEdit()};

function begin(keep=false){
 forgetLine();if(activity?.type==='grab'){beginGrab();return}
 if(!activity)return;
 const a=activity;
 if(!keep)returnToOriginal={time:clip.currentTime,playing:!clip.paused&&!clip.ended,speed};
 stop();sim=null;pull=null;
 if(!keep&&a.selection&&a.selection.model.end-a.selection.model.start<.65)setSpeed(.25);
 show('clip',false);show('overlay');out.tabIndex=0;
 if(!keep){a.saved=clip.currentTime;if(a.initial){a.layout=a.initial.map(p=>p.slice());a.round=1;a.previous=null}}
 $('toggle').disabled=$('scrub').disabled=true;progress(a.t,clip.duration);
 if(a.type!=='predict'){
  mode='aim';label(a.engine?'Set up · Simulation':'Aim · Simulation',true);layoutStage();
  if(!keep||!turn){
    if(a.engine){turn={target:[...a.engine.initial]}}
    else {
     const v=a.layout[0],w=a.layout[1];
     turn={angle:(a.round===1?a.bridge?.angle:null)??Math.atan2(w[1]-v[1],w[0]-v[0]),power:3.55,side:0,locked:false,draw:0}
    }
  }
  const title=['jump','lab'].includes(a.type)?a.engine.title:a.type==='carom'?((a.round>1?'Shot '+a.round+' · ':'')+'Hit both other balls'):a.type==='race'?'Give green a head start':'Change the swing';
  const tip=a.engine?a.engine.label:(a.order[0]?'White':'Yellow')+' is your cue ball. '+(matchMedia('(pointer:coarse)').matches?'Tap':'Click')+' the table to aim. Drag back to set power, then release to shoot.';
  controls(title,tip,['jump','lab'].includes(a.type)?'Run simulation':a.type==='carom'?'Shoot':a.type==='race'?'Start race':'Release','Keep watching');
  out.setAttribute('aria-label',tip+(a.type==='carom'?' Left and right adjust aim. Up and down adjust power.':' Arrow keys adjust.')+' Enter to play. Escape to exit.');
  aim();out.scrollIntoView({block:'nearest'});out.focus({preventScroll:true});
 }else{
  mode='predict';layoutStage();label('Prediction',true);controls('Tap where the marked object will be','Watch the lead-in, then choose a point half a second ahead.','Replay lead-in','Keep watching');
  out.setAttribute('aria-label','Mark your prediction with a tap, or use arrows and Enter.');
  let [x,y]=a.points[0];a.cursor=[x,y];lead();
 }
}
function lead(){
 const a=activity,gen=epoch;stop();mode='lead';show('clip');show('overlay',false);$('primary').disabled=true;
 let end=a.t-.10;clip.currentTime=Math.max(0,end-1.15);clip.playbackRate=Math.min(1,speed);
 const ready=()=>{
  if(epoch!==gen||mode!=='lead')return;clip.pause();mode='predict';show('clip',false);show('overlay');$('primary').disabled=false;paintPrediction()
 };
 const check=()=>{if(epoch!==gen||mode!=='lead')return;if(clip.currentTime>=end||clip.ended){ready();return}frameID=requestAnimationFrame(check)};
 clip.play().then(check).catch(ready)
}
function paintPrediction(){
 let a=activity;ctx.drawImage(a.still,0,0);let [x,y,r]=a.points[0];
 dot(x,y,r+5,'#fff8cc',2.3);if(dist(a.cursor,[x,y])>1)dot(...a.cursor,8,'#fff')
}

function predict(x,y){
 const a=activity;mode='result';out.removeAttribute('tabindex');chosen=[x,y];let u=a.points.at(-1),error=dist(u,chosen)/(u[2]*2);
 label('Prediction result',true);controls('Your mark was '+error.toFixed(1)+' object widths away','Gold is your guess. White follows the measured endpoint.','Try again','Watch original');
 const start=performance.now(),gen=epoch;show('clip');clip.currentTime=a.t;clip.playbackRate=.5;clip.play().catch(()=>{});
 function tick(){
  if(gen!==epoch||mode!=='result')return;
  let d=clamp((clip.currentTime-a.t)/.5,0,1);
  if(performance.now()-start>1580||d>=.97){d=1;clip.pause();show('clip',false);ctx.drawImage(a.end,0,0)}
  else {ctx.clearRect(0,0,out.width,out.height);frameID=requestAnimationFrame(tick)}
  ctx.save();ctx.lineWidth=2;ctx.strokeStyle='#fffc';ctx.beginPath();
  for(let k=0;k<=Math.round(d*(a.points.length-1));k++){const [px,py]=a.points[k];if(k)ctx.lineTo(px,py);else ctx.moveTo(px,py)}ctx.stroke();
  if(d===1){dot(u[0],u[1],u[2]+4,'#fff');ctx.setLineDash([4,5]);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u[0],u[1]);ctx.stroke()}
  ctx.restore();dot(x,y,8,'#ffdb70',3);progress(a.t+d*.5,clip.duration)
 }tick()
}
function draw(t){
 const a=activity;
 if(a.engine){
  sim.draw(ctx,t);
  if(t>=sim.duration-.001)put('title',sim.result);
  else put('title',['jump','lab'].includes(a.type)?sim.result:a.type==='race'?'Your race':'Your swing');
 }else{
  const s=Math.max(0,t-run.lead);renderShot(t-run.lead);
  const count=new Set(sim.events.filter(e=>e.t<=s&&e.kind==='ball'&&(e.a===0||e.b===0)).map(e=>e.a||e.b)).size;
  const msg=count===2?'Both balls hit':count===1?'One ball hit':'Your shot';
  const headline=t>=run.length-.001?(count===2?'You hit both balls!':count===1?'One of two. Try a different line.':'No contact. Try a different line.'):msg;
  if($('title').textContent!==headline)put('title',headline);
 }
 show('nextShot',!a.engine&&t>=run.length-.001);
 progress(t,run.length);
 if(t>=run.length-.001){put('toggle','Replay');put('tip',a.engine?'Compare both outcomes or try another move.':'Play from here or try this shot again.')}
}
function animate(now){
 if(!run?.playing||mode!=='sim')return;
 // The actual recording is our clock. If the simulation outlasts the source,
 // keep its last frame and let the solver finish at the same playback rate.
 if(run.free||!clip.seeking){
   if(clip.ended||run.free)run.t+=(now-run.last)*.001*speed;
   else if(!clip.paused)run.t=Math.max(0,clip.currentTime-run.start);
   run.t=Math.min(run.t,run.length);
   if(run.t>=run.length-.0005){run.playing=false;clip.pause()}
   draw(run.t)
 }
 run.last=now;
 if(run.playing)frameID=requestAnimationFrame(animate)
}
function startClock(t){
 const r=run;if(!r)return;put('tip','Compare both outcomes from the same starting frame.');
 cancelAnimationFrame(frameID);clip.pause();r.last=performance.now();r.t=t;r.playing=true;r.free=false;
 if(activity.round>1){r.free=true;progress(t,r.length);put('tip','Your next shot starts from these positions.');frameID=requestAnimationFrame(animate);return}
 const at=r.start+t;
 clip.currentTime=Math.min(clip.duration-.002,at);clip.playbackRate=speed;
 if(at<clip.duration-.002){
  clip.play().catch(()=>{if(r===run&&r.playing)r.free=true})
 }else r.free=true;
 progress(t,r.length);frameID=requestAnimationFrame(animate)
}
function playAttempt(saved,split=false){
 stop();if(saved.layout){activity.layout=saved.layout;activity.round=saved.round}sim=saved.sim;turn=structuredClone(saved.turn);mode='sim';show('powerRead',false);show('overlay');out.removeAttribute('tabindex');
 $('toggle').disabled=$('scrub').disabled=false;
 const a=activity,start=a.t,lead=a.strike?Math.max(0,a.strike-start):0;
 run={t:0,last:performance.now(),playing:false,start,lead,length:sim.duration+lead,split};
 label(a.type==='jump'?'Simulated jump':fieldSession?'Particle simulation':a.type==='lab'?(a.engine.photo?'Photographic simulation':'Trajectory overlay'):split?'Recorded & simulated':'Your simulation',true);
 controls('Your shot','Compare both outcomes from the same starting frame.','Try again','Watch original');
 layoutStage();show('clip',split);draw(0);startClock(0)
}
function shoot(){
 forgetLine();
 const a=activity;
 endDrag();
 try{
  let outcome;
  if(a.engine)outcome=a.engine.simulate(...turn.target);
  else {const env=createShotEnv(a.layout);env.reset();outcome=env.step(turn).simulation}
  if(!outcome||!Number.isFinite(outcome.duration))throw Error('invalid');
  a.previous={sim:outcome,turn:structuredClone(turn),layout:a.layout?.map(p=>p.slice()),round:a.round};playAttempt(a.previous)
 }catch(e){put('tip','Try a slightly different direction or strength.')}
}
function canvasPoint(e,allowOutside=false){
 const b=out.getBoundingClientRect(),s=Math.min(b.width/out.width,b.height/out.height),x=(e.clientX-b.left-b.width/2)/s+out.width/2,y=(e.clientY-b.top-b.height/2)/s+out.height/2;
 if(!allowOutside&&(x<0||y<0||x>out.width||y>out.height))return null;return [clamp(x,0,out.width),clamp(y,0,out.height)]
}
function inputAt(p){
 if(!p)return;
 if(mode==='aim'){
  if(activity.engine){turn.target=p;aim();return}
  const [x,y]=activity.reg.unproject(...p),[u,v]=activity.layout[0];if(!Number.isFinite(x+y)||Math.hypot(y-v,x-u)<.025)return;
  turn.angle=Math.atan2(y-v,x-u);aim();
 }else if(mode==='predict')predict(...p)
}
function endDrag(){
 const pointer=pull?.id;pull=null;
 if(pointer!=null&&out.hasPointerCapture(pointer))out.releasePointerCapture(pointer);
 show('powerRead',false);put('powerRead','');$('stage').classList.remove('pulling')
}
function powerTip(value){
 $('powerRead').innerHTML='<b>'+value.toFixed(2)+' m/s</b> &nbsp; '+(pull?.drag?'Release to shoot':'Power');
 show('powerRead')
}
out.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0||pull)return;
 const p=canvasPoint(e);if(!p)return;
 if(mode==='grab'){e.preventDefault();dragID=e.pointerId;out.setPointerCapture(dragID);$('stage').classList.add('pulling');dragTo(p);return}
 if(mode!=='aim'){inputAt(p);return}
 if(!activity.engine)forgetLine();
 e.preventDefault();out.focus({preventScroll:true});out.setPointerCapture(e.pointerId);
 pull={id:e.pointerId,x:e.clientX,y:e.clientY,drag:false,amount:0,prior:structuredClone(turn)};
 if(activity.engine)inputAt(p)
};
out.onpointermove=e=>{
 if(mode==='grab'&&dragID===e.pointerId){dragTo(canvasPoint(e,true));return}
 if(mode!=='aim')return;
 if(!pull)return;
 if(e.pointerId!==pull.id)return;
 const amount=Math.hypot(e.clientX-pull.x,e.clientY-pull.y);
 if(!pull.drag&&amount<6)return;
 pull.drag=true;$('stage').classList.add('pulling');
 if(activity.engine){inputAt(canvasPoint(e,true));return}
 const max=Math.min(200,out.getBoundingClientRect().width*.32);
 pull.amount=clamp((amount-6)/max,0,1);
 turn.power=.3+4.5*pull.amount;powerTip(turn.power);aim()
};
out.onpointerup=e=>{
 if(mode==='grab'&&dragID===e.pointerId){dragTo(canvasPoint(e,true));releaseGrab(e);return}
 if(mode!=='aim'||!pull||e.pointerId!==pull.id)return;
 const drag=pull.drag;if(!activity.engine){turn.locked=true;turn.draw=pull.amount}endDrag();
 if(drag){if(activity.engine)inputAt(canvasPoint(e,true));shoot()}
 else {inputAt(canvasPoint(e));if(activity.engine)aim();else put('tip','Direction set. Click elsewhere to re-aim, or hold, drag and release to shoot.')}
};
function cancelPull(){if(pull){turn=pull.prior;endDrag();if(mode==='aim')aim()}}
out.onpointercancel=out.onlostpointercapture=e=>{releaseGrab(e);if(pull?.id===e.pointerId)cancelPull()};
out.oncontextmenu=e=>{if(mode==='aim')e.preventDefault()};
out.onkeydown=e=>{
 if(mode==='grab'){
  if(e.key==='Enter')$('primary').click();else if(e.key==='Escape')$('back').click();
  else if(e.key.startsWith('Arrow'))goGrab(dragIndex+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1));else return;
  e.preventDefault();return
 }
 if(e.key==='Enter'){e.preventDefault();if(pull)return;if(mode==='aim')shoot();else if(mode==='predict')predict(...activity.cursor);return}
 if(e.key==='Escape'){if(pull)cancelPull();else if(!$('back').hidden)$('back').click();else if(mode==='watch'&&activity?.previous){$('back').onclick()}else return;e.preventDefault();return}
 if(pull)return;
 let k=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].indexOf(e.key);if(k<0)return;e.preventDefault();
 if(mode==='aim'&&!activity.engine){
  forgetLine();turn.locked=true;if(k<2)turn.angle+=(k===0?-1:1)*(e.shiftKey?.1:.5)*PI/180;
  else {turn.power=clamp(turn.power+(k===2?.1:-.1),.3,4.8);powerTip(turn.power)}
  aim()
 }else if(mode==='predict'||mode==='aim'){
  const pos=mode==='predict'?activity.cursor:turn.target;
  let j=k<2?0:1,step=activity.type==='lab'?Math.max(5,out.width*.012):5;pos[j]=clamp(pos[j]+(k%2===0?-step:step),0,j?out.height:out.width);
  if(mode==='predict')paintPrediction();else aim()
 }
};
for(const b of document.querySelectorAll('[data-spin]'))b.onclick=()=>{if(mode==='aim'&&!activity.engine){forgetLine();turn.side=+b.dataset.spin;aim();out.focus({preventScroll:true})}};
$('toggle').onclick=()=>{
 if(mode==='watch'){if(looping){clip.pause();disableLoop();return}if(clip.paused){clip.playbackRate=speed;clip.play().catch(()=>{})}else clip.pause()}
 else if(mode==='sim'&&run){
  if(run.playing){run.playing=false;cancelAnimationFrame(frameID);clip.pause();draw(run.t)}
  else startClock(run.t>=run.length-.001?0:run.t)
 }
};
$('scrub').oninput=e=>{
 let t=+e.target.value;if(mode==='watch'){disableLoop();clip.currentTime=t;}
 if(mode==='sim'&&run){
  run.playing=false;clip.pause();cancelAnimationFrame(frameID);run.t=t;clip.currentTime=clamp(run.start+t,0,clip.duration-.002);
  if(activity.round>1)draw(t);if(t<run.length-.001)put('tip','Press Play to continue.');progress(t,run.length)
 }
};
clip.addEventListener('seeked',()=>{if(mode==='sim'&&run&&!run.playing)draw(run.t)});
function setSpeed(rate){speed=rate;put('speed',rate+'×');$('speed').setAttribute('aria-label','Playback speed: '+rate+'×')}
$('speed').onclick=()=>{const rate=looping?clip.playbackRate:speed;setSpeed(rate===1?.5:rate===.5?.25:rate===.25?2:1);if(mode==='watch'||mode==='sim')clip.playbackRate=speed};
$('primary').onclick=()=>{
 if(pull)return;
 if(mode==='grab'){watch(activity.grab[dragIndex].t,true);return}
 if(mode==='edited'){playParts(edits,true);return}
 if(mode==='watch'&&!activity){$('smooth').click();return}
 if(mode==='watch'&&activity?.type==='edit'){$('reaction').click();return}
 if(mode==='watch'&&activity?.jump){reviewJump();return}
 if(mode==='watch')begin();else if(mode==='aim')shoot();else if(mode==='predict')lead();else if(mode==='sim'||mode==='result')begin(true)};
$('nextShot').onclick=()=>{
 if(mode!=='sim'||!sim||activity.engine||!run||run.t<run.length-.001)return;
 const next=sim.sample(sim.duration).map(p=>[p.x,p.y]);
 try{createShotEnv(next)}catch{put('tip','The balls are too close to start another shot. Try again.');return}
 activity.layout=next;activity.round++;turn=null;begin(true);
};
$('paths').onclick=()=>{
 if(mode!=='sim'||!run||activity.type!=='lab'||!activity.engine.photo)return;
 activity.engine.paths=!activity.engine.paths;layoutStage();draw(run.t);
};
$('compare').onclick=()=>{if(mode==='sim'&&run&&!(activity.round>1))playAttempt(activity.previous,!run.split)};
$('back').onclick=()=>{
 if(!activity)return;
 if(mode==='watch'&&activity.previous){returnToOriginal={time:clip.currentTime,playing:!clip.paused&&!clip.ended,speed};playAttempt(activity.previous);return}
 $('primary').disabled=false;endDrag();
 const saved=returnToOriginal;returnToOriginal=null;
 if(saved){setSpeed(saved.speed);watch(saved.time,saved.playing)}
 else watch(activity.saved,true);
 if(!$('primary').hidden)$('primary').focus({preventScroll:true});
 else $('toggle').focus({preventScroll:true});
};
for(const name of ['timeupdate','play','pause','ended','seeked'])clip.addEventListener(name,()=>{
 if(mode!=='watch')return;updateMoment();if(activity&&!hasSeen&&clip.currentTime>activity.t+.08){hasSeen=true;originalControls()}
 progress(clip.currentTime,clip.duration)
});
$('file').onchange=e=>{const file=e.target.files[0];if(file)load(file,'local')};
$('clear').onclick=()=>{clear();$('file').focus({preventScroll:true})};
/*LIBRARY*/
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('drop',e=>{
 e.preventDefault();
 const f=e.dataTransfer?.files[0];if(f)load(f,'local');
});
// Local time comparison works even when no motion model passes validation.
let range=[0,0],looping=false,reviewFrame=0;
function disableLoop(){
 cancelAnimationFrame(reviewFrame);
 looping=false;
 $('loop').setAttribute('aria-pressed','false');
 put('loop','Loop');
 if(mode==='watch'){clip.playbackRate=speed;put('speed',speed+'×')}
}
function unpin(){
 const ref=$('reference');
 ref.width=ref.height=1;show('reference',false);
 $('stage').classList.remove('pinned');delete $('stage').dataset.pin;
 $('pin').setAttribute('aria-pressed','false');put('pin','Pin frame');
}
$('pin').onclick=()=>{
 const ref=$('reference');
 if(!ref.hidden){unpin();return}
 if(mode!=='watch'||clip.readyState<2||clip.seeking)return;
 disableLoop();clip.pause();ref.width=out.width;ref.height=out.height;
 ref.getContext('2d').drawImage(clip,0,0,ref.width,ref.height);show('reference');
 $('stage').classList.add('pinned');$('stage').dataset.pin='Reference at '+clip.currentTime.toFixed(3)+' s · Scrub to compare';
 $('pin').setAttribute('aria-pressed','true');put('pin','Remove reference');
};
$('peak').onclick=()=>{
 if(!timeline)return;
 range=[timeline.start,timeline.end];describeRange();repeatRange(.5)
};
function drawProfile(){
 show('activityMap',!!timeline);
 const c=$('profile'),g=c.getContext('2d'),w=c.width,h=c.height;
 g.clearRect(0,0,w,h);
 if(!timeline)return;
 const {start,end,profile}=timeline,scale=w/profile.at(-1).t;
 const width=w/profile.length;
 for(const {t,value} of profile){
   g.fillStyle=t>=start&&t<=end?'#ffda79':'#759194';
   const height=Math.max(2,h*Math.sqrt(value));
   g.fillRect(t*scale,h-height,width*.8,height);
 }
 c.title='Relative image change in the first '+profile.at(-1).t.toFixed(1)+' seconds. Gold marks the suggested replay.';
}
function resetReview(){
 localClip=false;removeSheet();
 timeline=null;drawProfile();
 disableLoop();range=[0,0];$('review').open=false;show('review',false);
 put('rangeLabel','');put('evidence','');show('download',false);
}
function describeRange(){
 if($('review').open)makeSheet();
 put('rangeLabel',range.map(t=>t.toFixed(3)+' s').join(' → ')+' · '+(range[1]-range[0]).toFixed(3)+' s');
}
function setupReview(a){
 drawProfile();
 const j=a?.jump,m=a?.selection?.model;
 range=j?[j.takeoff,j.landing]:m?[m.start,m.end]:a?.grab?[a.grab[0].t,a.grab.at(-1).t]:[0,clip.duration];
 show('download',!!(j||m||a?.grab));show('review');describeRange();
 put('evidence',j?'Check both contacts. At this sampling rate one interval is '+Math.round(1000*j.timingUncertainty)+' ms. Posture and camera errors are additional.':
   m?'Later samples checked · '+(m.testCount??a.selection.points.filter(p=>m.period?p.t>=m.split:p.t>m.split).length)+' · '+m.kind+' error '+m.error.toFixed(2)+' px RMS at '+a.selection.width+' px wide. Straight-line error was '+m.baseline.toFixed(2)+' px. This checks the recorded path only.':
   'Set a start and end on the timeline to repeat any movement. Time steps are approximate and depend on the video frame rate.');
}
function repeatRange(rate){
 disableLoop();looping=true;
 $('loop').setAttribute('aria-pressed','true');put('loop','Stop loop');
 clip.currentTime=range[0];clip.playbackRate=rate;put('speed',rate+'×');
 function advance(){
  if(!looping||mode!=='watch')return;
  if(!clip.seeking&&(clip.ended||clip.currentTime>=range[1])){
   clip.currentTime=range[0];clip.play().catch(disableLoop);
  }
  reviewFrame=requestAnimationFrame(advance);
 }
 clip.play().catch(disableLoop);advance();
}
function reviewJump(){
 $('review').open=true;
 range=[activity.jump.takeoff,activity.jump.landing];describeRange();repeatRange(.25);
}
$('loop').onclick=()=>{if(looping){clip.pause();disableLoop()}else repeatRange(speed)};
$('resetRange').onclick=()=>{disableLoop();range=[0,clip.duration];describeRange()};
for(const [id,i] of [['markIn',0],['markOut',1]]){
 $(id).onclick=()=>{
  disableLoop();clip.pause();
  if(i===0?clip.currentTime>range[1]-.04:clip.currentTime<range[0]+.04){
   put('rangeLabel','Choose an end at least 0.04 s after the start, or reset the interval.');return
  }
  range[i]=clip.currentTime;describeRange();
 }
}
for(const [id,dir] of [['previous',-1],['forward',1]]){
 $(id).onclick=()=>{disableLoop();clip.pause();clip.currentTime=clamp(clip.currentTime+dir/30,0,clip.duration)};
}
$('download').onclick=()=>{
 const j=activity?.jump,a=activity?.selection,path=activity?.grab;
 if(!j&&!a&&!path)return;
 const rows=!a&&!j?[['time_s','width_px','height_px','tracked_x','tracked_y','radius_px'],
  ...path.map(p=>[p.t,out.width,out.height,p.x,p.y,p.r])]:j?[['takeoff_s','landing_s','airtime_s','interval_s','conditional_height_m','timing_sensitivity_m'],
  [j.takeoff,j.landing,j.flight,j.timingUncertainty,j.height,j.uncertainty]]:
  [['time_s','analysis_width_px','analysis_height_px','tracked_x','tracked_y','fit_x','fit_y','later_sample','trial_x','trial_y']];
 if(a)for(const p of a.points){
  const m=a.model,fit=m.forecast(p.t),trial=activity.previous?.sim?.options;
  const attempt=trial?m.forecast(p.t,trial):null;
  rows.push([p.t,a.width,a.height,p.x,p.y,fit.x,fit.y,Number(m.period?p.t>=m.split:p.t>m.split),attempt?.x,attempt?.y]);
 }
 const csv=rows.map(row=>row.join(',')).join('\r\n')+'\r\n';
 const link=document.createElement('a');link.download='takeover-'+(j?'jump':'motion')+'.csv';
 link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};

// A six-frame study from the original clip. Use a second decoder so review
// never seeks through unrelated frames on the main playback surface.
let sheetVideo=null,revision=0,localClip=false;
function removeSheet(){
 revision++;release(sheetVideo);sheetVideo=null;
 for(const c of $('stills').querySelectorAll('canvas'))c.width=c.height=1;
 $('stills').replaceChildren();show('saveSheet',false);put('sheetStatus','');
}
async function makeSheet(){
 removeSheet();
 if(!url||mode!=='watch'||!$('review').open)return;
 const id=revision,v=document.createElement('video');
 sheetVideo=v;v.muted=true;v.playsInline=true;v.preload='auto';
 const [a,b]=range,frames=document.createDocumentFragment();
 const ratio=Math.min(1,540/clip.videoWidth,560/clip.videoHeight);
 const width=Math.round(clip.videoWidth*ratio),height=Math.round(clip.videoHeight*ratio);
 put('sheetStatus','Reading six moments…');
 try{
  const ready=onEvent(v,'loadeddata',6500);v.src=url;await ready;
  for(let i=0;i<6;i++){
   if(id!==revision)return;
   const at=Math.min(Math.max(0,v.duration-.002),a+(b-a)*i/5);
   if(Math.abs(v.currentTime-at)>.0001){
    const moved=onEvent(v,'seeked');v.currentTime=at;await moved;
   }
   if(id!==revision)return;
   const c=canvas(width,height);c.getContext('2d').drawImage(v,0,0,width,height);
   const button=document.createElement('button'),time=at.toFixed(3)+' s';
   button.append(c,time);
   button.setAttribute('aria-label','Seek to '+time);
   button.onclick=()=>{
    disableLoop();clip.pause();clip.currentTime=at;
    for(const el of $('stills').children)el.setAttribute('aria-pressed',String(el===button));
    if($('stage').getBoundingClientRect().top<0)$('stage').scrollIntoView({block:'start'});
   };
   frames.append(button);
  }
  $('stills').append(frames);show('saveSheet',localClip);
  put('sheetStatus','Select a moment to inspect it. Times are requested seek positions.');
 }catch{
  if(id===revision)put('sheetStatus','Preview unavailable. You can still scrub the video.');
 }finally{
  if(id===revision){release(v);sheetVideo=null}
 }
}
$('review').ontoggle=()=>{if($('review').open)makeSheet();else removeSheet()};
$('saveSheet').onclick=()=>{
 const items=[...$('stills').children];
 if(!localClip||items.length!==6)return;
 const {width:w,height:h}=items[0].firstChild;
 const cols=w<h?3:2,rows=6/cols,gap=14;
 const c=canvas(cols*(w+gap)+gap,rows*(h+38)+72),g=c.getContext('2d');
 g.fillStyle='#101518';g.fillRect(0,0,c.width,c.height);
 g.font='600 19px sans-serif';g.fillStyle='#ffda79';
 g.fillText('Takeover   /   Recorded frames',gap,32,c.width-2*gap);
 for(const [i,item] of items.entries()){
  const x=gap+(w+gap)*(i%cols),y=54+Math.floor(i/cols)*(h+38);
  g.drawImage(item.firstChild,x,y);g.fillStyle='white';g.font='15px monospace';
  g.fillText(item.textContent,x,y+h+23,w);
 }
 const a=document.createElement('a');a.download='takeover-recorded-frames.jpg';a.href=c.toDataURL('image/jpeg',.94);a.click();
 c.width=c.height=1;
};

document.addEventListener('keydown',e=>{if(e.key!=='Escape'||e.defaultPrevented||document.body.classList.contains('wide'))return;if(!$('back').hidden){e.preventDefault();$('back').click()}else if(mode==='watch'&&activity?.previous){e.preventDefault();$('back').onclick()}});
window.addEventListener('pagehide',clear);
document.addEventListener('visibilitychange',()=>{if(document.hidden){disableLoop();cancelPull();if(mode==='sim'&&run?.playing)$('toggle').click();if(mode==='lead'){stop();mode='predict';show('clip',false);show('overlay');$('primary').disabled=false;paintPrediction()}else if(mode==='cut')watch(activity.saved);else clip.pause()}});
/*TOOLS*/
if(visionMode&&visionExamples)return void load(null,'c02',true);
load(null,'pool');
})();
