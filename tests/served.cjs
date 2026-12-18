// Loopback-only test of the standalone page, including touch emulation and fallback.
'use strict';
const {chromium}=require('playwright');
const {createServer}=require('node:http');
const {once}=require('node:events');
const {execFileSync}=require('node:child_process');
const {readFileSync,mkdtempSync,rmSync,truncateSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const assert=require('node:assert/strict');
const app=readFileSync(join(__dirname,'../dist/index.html'));
const dir=mkdtempSync(join(tmpdir(),'takeover-test-'));
const requests=[],errors=[];
const server=createServer((req,res)=>{
  requests.push([req.method,req.url]);
  if(req.url!=='/'||req.method!=='GET')return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(app);
});
(async()=>{
 let browser;
 try{
  const large=join(dir,'oversized.mp4'),portrait=join(dir,'portrait.mp4');
  writeFileSync(large,'');truncateSync(large,60*1024*1024+1);
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=360x640:rate=24:duration=2.4',
   '-c:v','libx264','-pix_fmt','yuv420p',portrait]);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(!r.url().startsWith(url)&&!/^(blob|data):/.test(r.url()))errors.push('unexpected origin')});
  p.setDefaultTimeout(25000);
  await p.addInitScript(()=>{
    Object.defineProperty(window,'VideoDecoder',{value:undefined});
    Object.defineProperty(window,'Worker',{value:undefined});
  });
  await p.goto(url);
  const ready=()=>p.waitForFunction(()=>!document.querySelector('#title').textContent.startsWith('Finding'));
  await ready();
  await p.tap('#primary');
  await p.locator('#overlay').scrollIntoViewIfNeeded();
  const rect=await p.locator('#overlay').boundingBox();
  const x=rect.x+rect.width*.5,y=rect.y+rect.height*.5;
  const cdp=await p.context().newCDPSession(p);
  await p.touchscreen.tap(x,y);
  for(const [type,dx] of [['touchStart',0],['touchMove',55],['touchMove',82],['touchEnd',0]]){
   await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+dx,y}]});
  }
  await p.waitForSelector('#compare');
  await p.setInputFiles('#file',large);
  assert.match(await p.textContent('#empty'),/60 MiB/);
  await p.setInputFiles('#file',portrait);await ready();
  assert.equal(await p.evaluate(()=>document.querySelector('#clip').videoHeight),640);
  await p.tap('#review summary');
  await p.waitForSelector('#stills button:nth-child(6)');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.setInputFiles('#file',join(__dirname,'../examples/jump.mp4'));await ready();
  assert.match(await p.textContent('#title'),/Air time/);
  await p.tap('#clear');
  assert.deepEqual(errors,[]);
  assert.deepEqual(requests.filter(([,path])=>path!=='/favicon.ico'),[['GET','/']]);
  console.log('PASS loopback, touch shot, size cap, portrait review, jump without WebCodecs or Worker, no upload');
 }finally{
  await browser?.close();server.close();rmSync(dir,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
