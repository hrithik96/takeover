// Exercise actual quantized weights in Chrome, including the failure boundary.
// Run npm run build:vision first. All browser traffic is checked below.
'use strict';
const {resolve,extname}=require('node:path');
const {createServer}=require('node:http');
const {once}=require('node:events');
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const site=process.env.VISION_SITE?resolve(process.env.VISION_SITE):resolve(__dirname,'../dist/site');
const assets=['vision-worker.js','bank.json','ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs',
 'ort-wasm-simd-threaded.wasm','vision_model_quantized.onnx'].map(name=>'/vision/'+name);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.json':'application/json','.html':'text/html'};
const extra=['smol-worker.js','video-language.js','smol-files.mjs','tokenizer.json',
 'onnx/vision_encoder_q4.onnx','onnx/embed_tokens_int8.onnx','onnx/decoder_model_merged_q4.onnx'].map(name=>'/vision/'+name);
const seen=[],errors=[];
let fail=false,hold=false,held;
const server=createServer((req,res)=>{
 const url=req.url;
 seen.push(url);
 if(req.method!=='GET'||!['/','/favicon.ico',...assets,...extra].includes(url)){
  errors.push(req.method+' '+url);return res.writeHead(403).end();
 }
 if(url==='/favicon.ico')return res.writeHead(204).end();
 if(url.endsWith('.onnx')){
  if(fail)return res.writeHead(200).end('invalid model');
  if(hold){held=res;return}
 }
 const file=site+(url==='/'?'/index.html':url);
 res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(60000);
  page.on('request',r=>{if(/^https?:/.test(r.url())&&(!r.url().startsWith(origin+'/')||r.method()!=='GET'||r.postData()))errors.push(r.url())});
  page.on('pageerror',e=>errors.push(e.message));
  const wait=()=>page.waitForSelector('#tryInsight'),detail=()=>page.innerText('#visionDetail');
  await page.goto(origin+'/#ai');await wait();
  assert.match(await detail(),/CLIP/);
  assert.equal(await page.innerText('#visionTitle'),'Follow the liquid');
  assert.ok(assets.every(name=>seen.includes(name)));
  await page.tap('#study');
  assert.match(await page.innerText('#challengeQuestion'),/surface of the liquid/);
  assert.equal(await page.locator('.ch-image').getAttribute('role'),'slider');
  await page.waitForFunction(()=>document.querySelector('#challenge canvas').width===960,null,{timeout:8000});
  await page.tap('.ch-act');
  assert.match(await page.innerText('.ch-result'),/pixels changed/);
  await page.tap('.ch-close');
  await page.tap('#tryInsight');
  assert.match(await page.innerText('#challengeQuestion'),/whole frame/);
  await page.locator('#challenge .ch-image').tap();
  assert.match(await page.innerText('#challenge'),/frame diagonal/);
  assert.match(await page.innerText('#chHint'),/Brighter gold/);
  const pair=await page.locator('.ch-times span').allTextContents();
  await page.tap('.ch-extra');
  assert.deepEqual(await page.locator('.ch-times span').allTextContents(),pair);
  assert.match(pair[0],/^Before/);
  assert.match(pair[1],/^Peak/);
  await page.tap('.ch-close');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const file={name:'private-personal-name.mp4',mimeType:'video/mp4',buffer:fs.readFileSync(resolve(__dirname,'../gallery/c02.mp4'))};
  await page.setInputFiles('#file',file);await wait();
  assert.equal(await page.innerText('#visionTitle'),'Follow the liquid');
  assert.match(await detail(),/CLIP/);
  assert.ok(!(await page.innerText('body')).includes(file.name));
  assert.ok(!seen.some(url=>extra.includes(url)),'Second model loaded before opt-in');
  const started=page.waitForRequest(r=>r.url().endsWith('smol-worker.js'));
  await page.click('#deeper');await started;
  await page.click('#deeper');
  await page.waitForFunction(()=>!document.querySelector('#askHere').disabled);
  assert.match(await detail(),/CLIP/);
  if(process.env.VISION_DEEP){
   await page.click('#deeper');
   await page.waitForFunction(()=>!document.querySelector('#askHere').disabled,null,{timeout:240000});
   assert.ok(extra.every(url=>seen.includes(url)));
   assert.match(await detail(),/SmolVLM2|No clear second match/);
   console.log('SmolVLM2 finished:',await detail());
  }
  await page.click('#clear');
  // Even with the HTTP cache disabled, selecting another moment of one
  // recording must not transfer another copy of the model.
  const pendulum={...file,buffer:fs.readFileSync(resolve(__dirname,'../examples/blocked.mp4'))};
  const loads=()=>seen.filter(s=>s.endsWith('vision_model_quantized.onnx')).length;
  await page.setInputFiles('#file',pendulum);await wait();
  const count=loads(),current=page.locator('#sceneSwitch [aria-pressed=true]');
  const original=await current.getAttribute('aria-label'),title=await page.innerText('#visionTitle');
  await page.locator('#sceneSwitch [aria-pressed=false]').first().click();await wait();
  assert.notEqual(await current.getAttribute('aria-label'),original);
  assert.equal(loads(),count);
  await page.getByRole('button',{name:original,exact:true}).click();await wait();
  assert.equal(await page.innerText('#visionTitle'),title);
  assert.equal(loads(),count);
  await page.click('#clear');
  assert.equal(await page.locator('#sceneSwitch button').count(),0);
  fail=true;await page.setInputFiles('#file',file);await wait();
  assert.match(await detail(),/AI unavailable/);
  await page.click('#tryInsight');await page.waitForSelector('#challenge');
  await page.keyboard.press('Escape');await page.click('#clear');
  fail=false;hold=true;
  const pending=page.waitForRequest(r=>r.url().endsWith('.onnx'));
  await page.setInputFiles('#file',file);await pending;
  await page.click('#clear');held?.end('discard');
  await page.waitForSelector('#empty');
  assert.equal(await page.textContent('#visionTitle'),'');
  assert.ok(await page.isHidden('#insight'));
  // Opt-in local automatic mode is selected at page startup. Navigate
  // away first so a hash-only change cannot leave the previous closure live.
  hold=false;
  await page.goto('about:blank');
  const deepStarts=()=>seen.filter(n=>n.endsWith('smol-worker.js')).length;
  const beforeAuto=deepStarts();
  await page.goto(origin+'/#auto');await wait();
  assert.match(await detail(),/CLIP/);
  assert.equal(deepStarts(),beforeAuto,'A supported theme should skip the second pass');
  const uncertain={...file,buffer:fs.readFileSync(resolve(__dirname,'../examples/magnet.mp4'))};
  const automatic=page.waitForRequest(r=>r.url().endsWith('smol-worker.js'));
  await page.setInputFiles('#file',uncertain);await automatic;
  await page.waitForSelector('#deeper:text("Cancel")');
  assert.ok(await page.isVisible('#tryInsight'));
  await page.tap('#deeper');
  await page.waitForSelector('#deeper:text("Look closer")');
  assert.equal(deepStarts(),beforeAuto+1);
  await page.click('#clear');
  assert.deepEqual(errors,[]);
  console.log('Real CLIP preset and renamed upload, touch score, corrupt weights, Clear and asset-only network checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.closeAllConnections();server.close()});
