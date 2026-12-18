'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
try{
 const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
 const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));page.on('console',e=>{if(e.type()==='error'||e.text().includes('Analysis unavailable'))errors.push(e.text())});
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/index.html')).href);
 const ready=async()=>page.waitForFunction(()=>!document.querySelector('#title').textContent.startsWith('Finding')&&!document.querySelector('#explore').hidden);
 await ready();
 const ids=await page.locator('#examples button').evaluateAll(bs=>bs.map(b=>b.id));
 assert.equal(ids.length,41);assert.equal(new Set(ids).size,ids.length);
 await page.click('#browse');
 await page.fill('#search','jump');assert.equal(await page.locator('#examples button:visible').count(),1);
 await page.fill('#search','');await page.hover('#jump');await page.waitForSelector('#jump video');
 await page.mouse.move(1,1);assert.equal(await page.locator('#examples video').count(),0);
 const results={};
 for(const id of ids){
  const start=Date.now();
  if(!await page.evaluate(()=>document.body.classList.contains('wide')))await page.click('#quickLibrary');
  await page.click('#'+id);await ready();
  const result=await page.evaluate(()=>{
   const t=id=>document.getElementById(id).textContent;
   return {primary:t('primary'),title:t('title'),flag:t('flag'),credits:!!t('credits'),duration:document.querySelector('#clip').duration};
  });
  assert.ok(result.credits);
  assert.ok(result.primary,id+' needs a suggested action');
  const kind=await page.locator('#'+id).getAttribute('data-kind');
  const recordedRamp=process.platform==='linux' && id==='ramp' && result.primary==='Drag through time';
  if(recordedRamp){
   assert.equal(kind,'Path');
   await page.click('#primary');
   await page.waitForSelector('#overlay');
   assert.equal(await page.textContent('#flag'),'Recorded motion');
   assert.ok(await page.isHidden('#compare'));
   await page.click('#back');await ready();
  }else if(kind!=='Review'){
   await page.click(id==='jump'?'#changeJump':'#primary');
   await page.waitForSelector('#overlay');
   await page.click('#primary');await page.waitForSelector('#compare');
   result.renderer=await page.textContent('#flag');assert.equal(result.renderer==='Trajectory overlay',kind==='Path',id);
   await page.click('#compare');await page.waitForSelector('#stage.both');
   await page.click('#back');await ready();
  }else{
   await page.click('#primary');
   if(result.primary==='Try the challenge'){
    await page.waitForSelector('#reactionStart');await page.click('#reactionExit');
   }else if(result.primary==='Smooth slow-mo'){
    await page.waitForSelector('#slowView');await page.click('#slowExit');
   }else{
    await page.waitForSelector('#overlay');await page.click('#back');
   }
   await ready();
  }
  assert.deepEqual(errors,[]);results[id]={...result,ms:Date.now()-start};console.log(id,result.primary,result.title);
 }
 if(process.env.LIBRARY_REPORT)fs.writeFileSync(process.env.LIBRARY_REPORT,JSON.stringify(results,null,2)+'\n');
 for(const width of [320,390,768,1024,1440]){
  await page.setViewportSize({width,height:800});
  for(let i=0;i<2;i++){await page.click('#browse');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow '+width)}
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
