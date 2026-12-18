// Decode a bounded time range offscreen. The displayed video never seeks.
let cancelWindow=null;
async function sampleWindow(centerSeconds,spanSeconds,width=320,fps=15){
 cancelWindow?.();
 const key=epoch,v=document.createElement('video'),d=clip.duration;
 const widthPx=Math.max(32,Math.min(1280,Math.round(width),Math.floor(1024*clip.videoWidth/clip.videoHeight))),h=Math.max(1,Math.round(widthPx*clip.videoHeight/clip.videoWidth));
 const budget=Math.min(240,Math.floor(80*1024*1024/(4*widthPx*h)));
 const span=Math.min(d,spanSeconds,(budget-1)/fps),start=clamp(centerSeconds-span/2,0,d-span);
 const frames=[],c=canvas(widthPx,h),g=c.getContext('2d',{willReadFrequently:true});
 let abort;
 const canceled=new Promise((_,reject)=>{abort=()=>reject(new DOMException('Window closed','AbortError'))});
 const wait=event=>Promise.race([onEvent(v,event,4000),canceled]);
 cancelWindow=abort;
 try{
  v.preload='auto';v.playsInline=true;v.muted=true;
  const ready=wait('loadeddata');v.src=url;await ready;
  for(let i=0;i<budget&&i<=Math.round(span*fps);i++){
   if(key!==epoch||cancelWindow!==abort)throw new DOMException('Window closed','AbortError');
   const t=Math.min(start+i/fps,d-.001);
   if(Math.abs(v.currentTime-t)>.0001){const loaded=wait('seeked');v.currentTime=t;await loaded}
   g.drawImage(v,0,0,widthPx,h);
   const f=g.getImageData(0,0,widthPx,h);f.t=v.currentTime;frames.push(f);
  }
  return frames;
 }finally{if(cancelWindow===abort)cancelWindow=null;release(v);c.width=c.height=1}
}
function cleanupTools(){
 cancelWindow?.();cancelWindow=null;
 if(typeof cleanupReaction==='function')cleanupReaction();
 if(typeof cleanupField==='function')cleanupField();
 if(typeof cleanupPoint==='function')cleanupPoint();
 if(typeof cleanupSlow==='function')cleanupSlow();
 if(typeof cleanupTether==='function')cleanupTether();
}
