// Score the actual file picker and final activity. Only the test copy exposes state.
'use strict';
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {createHash}=require('node:crypto');
const {score,errors}=require('./evaluate-current.cjs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const root=resolve(process.argv[2]);
const read=file=>readFileSync(join(root,file));
const html=readFileSync(join(__dirname,'../dist/index.html'),'utf8');
const instrumented=html.replace("load(null,'pool');\n})();",`
globalThis.testResult=()=> {
 if(scan)return null;
 const a=activity?.selection,m=a?.model;
 return {activity:activity?.type||'watch',points:a?.points||[],
   replay:activity?.grab?.map(p=>({t:p.t,x:p.x*320/out.width,y:p.y*180/out.height})),model:m&&{
   kind:m.kind,start:m.start,end:m.end,split:m.split,error:m.error,baseline:m.baseline,
   prediction:Array.from({length:200},(_,i)=>m.forecast(Math.max(m.start,i/16)))
 }};
};
})();`);
if(html===instrumented)throw Error('Cannot find test hook');
(async()=>{
 const suite=['benchmark','confirmation','replication'].find(s=>['labels.json','manifest.json'].every(file=>
  read(file).equals(readFileSync(join(__dirname,'..',s,file)))));
 if(!suite)throw Error('Unrecognized test suite');
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
  const page=await browser.newPage({offline:true}),failures=[];
  page.on('pageerror',e=>failures.push(e.message));
  page.on('console',m=>{if(m.text().includes('Analysis unavailable'))failures.push(m.text())});
  await page.goto(require('node:url').pathToFileURL(join(__dirname,'../package.json')).href);
  await page.setContent(require('../tools/integrity.cjs')(instrumented));
  const clips=JSON.parse(read('manifest.json')),results=[];
  for(const ref of JSON.parse(read('labels.json')).cases){
   const meta=clips.find(c=>c.id===ref.id);
   if(meta.file!==ref.file||meta.fps!==16||ref.fps!==16||hash(read(meta.file))!==meta.sha256)throw Error('Bad media');
   const start=Date.now();
   await page.setInputFiles('#file',join(root,meta.file));
   const answer=await (await page.waitForFunction(()=>window.testResult(),null,{timeout:25000})).jsonValue();
   if(failures.length)throw Error(failures.join(', '));
   if(answer.model)answer.model.forecast=t=>answer.model.prediction[Math.round(16*t)];
   const result=score(ref,answer);
   const replay=answer.replay?score(ref,{points:answer.replay}):null;
   results.push({...result,replayLocalized:replay?.localized??false,activity:answer.activity,ms:Date.now()-start});
   await page.click('#clear');
  }
  const group=key=>results.filter(r=>r.group===key),positive=group('positive'),marks=positive.flatMap(r=>r.marks);
  console.log(JSON.stringify({suite,browser:browser.version(),html:hash(html),harness:hash(readFileSync(__filename)),
   replayLocalized:positive.filter(r=>r.replayLocalized).length,
   localized:positive.filter(r=>r.localized).length,positives:positive.length,
   controlsSelected:group('negative').filter(r=>r.selected).length,controls:group('negative').length,
   ambiguousSelected:group('ambiguous').filter(r=>r.selected).length,ambiguous:group('ambiguous').length,
   raw:errors(marks,'rawPx'),forecast:errors(marks.filter(m=>m.future),'forecastPx'),results},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
