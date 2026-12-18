// Exercise the ordinary file picker after common re-encoding operations.
// This measures whether a control is offered, not whether a trajectory is correct.
'use strict';
const fs=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {execFileSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');
const {chromium}=require('playwright');
const root=join(__dirname,'..');
const demo=join(root,'dist/index.html');
const dir=fs.mkdtempSync(join(tmpdir(),'takeover-stress-'));
const transforms={
  source:[],
  small:['-vf','scale=480:-2','-crf','23'],
  compressed:['-crf','35'],
  sparse:['-vf','fps=12','-crf','23']
};
const samples=['0011','0020','example','second','blocked','movement','magnet','jump','e14','e21','c03','0014'];
const digest=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
(async()=>{
 let b;
 try{
  b=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  const page=await b.newPage({offline:true,viewport:{width:1152,height:780}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.text().includes('Analysis unavailable'))errors.push(m.text())});
  await page.goto(pathToFileURL(demo).href);
  await page.click('#clear');
  const results=[];
  for(const name of samples){
   const src=join(root,'examples',name+'.mp4');
   const cases={};
   for(const [op,args] of Object.entries(transforms)){
    const file=op==='source'?src:join(dir,'test.mp4');
    if(op!=='source')execFileSync('ffmpeg',['-v','error','-y','-i',src,'-an','-c:v','libx264','-threads','4',
      '-preset','fast','-pix_fmt','yuv420p',...args,file]);
    await page.setInputFiles('#file',file);
    await page.waitForFunction(()=>!document.getElementById('title').textContent.startsWith('Finding'));
    const result=await page.evaluate(()=>{
      const text=id=>document.getElementById(id).textContent;
      const action=text('primary')||(!document.getElementById('cut').hidden?'Choose the cut':'Review');
      const title=text('title');
      return {title,action};
    });
    if(errors.length)throw Error(errors.join('; '));
    if(result.title==='Try a different clip')throw Error('Decoder rejected generated clip');
    cases[op]={...result,sha256:digest(file),sameAction:result.action===(cases.source||result).action};
    await page.click('#clear');
   }
   results.push({name,cases});
  }
  const retained=Object.fromEntries(Object.keys(transforms).map(k=>[k,results.filter(r=>r.cases[k].sameAction).length]));
  console.log(JSON.stringify({html:digest(demo),browser:b.version(),transforms,retained,results},null,2));
 }finally{await b?.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
