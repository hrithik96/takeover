// Short local playback against a specific decoded sample, independent of the video clock.
let reactionSession=null;
function cleanupReaction(){
 const s=reactionSession;if(!s)return;
 reactionSession=null;cancelAnimationFrame(s.raf);s.panel.remove();s.bar.remove();
 document.removeEventListener('visibilitychange',s.interrupt);
}
function reactionTargets(frames){
 const motion=motionTimeline(frames),ranked=[];
 for(let i=1;i<frames.length;i++){
  const f=frames[i],p=frames[i-1];
  if(f.t-frames[0].t<.65||frames.at(-1).t-f.t<.4)continue;
  // Skip duplicate images (source FPS can be lower than our sample rate).
  let changed=0;
  for(let k=0;k<f.data.length;k+=12){
   if(Math.abs(f.data[k]-p.data[k])+Math.abs(f.data[k+1]-p.data[k+1])+Math.abs(f.data[k+2]-p.data[k+2])>48)changed++;
  }
  if(changed>=3)ranked.push({i,score:motion?motion.profile[i].value:changed});
 }
 ranked.sort((a,b)=>b.score-a.score);
 const picks=[];
 for(const {i} of ranked)if(picks.every(j=>Math.abs(frames[i].t-frames[j].t)>.35))picks.push(i);
 return picks;
}
$('reaction').onclick=async()=>{
 if(mode!=='watch'||scan||!Number.isFinite(clip.duration))return;
 const saved=clip.currentTime;
 stop();mode='reaction';layoutStage();
 const panel=document.createElement('div'),bar=document.createElement('div');
 const s=reactionSession={panel,bar,raf:0,interrupt};
 const active=()=>reactionSession===s;
 let frames=[],targets=[],round=0,rate=1,phase='loading',index=0;
 panel.id='reactionPanel';panel.style.cssText='position:absolute;inset:0;display:flex;gap:4px';
 bar.id='reactionBar';bar.style.cssText='display:flex;gap:7px;flex-wrap:wrap;margin-top:12px';
 $('stage').append(panel);$('stage').after(bar);
 function button(id,text,action){
  const b=document.createElement('button');b.id=id;b.textContent=text;b.onclick=action;b.hidden=true;bar.append(b);return b;
 }
 const start=button('reactionStart','Start',begin),tap=button('reactionTap','Catch',catchFrame);
 start.className=tap.className='gold';
 const pace=button('reactionSpeed','1×',()=>{rate=rate===1 ? .5 : 1;pace.textContent=rate+'×';pace.setAttribute('aria-pressed',String(rate===.5))});
 pace.setAttribute('title','Change playback speed');pace.setAttribute('aria-label','Toggle half speed');pace.setAttribute('aria-pressed','false');
 const next=button('reactionNext','New target',()=>{round=(round+1)%targets.length;ready()});
 const exit=button('reactionExit','Cancel',()=>leave());exit.hidden=false;exit.focus({preventScroll:true});
 function leave(message){
  if(!active())return;
  watch(saved);
  if(message)put('tip',message);$('reaction').focus({preventScroll:true});
 }
 function pane(id){
  const box=document.createElement('div'),view=canvas(1,1),caption=document.createElement('span');
  box.style.cssText='position:relative;flex:1;min-width:0';view.id=id;
  caption.style.cssText='position:absolute;top:6px;left:6px;background:#101114e6;padding:4px 7px;border-radius:5px;font-size:12px;pointer-events:none';
  box.append(view,caption);panel.append(box);
  return {box,view,caption,draw(i){
   const f=frames[i];if(view.width!==f.width||view.height!==f.height){view.width=f.width;view.height=f.height}
   view.getContext('2d').putImageData(f,0,0);
  }};
 }
 const first=pane('reactionView'),second=pane('reactionGoal');second.box.hidden=true;
 function buttons(playing){
  tap.hidden=!playing;start.hidden=pace.hidden=playing;next.hidden=playing||targets.length<2;
  (playing?tap:start).focus({preventScroll:true});
 }
 function ready(reason){
  cancelAnimationFrame(s.raf);phase='ready';second.box.hidden=true;first.view.style.cursor='default';
  first.caption.textContent='Target';first.draw(targets[round]);label('Timing practice');
  controls(reason||'Remember this frame','Start the replay, then tap the video or press Space when this frame returns.');
  start.textContent='Start';buttons(false);
 }
 function interrupt(){if(document.hidden&&active()&&(phase==='play'||phase==='preview'))ready('Replay interrupted. Start again.')}
 function begin(){
  if(!active()||!['ready','result'].includes(phase))return;
  ready();phase='preview';buttons(true);tap.disabled=true;tap.textContent='Get ready';
  controls('Watch for this frame','Catch it with a tap or Space.');
  const goal=targets[round],targetTime=frames[goal].t;
  const from=frames.findIndex(f=>f.t>=targetTime-1.5),end=frames.findLastIndex(f=>f.t<=targetTime+1);
  const beginAt=performance.now()+1100;
  function tick(now){
   if(!active())return;
   if(now>=beginAt){
    if(phase==='preview'){
     phase='play';index=from;first.caption.textContent='Replay · '+rate+'×';first.view.style.cursor='pointer';
     tap.disabled=false;tap.textContent='Catch';tap.focus({preventScroll:true});first.draw(index);
    }
    const t=frames[from].t+(now-beginAt)*rate/1000;
    let i=index;while(i<end&&frames[i+1].t<=t)i++;
    if(i>goal&&index<goal)return ready('Playback skipped the target. Try again.');
    if(i!==index){index=i;first.draw(i)}
    if(t>frames[end].t+.05)return result(false);
   }
   s.raf=requestAnimationFrame(tick);
  }
  s.raf=requestAnimationFrame(tick);
 }
 function catchFrame(){if(active()&&phase==='play')result(true)}
 function press(e){if(e.isPrimary&&e.button===0)catchFrame()}
 first.view.onpointerdown=tap.onpointerdown=press;
 tap.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)catchFrame()}};
 start.onkeydown=e=>{if(e.repeat)e.preventDefault()};
 function result(caught){
  cancelAnimationFrame(s.raf);phase='result';first.view.style.cursor='default';
  const goal=targets[round],a=frames[index].t,b=frames[goal].t,delta=Math.round((a-b)*1000);
  first.caption.textContent=(caught?'Yours':'End')+' · '+a.toFixed(3)+' s';
  second.box.hidden=false;second.draw(goal);second.caption.textContent='Target · '+b.toFixed(3)+' s';
  const score=delta===0?'Same sample · 0 ms':Math.abs(delta)+' ms '+(delta<0?'early':'late');
  const interval=Math.round(1000*(frames.at(-1).t-frames[0].t)/(frames.length-1));
  controls(caught?score:'Time ran out','Compared in clip time at '+rate+'× playback. Samples average '+interval+' ms apart.');
  start.textContent='Retry';buttons(false);
 }
 label('Timing practice');controls('Finding a target','Looking for motion near the strongest change in the clip.');
 document.addEventListener('visibilitychange',interrupt);
 try{
  const width=Math.min(360,Math.floor(Math.sqrt(78000*clip.videoWidth/clip.videoHeight)));
  if(width<64)throw Error('Unsupported aspect ratio');
  const center=timeline?.peak??(saved||clip.duration/2);
  const start=clamp(center-2,0,Math.max(0,clip.duration-4));
  const cached=replayFrames?.filter(f=>f.t>=start&&f.t<=start+4);
  // Avoid dozens of expensive 4K seeks for an already decoded interval.
  if(cached?.length>=16&&cached.at(-1).t>=Math.min(start+4,clip.duration)-.15){
   frames=cached.map(f=>Object.assign(new ImageData(f.data,f.width,f.height),{t:f.t}));
  }else frames=await sampleWindow(center,4,width,24);
  if(!active())return;
  targets=reactionTargets(frames);
  if(!targets.length)return leave('No clear movement with enough replay time. Try another clip.');
  show('clip',false);exit.textContent='Back to video';ready();
  $('stage').scrollIntoView({block:'center'});
 }catch{leave('Could not sample a replay here. Try another clip.')}
};
