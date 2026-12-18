// Single silent VP8 track. Sizes use four-byte EBML VINTs with a bounded
// payload. Each key frame starts a cluster so block timecodes stay small.
function webm(chunks,w,h,fps,credit){
 const bytes=(...values)=>new Uint8Array(values);
 const uint=n=>{const a=[];do{a.unshift(n%256);n=Math.floor(n/256)}while(n);return bytes(...a)};
 const str=s=>new TextEncoder().encode(s);
 function element(id,...data){
  const size=data.reduce((s,b)=>s+(b.size??b.byteLength),0);
  if(size>=0x0fffffff)throw Error('Export too large');
  return new Blob([uint(id),uint(size+0x10000000),...data]);
 }
 const number=(id,n)=>element(id,uint(n)),text=(id,t)=>element(id,str(t));
 const header=element(0x1a45dfa3,number(0x4286,1),number(0x42f7,1),number(0x42f2,4),number(0x42f3,8),text(0x4282,'webm'),number(0x4287,2),number(0x4285,2));
 const duration=new DataView(new ArrayBuffer(8));duration.setFloat64(0,1000*chunks.length/fps);
 const info=element(0x1549a966,number(0x2ad7b1,1000000),element(0x4489,duration),text(0x4d80,'Takeover'),text(0x5741,'Takeover'),text(0x7ba9,credit));
 const track=element(0x1654ae6b,element(0xae,number(0xd7,1),number(0x73c5,1),number(0x83,1),text(0x86,'V_VP8'),number(0x23e383,Math.round(1e9/fps)),element(0xe0,number(0xb0,w),number(0xba,h))));
 const clusters=[];let base=0,blocks=[];
 for(const {t,key,data} of chunks){
  if(key){if(blocks.length)clusters.push(element(0x1f43b675,...blocks));base=t;blocks=[number(0xe7,t)]}
  const offset=t-base;
  if(offset<0||offset>32767)throw Error('Invalid timing');
  blocks.push(element(0xa3,bytes(0x81,offset>>8,offset&255,key?128:0),data));
 }
 clusters.push(element(0x1f43b675,...blocks));
 return new Blob([header,element(0x18538067,info,track,...clusters)],{type:'video/webm'});
}
let exporting=null;
function cancelExport(){
 if(!exporting)return;
 exporting=null;
 for(const id of ['primary','back','paths','toggle','scrub','speed','compare','nextShot'])$(id).disabled=false;
 put('saveReplay','Save replay');busy.style.width='0';
}
$('saveReplay').onclick=async()=>{
 if(exporting){cancelExport();put('tip','Export canceled.');return}
 if(mode!=='sim'||!run||activity.round>1)return;
 if(run.playing)$('toggle').click();
 const token=exporting={},old=run.t,active=()=>exporting===token;
 for(const id of ['primary','back','paths','toggle','scrub','speed','compare','nextShot'])$(id).disabled=true;
 put('saveReplay','Cancel export');put('tip','Creating a silent comparison on this device…');
 const w=1440,h=540,c=canvas(w,h),g=c.getContext('2d',{alpha:false}),fps=24;
 const chunks=[],n=Math.max(2,Math.ceil(run.length*fps/Math.min(speed,1))),rate=run.length/n;
 const credit=$('credits').textContent+' '+Array.from($('credits').querySelectorAll('a'),a=>a.href).join(' ');
 let encoder,problem,endText='Export canceled.';
 try{
  encoder=new VideoEncoder({output:chunk=>{
   const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
   chunks.push({data,t:Math.round(chunk.timestamp/1000),key:chunk.type==='key'});
  },error:e=>{problem=e}});
  encoder.configure({codec:'vp8',width:w,height:h,bitrate:4500000,framerate:fps});
  for(let i=0;i<n;i++){
   if(!active())return;
   const t=i*rate,at=Math.min(clip.duration-.002,run.start+t);
   if(clip.seeking)await onEvent(clip,'seeked');
   if(!active())return;
   if(Math.abs(clip.currentTime-at)>.0001){const ready=onEvent(clip,'seeked');clip.currentTime=at;await ready}
   if(!active())return;
   run.t=t;draw(t);
   g.fillStyle='#101114';g.fillRect(0,0,w,h);
   const scale=Math.min(692/out.width,390/out.height),a=out.width*scale,b=out.height*scale;
   for(const [x,source,title] of [[18,clip,'Original'],[730,out,activity.type==='lab'&&!activity.engine.photo?'Simulated overlay':'Simulation']]){
    g.drawImage(source,x+(692-a)/2,61+(390-b)/2,a,b);
    g.font='600 24px -apple-system, Arial';g.fillStyle=x===18?'#fff':'#ffda79';g.fillText(title,x,40);
   }
   g.fillStyle='#ffda79';g.fillRect(18,463,1404*(i+1)/n,3);
   g.font='600 18px -apple-system, Arial';g.fillText('Takeover   /   '+$('source').textContent+'   /   '+Math.min(speed,1)+'×',18,493);
   g.font='15px -apple-system, Arial';g.fillStyle='#ebebeb';g.fillText(localClip?'Local video · silent excerpt and simulation':$('credits').textContent,18,521,1400);
   const f=new VideoFrame(c,{timestamp:Math.round(i*1e6/fps)});
   try{encoder.encode(f,{keyFrame:i%48===0})}finally{f.close()}
   if(encoder.encodeQueueSize>5)await encoder.flush();
   if(problem)throw problem;
   busy.style.width=100*(i+1)/n+'%';
  }
  await encoder.flush();
  if(!active())return;
  if(problem||chunks.length!==n)throw Error('Incomplete export');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(webm(chunks,w,h,fps,localClip?'Takeover local comparison':credit));a.download='Takeover-replay.webm';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  endText='Silent WebM created. Source credits are included in the file.';
 }catch{endText='Export unavailable in this browser. Try desktop Chrome.'}
 finally{
  if(encoder&&encoder.state!=='closed')encoder.close();c.width=c.height=1;
  if(active()){cancelExport();$('scrub').value=old;$('scrub').oninput({target:$('scrub')});put('tip',endText)}
 }
};
