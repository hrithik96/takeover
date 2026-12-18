// Local preview with a separate clock. Estimates never enter timing or export.
let slowPreview=null;
function cleanupSlow(){
 const s=slowPreview;if(!s)return;
 slowPreview=null;cancelAnimationFrame(s.raf);
 s.frames.length=0;s.view.width=s.view.height=1;s.view.remove();s.bar.remove();
 busy.style.width='0';
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)slowPreview?.pause()});
$('smooth').onclick=async()=>{
 if(mode!=='watch'||scan||!Number.isFinite(clip.duration))return;
 const center=clip.currentTime;
 stop();mode='slow';layoutStage();
 const view=canvas(1,1),bar=document.createElement('div'),frames=[];
 const s=slowPreview={view,bar,frames,raf:0,pause};
 const active=()=>slowPreview===s;
 let index=0,playing=false,recorded=false;
 bar.id='slowBar';bar.className='row rail';$('stage').after(bar);
 function button(id,text,action){
  const b=document.createElement('button');b.id=id;b.className='small';b.textContent=text;b.onclick=action;bar.append(b);return b
 }
 const play=button('slowPlay','Play',()=>playing?pause():start());play.style.minWidth='74px';
 const slider=document.createElement('input');slider.id='slowSeek';slider.type='range';slider.min=slider.value=0;slider.style.flexBasis='92px';
 slider.setAttribute('aria-label','Step through slow motion');slider.oninput=()=>{pause();draw(+slider.value)};
 const stamp=document.createElement('span');stamp.className='mono';stamp.style.minWidth='20ch';bar.append(slider,stamp);
 const compare=button('slowRecorded','Recorded only',()=>{
  recorded=!recorded;compare.setAttribute('aria-pressed',String(recorded));
  compare.textContent=recorded?'Include estimates':'Recorded only';draw(index);
 });
 compare.setAttribute('aria-pressed','false');
 const exit=button('slowExit','Cancel',()=>leave());
 function leave(message){
  if(!active())return;
  watch(center);
  if(message)put('tip',message);
  $('smooth').focus({preventScroll:true});
 }
 function pause(){
  playing=false;cancelAnimationFrame(s.raf);play.textContent=index===frames.length-1?'Replay':'Play';
 }
 function draw(i){
  index=i;slider.value=i;
  const f=frames[i],estimate=!recorded&&f.estimate;
  view.getContext('2d').putImageData(estimate||f.source,0,0);
  const kind=estimate?'Estimated':f.t===f.source.t?'Recorded':'Held';
  stamp.textContent=f.t.toFixed(3)+' s · '+kind;
  slider.setAttribute('aria-valuetext',stamp.textContent);
  if(!playing)play.textContent=i===frames.length-1?'Replay':'Play';
 }
 function start(){
  if(index===frames.length-1)draw(0);
  const origin=performance.now(),from=frames[index].t;
  playing=true;play.textContent='Pause';
  function tick(now){
   if(!active()||!playing)return;
   const t=from+(now-origin)/4000;
   let i=index;while(i+1<frames.length&&frames[i+1].t<=t)i++;
   if(i!==index)draw(i);
   if(index===frames.length-1)pause();else s.raf=requestAnimationFrame(tick);
  }
  s.raf=requestAnimationFrame(tick);
 }
 play.hidden=slider.hidden=compare.hidden=true;exit.focus({preventScroll:true});
 label('Preparing preview');controls('Building slow motion','Sampling a short interval around the playhead.');
 try{
  // Limit portrait previews to about the same memory as landscape ones.
  const width=Math.min(320,Math.floor(Math.sqrt(76800*clip.videoWidth/clip.videoHeight)));
  if(width<64)throw Error('Unsupported aspect ratio');
  const samples=await sampleWindow(center,1.5,width,24);
  if(!active())return;
  if(samples.length<2)throw Error('Insufficient frames');
  let count=0;
  for(let i=1;i<samples.length;i++){
   const a=samples[i-1],b=samples[i];
   if(!(b.t>a.t))throw Error('Invalid timestamps');
   const mid=interpolateFrame(a,b,.5);
   const estimate=mid?new ImageData(mid.data,mid.width,mid.height):null;
   if(estimate)count++;
   frames.push({source:a,t:a.t},{source:a,t:(a.t+b.t)/2,estimate});
   busy.style.width=100*i/(samples.length-1)+'%';
   await new Promise(resolve=>setTimeout(resolve,0));if(!active())return;
  }
  if(!count)return leave('No reliable intermediate frames here. Try another point or use the playback speed control.');
  const last=samples.at(-1);frames.push({source:last,t:last.t});
  view.width=last.width;view.height=last.height;view.id='slowView';
  view.setAttribute('aria-label','Quarter-speed preview with estimated frames');
  $('stage').append(view);show('clip',false);busy.style.width='0';
  slider.max=frames.length-1;play.hidden=slider.hidden=compare.hidden=false;exit.textContent='Back to video';
  label('Slow motion · 0.25×',true);
  controls('Slow motion at quarter speed',count+' estimated frames. Edges can distort. Held frames repeat the last sample. Use the original for measurements.');
  draw(0);if(!document.hidden)start();
 }catch{leave('Slow motion unavailable here. Try another point or use the playback speed control.')}
};
