'use strict';
// Exercise each licensed frame, the foreground isolation and actual cue raster.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
  const page=await browser.newPage({offline:true});
  for(const name of ['detect','map','cue','bridge'])await page.addScriptTag({path:path.join(__dirname,'../src/'+name+'.js')});
  for(const [id,file,time] of [['pool','example',3.0796875],['second','second',1.9109375]]){
   const bytes=fs.readFileSync(path.join(__dirname,'../examples/'+file+'.mp4')).toString('base64');
   const result=await page.evaluate(async ({id,time,bytes})=>{
    const v=document.createElement('video');
    await new Promise((resolve,reject)=>{v.onloadedmetadata=resolve;v.onerror=reject;v.src='data:video/mp4;base64,'+bytes});
    await new Promise(resolve=>{v.onseeked=resolve;v.currentTime=time});
    const w=v.videoWidth,h=v.videoHeight;
    function canvas(){const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})}
    const still=canvas(),out=canvas();still.drawImage(v,0,0);
    const img=still.getImageData(0,0,w,h),s=detectCarom(img),reg=registerTable(s),order=[0,1,2];
    const make=sample=>createBridge(still.canvas,s,reg,order,sample),bridge=make(id);
    const turn={angle:bridge.angle,power:3.55,side:0};
    const draw=(t,changes={},layout=reg.layout)=>bridge.draw(out,layout,{...turn,...changes},t);
    const clear=()=>out.clearRect(0,0,w,h),pixels=()=>out.getImageData(0,0,w,h).data;
    const rejected=!make('private')&&!make(id==='pool'?'second':'pool')&&
      !draw(null,{angle:turn.angle+.08})&&!draw(null,{side:1})&&
      !draw(null,{},[[0,0],...reg.layout.slice(1)])&&!pixels().some(Boolean);
    // Isolate the photographed layer, including at the original ball positions.
    const cue=drawCue;window.drawCue=()=>{};draw(null);const photo=pixels();window.drawCue=cue;
    let residue=0;
    for(const [x,y,r] of s.balls)for(let j=0;j<h;j++)for(let i=0;i<w;i++){
     if((i-x)**2+(j-y)**2<(1.95*r)**2&&photo[(w*j+i)*4+3])residue++;
    }
    clear();draw(null);const aimed=pixels();
    clear();draw(0);const hit=pixels();
    const [fx,fy]=id==='pool'?[104,274]:[570,306];let handError=0;
    for(let j=fy;j<fy+5;j++)for(let i=fx;i<fx+5;i++)for(let c=0;c<4;c++){
     const n=4*(w*j+i)+c;handError=Math.max(handError,Math.abs(hit[n]-img.data[n]));
    }
    clear();cue(out,reg,reg.layout,turn.angle,turn.power,0,0);const bare=pixels();
    const [x,y,r]=s.balls[0];let tipError=0,near=0,early=0,contactMismatch=0;
    for(let j=Math.floor(y-r*2);j<y+r*2;j++)for(let i=Math.floor(x-r*2);i<x+r*2;i++){
     const n=4*(w*j+i);
     if(Math.hypot(i-x,j-y)>r*1.9)continue;
     if(aimed[n+3]>128&&Math.hypot(i-x,j-y)<r+2)early++;
     if(bare[n+3]>128&&Math.hypot(i-x,j-y)<r+2)near++;
     if((bare[n+3]>128)!==(hit[n+3]>128))contactMismatch++;
     for(let k=n;k<n+4;k++)tipError=Math.max(tipError,Math.abs(hit[k]-bare[k]));
    }
    clear();draw(.23);const removed=!pixels().some(Boolean);
    return {residue,handError,near,early,tipError,contactMismatch,rejected,removed};
   },{id,time,bytes});
   console.log(id,result);
   assert.equal(result.residue,0);assert.equal(result.handError,0);assert.ok(result.near>0);
   assert.equal(result.early,0);
   assert.equal(result.contactMismatch,0,'The bridge must preserve the cue contact silhouette');
   // A clipped canvas and an unclipped canvas can round edge colors differently.
   assert.ok(result.tipError<=2,'Contact channels differ by more than 2/255');
   assert.ok(result.rejected&&result.removed);
  }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
