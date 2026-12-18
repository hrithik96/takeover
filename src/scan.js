// Sequential decoding keeps a 4K file from seeking back to the same keyframe
// once per sample. Use frame presentation times. The decoded preview is kept
// only for this analysis and the small range the user can drag through.
globalThis.scanLargeVideo=async function(v,limit,thumb,snap,read,live,progress){
 const frames=[],intervals=[],times=[];
 if(!v.requestVideoFrameCallback)return frames;
 const rate=v.playbackRate;
 try {
  await new Promise((ok,bad)=>{
   let id,closed=false,prev=null,prevTime=0;
   function finish(e){
    if(closed)return;closed=true;clearTimeout(timer);v.pause();v.cancelVideoFrameCallback(id);
    v.removeEventListener('ended',end);v.removeEventListener('emptied',abort);
    if(e)bad(e);else ok()
   }
   function add(image,pts=prevTime){
    if(!image)return;
    times.push(pts);
    const low=read(image);
    frames.push({width:low.width,height:low.height,data:low.data,t:frames.length/10});
    progress(frames.length/10);
   }
   function end(){
    if(prev&&frames.length/10<=limit&&frames.length/10-prevTime<.12)add(prev);
    finish();
   }
   function abort(){finish(Error('cancelled'))}
   function tick(_,f){
    if(closed)return;
    try{
     live();
     const t=f.mediaTime, image=snap(thumb);
     if(t>prevTime)intervals.push(t-prevTime);
     while(t>=frames.length/10-1e-5){

      if(t>frames.length/10+.00001)add(prev);else add(image,t);
      if(frames.length/10>limit)return finish();
     }
     prev=image;prevTime=t;id=v.requestVideoFrameCallback(tick);
    }catch(e){finish(e)}
   }
   const timer=setTimeout(()=>finish(Error('decode timeout')),6100);
   v.addEventListener('ended',end);v.addEventListener('emptied',abort);
   prev=snap(thumb);add(prev);v.playbackRate=2.8;id=v.requestVideoFrameCallback(tick);v.play().catch(finish)
  });
  // A skipped callback can leave a moving object a complete frame behind.
  // Estimate source cadence from presentation timestamps, then explicitly
  // seek questionable samples. Do not invent a time for a repaired image.
  const period=intervals.sort((a,b)=>a-b)[Math.floor(intervals.length*.25)];
  if(!period)throw Error('no timing data');
  // If both neighbours and the sample look the same, keep that still
  // thumbnail for discovery. Always repair long gaps and moving regions.
  function differs(a,b){
   if(!a||!b)return true;
   const x=a.data,y=b.data;
   let n=0;
   for(let k=0;k<x.length;k+=4){
    const r=x[k]-y[k],g=x[k+1]-y[k+1],b=x[k+2]-y[k+2];
    if(r*r+g*g+b*b>1444&&++n>=6)return true;
   }
   return false
  }
  for(let i=0;i<frames.length;i++){
   const t=frames[i].t;
   if(t-times[i]<period-.0001)continue;
   if(t-times[i]<.14&&!differs(frames[i-1],frames[i])&&!differs(frames[i],frames[i+1])){
     frames[i].stillGap=true;
     continue
   }
   live();
   await new Promise((ok,bad)=>{
    const finish=()=>{
     v.removeEventListener('seeked',ready);v.removeEventListener('emptied',abort);clearTimeout(timer)
    };
    const ready=()=>{finish();ok()},abort=()=>{finish();bad(Error('seek failed'))};
    const timer=setTimeout(abort,1500);
    v.addEventListener('seeked',ready);v.addEventListener('emptied',abort);
    v.currentTime=t;
   });
   live();
   const low=read(snap(thumb));
   frames[i]={width:low.width,height:low.height,data:low.data,t,repaired:true};
  }
 }catch{frames.length=0}
 finally{v.pause();v.playbackRate=rate}
 return frames
}
