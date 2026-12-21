// Part of the player closure. Keep video-derived state scoped to one selection.
const visionMode=document.body.dataset.vision;
// The portable launcher already contains both models. Public hosting and
// remote origins never start a large second download automatically.
const autoVision=visionMode==='clip'&&location.hostname==='127.0.0.1'&&location.hash==='#auto';
const visionExamples=autoVision||location.hash==='#ai';
let sceneJob=null,windows=[],currentScene=null;
let deepController=null,insight=null,analysisFrames=null,replayFrames=null;
if(visionMode==='clip')document.querySelector('footer').textContent='Open a video for on-device AI · About 100 MB of model files on first use. Your video stays in this tab.';
if(autoVision)document.querySelector('footer').textContent='Local AI · If CLIP is unsure, SmolVLM2 checks three frames. You can play immediately or cancel the second check.';
if(visionMode==='ollama')document.querySelector('footer').textContent='Local AI · Three stills go to the model server on this computer.';
// Only reuse a successful worker between moments of the same recording.
// Abort, Clear, load and idle expiry all release its entire WASM heap.
let idleClip=null,idleTimer;
function discardClip(){
 clearTimeout(idleTimer);idleClip?.terminate();idleClip=null;
}
function clearVision(){
 discardClip();
 deepController?.abort();deepController=null;
 show('deeper',false); TakeoverChallenge.close();TakeoverForecastUI.close();TakeoverProbe.close();
 resetWindows();
 insight=null;analysisFrames=null;replayFrames=null;
 $('askHere').disabled=false;
 show('insight',false);show('tryInsight',false);
 put('visionTitle','');put('visionDetail','');put('tryInsight','');
}
function displayVision(title,detail,button){
 put('visionTitle',title);put('visionDetail',detail);
 put('tryInsight',button||'');show('tryInsight',!!button);
 show('insight',mode==='watch');
}
function modelFrames(frames,event){
 // Keep distinct before/peak/after samples even when the peak is an endpoint.
 const before=frames[0],after=frames.at(-1);
 const middle=frames.slice(1,-1).reduce((a,b)=>!a||Math.abs(b.t-event.t)<Math.abs(a.t-event.t)?b:a,null);
 return middle?[before,middle,after]:[];
}
function askClip(frames,signal,deep=false,focus=null){
 return new Promise((resolve,reject)=>{
  if(signal.aborted||frames.length!==3)return reject(Error('Vision unavailable'));
  const worker=(!deep&&idleClip)||new Worker(deep?'./vision/smol-worker.js':'./vision/vision-worker.js',{type:'module'});
  if(!deep){clearTimeout(idleTimer);idleClip=null}
  let done=false;
  function finish(result){
   if(done)return;
   done=true;
   clearTimeout(timer);signal.removeEventListener('abort',abort);
   worker.onmessage=worker.onerror=worker.onmessageerror=null;
   const valid=!result?.failed&&typeof result?.observation==='string'&&result.observation.length<=1500;
   if(valid&&!deep){
    idleClip=worker;idleTimer=setTimeout(discardClip,45000);
   }else worker.terminate();
   if(valid)resolve(result.observation);
   else reject(Error('Vision unavailable'));
  }
  const abort=()=>finish(null),timer=setTimeout(abort,deep?240000:120000);
  signal.addEventListener('abort',abort,{once:true});
  worker.onerror=worker.onmessageerror=abort;
  worker.onmessage=({data})=>{
   if(signal.aborted)return;
   if(data?.stage&&deep)put('visionDetail','SmolVLM2 is reading three frames on this device. This can take a minute.');
   else if(data?.stage)displayVision('Reading three frames…','CLIP is running on this device.');
   else finish(data);
  };
  try{worker.postMessage(frames.map(({t,width,height,data})=>({t,width,height,data,focus})))}catch{abort()}
 });
}
async function askLocal(frames,signal){
 const images=frames.map(({width,height,data})=>{
  const c=canvas(width,height);
  c.getContext('2d').putImageData(new ImageData(data,width,height),0,0);
  return c.toDataURL('image/jpeg',.9).split(',')[1];
 });
 const response=await fetch('/describe',{method:'POST',credentials:'omit',redirect:'error',
  headers:{'Content-Type':'application/json'},signal:AbortSignal.any([signal,AbortSignal.timeout(90000)]),body:JSON.stringify({images})});
 if(!response.ok)throw Error('Local model unavailable');
 const {observation}=await response.json();
 if(typeof observation!=='string'||observation.length>480)throw Error('Invalid local observation');
 return observation;
}
// Upgrade unscored comparisons from analysis samples to the recording. Keep
// the fast preview if the browser seeks to a different frame or decode fails.
async function detailPair(pair,signal){
 const source=url,key=epoch,v=document.createElement('video');
 const scale=Math.min(1,1280/Math.max(clip.videoWidth,clip.videoHeight));
 const w=Math.round(clip.videoWidth*scale),h=Math.round(clip.videoHeight*scale);
 if(Math.max(w,h)<=Math.max(pair[0].width,pair[0].height)||!source||signal.aborted)return;
 const c=canvas(w,h),g=c.getContext('2d',{willReadFrequently:true});
 const small=canvas(pair[0].width,pair[0].height),check=small.getContext('2d',{willReadFrequently:true});
 const cancel=()=>release(v);
 signal.addEventListener('abort',cancel,{once:true});
 try{
  v.preload='auto';v.playsInline=true;v.muted=true;
  const ready=onEvent(v,'loadeddata');v.src=source;await ready;
  const result=[];
  for(const f of pair){
   if(signal.aborted||epoch!==key)return;
   if(Math.abs(v.currentTime-f.t)>.0001){
    const seek=onEvent(v,'seeked');v.currentTime=f.t;await seek;
   }
   if(signal.aborted||epoch!==key)return;
   g.drawImage(v,0,0,w,h);
   check.drawImage(c,0,0,f.width,f.height);
   const data=check.getImageData(0,0,f.width,f.height).data;
   let total=0,large=0;
   for(let i=0;i<data.length;i+=4){
    const d=(Math.abs(data[i]-f.data[i])+Math.abs(data[i+1]-f.data[i+1])+Math.abs(data[i+2]-f.data[i+2]))/3;
    total+=d;if(d>35)large++;
   }
   if(total>6*f.width*f.height||large>.005*f.width*f.height)return;
   result.push({width:w,height:h,data:g.getImageData(0,0,w,h).data,t:f.t});
  }
  return result;
 }finally{
  signal.removeEventListener('abort',cancel);release(v);c.width=small.width=1;
 }
}
function motionPlan(event){
 if(!event)return {title:'What changed?',question:'Slide between the two views. Which outlines or colours changed?',
  explanation:'Compare the same edge in both views. A change in brightness can look like motion even if the edge stays still.',action:'compare'};
 if(event.kind==='localized')return {title:'Find the change',question:'Look across the whole frame. Tap the patch with the strongest change, even if it’s in the background.',
  explanation:'This marker follows the strongest local change across samples. Shadows and reflections can change pixels too.',action:'locate'};
 return {title:'Catch the change',question:'Pause when the whole picture changes most. Any part of the frame can count.',
  explanation:'The target is a peak in visual change. Camera motion and lighting can affect it.',action:'timing'};
}
function resetWindows(){
 sceneJob?.abort();sceneJob=null;
 for(const c of $('sceneSwitch').querySelectorAll('canvas'))c.width=c.height=1;
 $('sceneSwitch').replaceChildren();show('sceneSwitch',false);show('forecast',false);show('study',false);show('probe',false);
 windows=[];currentScene=null;insight=null;
}
function makeWindow(frames,event,evidence){
 const subset=frames.filter(f=>f.t>=event.start&&f.t<=event.end);
 if(subset.length<3)return null;
 // A slow change can span a longer interval than the normal replay.
 if(evidence&&evidence.from<subset[0].t)subset.unshift(frames.find(f=>f.t===evidence.from));
 return {event,evidence,frames:subset};
}
function showWindows(){
 const strip=$('sceneSwitch');
 for(const item of [...windows].sort((a,b)=>a.event.t-b.event.t)){
  const button=document.createElement('button'),label=document.createElement('span');
  const f=item.frames.find(f=>f.t===item.event.t)||modelFrames(item.frames,item.event)[1];
  const image=canvas(f.width,f.height);
  image.getContext('2d').putImageData(new ImageData(f.data,f.width,f.height),0,0);
  image.setAttribute('aria-hidden','true');
  label.textContent=item.event.t.toFixed(1)+' s';
  button.title='View moment at '+label.textContent;
  button.setAttribute('aria-label',button.title);
  button.append(image,label);strip.append(button);item.button=button;
  button.onclick=()=>{
   if(mode!=='watch'||scan)return;
   clip.pause();disableLoop();clip.currentTime=item.event.t;
   if(item!==currentScene)chooseScene(item);
  };
 }
 show('sceneSwitch');
}
// Each window owns its samples and result. Changing the selection cancels
// in-flight work. Returning to a completed moment reuses its local answer.
async function chooseScene(item){
 sceneJob?.abort();deepController?.abort();deepController=null;
 const job=new AbortController();sceneJob=job;currentScene=item;
 const signal=job.signal;
 for(const window of windows)window.button.setAttribute('aria-pressed',String(window===item));
 insight=null;show('deeper',false);show('forecast',false);show('study',false);show('probe',false);show('tryInsight',false);
 $('askHere').disabled=true;
 try{
  if(!item.answer)await readScene(item,signal);
  if(signal.aborted||item!==currentScene)return;
  insight=item.answer;
  displayAnswer();
 }catch{
  if(!signal.aborted)displayVision('Could not read these frames','Try a different moment.');
 }finally{
  if(!signal.aborted)$('askHere').disabled=false;
 }
 if(autoVision&&!signal.aborted&&item===currentScene&&item.event.score&&item.answer&&
    !item.answer.model&&!item.answer.error&&!item.autoTried&&!item.answer.second){
  item.autoTried=true;
  readDeeper(true);
 }
}
async function startVision(frames,signal){
 if(signal.aborted||$('askHere').disabled)return;
 resetWindows();
 $('askHere').disabled=true;show('deeper',false);
 try{
  if(!frames?.length){
   displayVision('Sampling the recording…','Looking for motion near the playhead.');
   frames=await sampleWindow(clip.currentTime,3,320,8);
  }
  if(signal.aborted)return;
  if(!frames||frames.length<3)throw Error('Too few frames');
  const maps=new Map();
  windows=TakeoverMoments.detect(frames,(e,map)=>maps.set(e,map))
   .map(event=>makeWindow(frames,event,maps.get(event))).filter(Boolean);
  if(!windows.length){
   const event={t:frames[Math.floor(frames.length/2)].t,start:frames[0].t,end:frames.at(-1).t,kind:'distributed',x:.5,y:.5};
   windows=[{event,frames}];
  }
  showWindows();
  frames=null;
  await chooseScene(windows[0]);
 }catch{
  if(!signal.aborted){
   $('askHere').disabled=false;
   displayVision('Could not read these frames','Try a different point in the video.');
  }
 }
}
$('askHere').onclick=()=>{
 if(mode!=='watch'||scan)return;
 clip.pause();disableLoop();$('explore').open=$('review').open=false;
 startVision(null,controller.signal);
};
async function readScene(item,signal){
 const {event,frames:samples}=item,peak=event.score?event:null;
 const focus=event.kind==='localized'?{x:event.x,y:event.y}:null;
 let track=null;
 if(focus&&globalThis.TakeoverForecast){
  try{track=TakeoverForecast.find(samples,event)}catch{ /* Keep the measured image activity. */ }
 }
 const local=visionMode==='ollama',model=local?'Gemma 4':'CLIP';
 const picks=modelFrames(samples,event);
 let observation='',error=false;
 $('forecast').before($('probe'));
 show('probe',!!peak);
 if(track){
  insight={frames:samples,track};
  show('forecast');
 }
 if(visionMode&&peak){
  displayVision(local?'Reading three frames…':'Loading on-device AI…',local?'Using Gemma on this computer.':autoVision?'Checking this moment on your computer.':'First use downloads about 100 MB. You can keep playing.');
  try{observation=await (local?askLocal(picks,signal):askClip(picks,signal,false,focus))}
  catch{error=true}
  if(signal.aborted)return;
 }
 const planner=local?TakeoverMoments:TakeoverScenes;
 // A round-looking patch can be paint or a reflection. Do not ask
 // about rolling without a separately verified, moving feature.
 if(!track&&observation==='a ball rolling on a table')observation='';
 let suggestion=peak&&planner.plan(event,observation);
 if(!track&&suggestion?.title==='Rolling or sliding?')suggestion=null;
 const study=suggestion&&planner.plan(event,observation,true);
 if(!suggestion)observation='';
 const plan=suggestion||motionPlan(peak);

 item.answer={frames:samples,event,evidence:item.evidence,plan,study,track,model:observation?model:null,error};
}
function displayAnswer(){
 const {model,plan,error,track,second}=insight;
 const detail=!insight.event.score?'No distinct motion found · Compare two stills':model?'AI suggestion · '+model:!visionMode?'Recorded frames':
   error?'AI unavailable · Recorded frames':'No clear AI match · Recorded frames';
 const verb={compare:'Compare frames',locate:'Find the change',timing:'Try timing'}[plan.action];
 displayVision(plan.title,second==='declined'?'No clear second match. The original activity is still available.':detail,verb===plan.title?'Try it':verb);
 // Keep up to two activities on the main row. Additional tools stay accessible.
 if(track||(insight.study&&plan.action!=='compare')){
  ($('explore').hidden?$('reviewButtons'):$('tools')).append($('probe'));
 }else $('forecast').before($('probe'));
 show('probe',!!insight.event.score);
 show('forecast',!!track);show('study',!!insight.study&&plan.action!=='compare');
 put('deeper',autoVision?'Look closer':'Look closer · 182 MB');show('deeper',visionMode==='clip'&&!!insight.event.score&&!error&&!second);
}
$('probe').onclick=()=>{
 if(!currentScene?.event.score||mode!=='watch'||scan)return;
 disableLoop();clip.pause();TakeoverProbe.open(currentScene);
};
$('forecast').onclick=()=>{
 if(!insight?.track||mode!=='watch'||scan)return;
 disableLoop();clip.pause();TakeoverForecastUI.open(insight.frames,insight.track);
};
$('study').onclick=()=>{
 if(!insight?.study||mode!=='watch'||scan)return;
 disableLoop();clip.pause();TakeoverChallenge.open({...insight,plan:insight.study,detailPair});
};
$('tryInsight').onclick=()=>{
 if(!insight?.plan||mode!=='watch'||scan)return;
 disableLoop();clip.pause();TakeoverChallenge.open(insight.plan.action==='compare'?{...insight,detailPair}:
  {...insight,model:null,plan:motionPlan({...insight.event,kind:insight.plan.action==='locate'?'localized':'distributed'})});
};

