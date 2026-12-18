// Inserted inside the player closure. Borrow its replay, compare and input
// controls for this experiment, restoring the original activity on exit.
let fieldSession=null;
function cleanupField(){
  if(!fieldSession)return;
  activity=fieldSession.original;
  if(!activity){
    const {title,tip}=fieldSession;
    label('Original');controls(title,tip);
  }
  fieldSession=null;
}
$('stir').onclick=async()=>{
  if(mode!=='watch'||fieldSession||!Number.isFinite(clip.duration))return;
  const saved=clip.currentTime;
  const session=fieldSession={original:activity,title:$('title').textContent,tip:$('tip').textContent};
  stop();mode='field-loading';layoutStage();
  label('Recorded video');controls('Finding motion…','Looking for moving details near the playhead.');
  const span=Math.min(8,clip.duration),center=clamp(saved,span/2,clip.duration-span/2);
  const width=Math.max(40,Math.min(320,Math.floor(400*out.width/out.height)));
  let failure='This section has too little consistent motion. Try a different moment.';
  try{
    const frames=await sampleWindow(center,span,width,12);
    if(session!==fieldSession)return;
    const engine=createField(frames,out.width,out.height,clip);
    if(engine){
      activity={type:'lab',engine,t:engine.t,saved};
      begin();return;
    }
  }catch{
    failure='Could not read enough frames here. Try a different moment.';
  }
  if(session===fieldSession){watch(saved);put('tip',failure)}
};
