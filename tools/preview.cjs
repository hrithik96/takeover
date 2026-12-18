// Frame-by-frame comparison export for the local demonstration. No narration.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{spawn}=require('node:child_process'),{once}=require('node:events');
const root=path.resolve(__dirname,'../dist');
const uri=pathToFileURL(path.resolve(root,'index.html')).href;
(async()=>{
 const b=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 const pipe=spawn('ffmpeg',['-y','-loglevel','error','-framerate','30','-f','image2pipe','-vcodec','mjpeg','-i','-','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-movflags','+faststart','-metadata','comment=Takeover. Resized silent excerpts, overlays and alternative simulations. Physics-IQ by Motamed, Culp, Swersky, Jaini and Geirhos, copyright 2024 DeepMind Technologies Limited https://physics-iq.github.io/ https://creativecommons.org/licenses/by/4.0/ . Carom billiards by billclub https://commons.wikimedia.org/wiki/File:Carom_billiards.webm https://creativecommons.org/licenses/by/3.0/ . Full credits in docs/MEDIA.md.',path.join(root,'Comparison.mp4')],{stdio:['pipe','ignore','inherit']});
 try{
 const p=await b.newPage({viewport:{width:1240,height:935},offline:true});
 p.on('pageerror',console.error);
 await p.goto(uri);
 await p.evaluate(()=>{
 let c=document.createElement('canvas');c.width=1600;c.height=700;
 let g=c.getContext('2d'),v=document.querySelector('#clip'),out=document.querySelector('#overlay'),s=document.querySelector('#scrub');
 window.exportAt=async(t,info)=>{
   const wait=new Promise(ok=>v.addEventListener('seeked',ok,{once:true}));
   s.value=t;s.dispatchEvent(new Event('input'));await wait;
   const label=(x,y,text,sz,color='#e9eeed',weight=450)=>{g.font=weight+' '+sz+'px -apple-system, BlinkMacSystemFont, Arial';g.fillStyle=color;g.fillText(text,x,y)};
   g.fillStyle='#101416';g.fillRect(0,0,c.width,c.height);
   label(43,58,'Takeover',34,'#fcda82',680);label(245,57,info[0],31,'#f2f3f2',520);
   label(43,130,'Original',25,'#c1d5ce',600);label(812,130,info[2]?'Model over a still frame':'Simulation',25,'#ffdb83',600);
   const w=745,h=w*out.height/out.width,y=154+(420-h)/2;
   for(let [obj,x] of [[v,43],[out,812]]){
    g.save();g.beginPath();g.roundRect(x,y,w,h,13);g.clip();g.drawImage(obj,x,y,w,h);g.restore()
   }
   const end=+s.max;
   g.fillStyle='#364247';g.fillRect(43,603,1514,4);g.fillStyle='#ffda79';g.fillRect(43,603,1514*Math.min(1,t/end),4);
   label(43,655,info[1],19,'#b0c1c6');
   const msg=document.querySelector('#title').textContent;
   g.textAlign='right';label(1557,655,msg,22,'#f8db92',520);g.textAlign='left';
   return c.toDataURL('image/jpeg',.94).split(',')[1];
 }
 });
 const creditIQ='Physics-IQ  ·  © 2024 DeepMind Technologies Limited  ·  CC BY 4.0';
 for(const [id,head,credit,rate] of [
  ['jump','Change the height of a jump','Power jump · U.S. Army · Public domain · Simulated pose and timing · ⅓ speed',3],
  ['ball','Roll the ball with less speed',creditIQ+'  ·  ⅓ speed',3],
  ['e03','Drop the ball under lighter gravity',creditIQ+'  ·  ¼ speed',4],
  ['ramp','Watch where the ball turns back',creditIQ+'  ·  ½ speed',2],
  ['rebound','Change a rebound',creditIQ+'  ·  ½ speed',2],
  ['e09','Push particles through the measured flow',creditIQ+'  ·  Particle overlay',1],
  ['pool','Find a line through both balls','Carom billiards  ·  billclub  ·  CC BY 3.0  ·  Cropped excerpt and alternate shot',1]]){
   await p.click('#quickLibrary');
   await p.click('#'+id);
   await p.waitForFunction(()=>!document.querySelector('#explore').hidden);
   if(id==='e09')await p.click('#explore summary');
   await p.click(id==='jump'?'#changeJump':id==='e09'?'#stir':'#primary');await p.locator('#overlay').waitFor({state:'visible'});
   if(id==='pool'){
     await p.click('#english summary');
     await p.click('#finder');
     await p.waitForFunction(()=>document.getElementById('finder').textContent==='Restore aim');
   }
   await p.click('#primary');await p.click('#compare');
   await p.waitForFunction(()=>!document.querySelector('video').seeking);
   let end=+(await p.getAttribute('#scrub','max')),last;console.log('starting',id,end);
   for(let i=0;i<=Math.ceil(end*30*rate);i++){
     last=Buffer.from(await p.evaluate(([t,info])=>window.exportAt(t,info),[Math.min(i/(30*rate),end),[head,credit,id==='ramp'||id==='rebound']]),'base64');
     if(!pipe.stdin.write(last))await once(pipe.stdin,'drain')
   }
   for(let j=0;j<24;j++)if(!pipe.stdin.write(last))await once(pipe.stdin,'drain');
   console.log(id,await p.innerText('#title'))
 }
 }finally{
   const done=once(pipe,'close');pipe.stdin.end();await b.close();
   if((await done)[0]!==0)throw Error('FFmpeg failed');
 }
})().catch(e=>{console.error(e);process.exitCode=1})
