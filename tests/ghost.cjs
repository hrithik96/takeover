// Exercise the final camera layer on its own. Test-only hooks in this page.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const file=process.argv[2]||path.resolve(__dirname,'../dist/index.html');
(async()=>{
 const b=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
 for(const fallback of [false,true]){
 const p=await b.newPage({offline:true,viewport:{width:1240,height:900}});
 let source=fs.readFileSync(file,'utf8').replace('const matte=createMatte(still,s,future);','const matte=createMatte(still,s,future);window.test={matte,strike,s};');
 if(fallback)source=source.replace("load(null,'pool');\n})();","globalThis.makeCameraGPU=null;load(null,'pool');\n})();");
 await p.setContent(require('../tools/integrity.cjs')(source));
 for(const name of ['pool','second']){
 if(name!=='pool'){await p.click('#quickLibrary');await p.click('#'+name)}
 await p.waitForFunction(()=>!document.getElementById('primary').hidden);
 const summary=await p.evaluate(async fallback=>{
 const {matte,strike,s}=window.test,v=document.querySelector('video'),w=v.videoWidth,h=v.videoHeight;
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const g=c.getContext('2d',{willReadFrequently:true}), [tl,tr,br,bl]=s.quad;
 let maxWarm=0,maxContaminated=0,frames=0,backend=new Set(),peak=0,oldRim=0;
 const at=(a,b,x)=>a[1]+(x-a[0])*(b[1]-a[1])/(b[0]-a[0]);
 const edge=(a,b,y)=>a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]);
 for(let i=0;i<210;i+=fallback?5:1){
  const t=strike+i/30;if(t>=v.duration-.01)break;
  await new Promise(done=>{v.onseeked=done;v.currentTime=t});
  matte.start(g,v,t,i>102);let {e:dx,f:dy}=g.getTransform();matte.end(g);
  const d=g.getImageData(0,0,w,h).data;
  let warm=0,bad=0;
  for(let y=Math.max(0,Math.floor(tl[1]+dy-8));y<Math.min(h,br[1]+dy+6);y+=2){
   for(let x=Math.max(0,Math.ceil(edge(tl,bl,y-dy)+dx));x<Math.min(w,edge(tr,br,y-dy)+dx);x+=2){
    if(y<at(tl,tr,x-dx)+dy-6||y>at(bl,br,x-dx)+dy)continue;
    let j=4*(x+w*y),r=d[j],a=d[j+1],b=d[j+2];
    if(r>75&&r>b+8)warm++;
    if(r>70&&r>a-12)bad++;
   }
  }
  const [x,y,r]=s.balls[2];
  for(let q=-8;q<0;q++)for(let k=-6;k<=6;k++){
   let j=4*(Math.round(x+dx+r*k/10)+w*Math.round(y+dy+r*q/10));
   oldRim=Math.max(oldRim,d[j]-d[j+1]);
  }
  if(bad>maxContaminated){maxContaminated=bad;peak=i}
  maxWarm=Math.max(maxWarm,warm);backend.add(matte.renderer);frames++;
 }
 return {backend:[...backend],frames,maxWarm,maxContaminated,oldRim,peak}
 },fallback);
 console.log(name,fallback?'forced fallback':'default',summary);
 assert.ok(summary.frames>25&&summary.maxWarm===0&&summary.maxContaminated===0&&summary.oldRim<8);
 if(fallback)assert.deepEqual(summary.backend,['Canvas 2D']);
 }
 await p.close()
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