// A slower second opinion. Keep the first challenge available throughout.
$('deeper').onclick=()=>readDeeper(false);
async function readDeeper(automatic){
 if(deepController){deepController.abort();return}
 if(!insight?.plan||visionMode!=='clip'||(!automatic&&mode!=='watch')||scan)return;
 discardClip();
 const base=insight,detail=$('visionDetail').textContent,job=new AbortController();
 deepController=job;
 $('askHere').disabled=true;
 put('deeper','Cancel');put('visionDetail',autoVision?'SmolVLM2 is checking this moment. You can play now.':'Loading SmolVLM2 on this device · 182 MB on first use');
 try{
  const text=await askClip(modelFrames(base.frames,base.event),job.signal,true);
  if(insight!==base||job.signal.aborted)return;
  const plan=TakeoverMoments.plan(base.event,text);
  const supported=plan&&(base.track||plan.title!=='Rolling or sliding?')&&(base.event.score||plan.action==='compare');
  currentScene.answer=insight=supported?{...base,plan,study:TakeoverMoments.plan(base.event,text,true),model:'SmolVLM2',second:'used'}:{...base,second:'declined'};
  displayAnswer();
 }catch{
  if(insight===base)put('visionDetail',job.signal.aborted?detail:'Second model unavailable. The original activity is still available.');
 }finally{
  if(deepController===job){
   deepController=null;$('askHere').disabled=false;
   put('deeper',autoVision?'Look closer':'Look closer · 182 MB');show('deeper',insight===base);
  }
 }
}
