// Run with Playwright on NODE_PATH and Chrome installed. No server required.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const app=pathToFileURL(path.resolve(__dirname,'../dist/index.html')).href;
const video=path.resolve(__dirname,'../examples/example.mp4');

function installAudit(){
  const active=new Set(),calls=[],violations=[];
  const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
  let created=0;
  window.workers={started:0,terminated:0,messages:0};
  window.Worker=class extends Worker{
    constructor(...args){
      super(...args);
      workers.started++;
      this.addEventListener('message',()=>workers.messages++);
    }
    terminate(){workers.terminated++;super.terminate()}
  };
  URL.createObjectURL=blob=>{
    const url=create(blob);
    active.add(url);
    created++;
    return url;
  };
  URL.revokeObjectURL=url=>{
    revoke(url);
    active.delete(url);
  };
  // Detect attempted API use even if the browser blocks it or data is later erased.
  for(const [object,name] of [[window,'fetch'],[XMLHttpRequest.prototype,'send'],
    [Navigator.prototype,'sendBeacon'],[Storage.prototype,'setItem'],
    [IDBFactory.prototype,'open'],[window.CacheStorage?.prototype,'open'],
    [window.ServiceWorkerContainer?.prototype,'register']]){
    if(!object?.[name])continue;
    const original=object[name];
    object[name]=function(...args){
      calls.push(name);
      return Reflect.apply(original,this,args);
    };
  }
  addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));
  window.privacyAudit=async()=>({
    created,active:active.size,calls,violations,local:localStorage.length,session:sessionStorage.length,
    databases:(await indexedDB.databases()).length,caches:window.caches?(await caches.keys()).length:0
  });
}

(async()=>{
  const browser=await chromium.launch(process.env.CHROME_PATH?
    {executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  try{
    const context=await browser.newContext({offline:true,serviceWorkers:'block'});
    const errors=[],requests=[];
    // Allow only the local document and in-memory resources.
    context.on('request',r=>{
      if(r.url()!==app&&!/^(blob|data):/.test(r.url()))requests.push(r.url().split(':')[0]);
    });
    await context.route(/^https?:/,r=>r.abort());
    await context.addInitScript(installAudit);
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('websocket',()=>requests.push('websocket'));
    page.on('download',()=>requests.push('download'));
    page.setDefaultTimeout(30000);
    await page.goto(app);
    const file=page.locator('#file'),clear=page.locator('#clear');
    const audit=()=>page.evaluate(()=>window.privacyAudit());
    async function clean(){
      await page.locator('#empty').waitFor({state:'visible'});
      // Chromium can retain currentSrc as a string after load() empties the player.
      await page.waitForFunction(()=>{
        const v=document.querySelector('#clip');
        return v.readyState===v.HAVE_NOTHING&&v.networkState===v.NETWORK_EMPTY;
      });
      const state=await page.evaluate(()=>{
        const get=id=>document.getElementById(id);
        return get('file').files.length===0&&get('clear').hidden&&get('clip').paused&&
          !get('clip').hasAttribute('src')&&get('clip').hidden&&get('overlay').hidden&&
          get('overlay').width===1&&get('overlay').height===1&&get('primary').hidden;
      });
      assert.ok(state,'Player retained input, playback, or overlay after clear');
      const {created,...report}=await audit();
      assert.deepEqual(report,{active:0,calls:[],violations:[],local:0,session:0,databases:0,caches:0});
      assert.deepEqual(await context.cookies(),[]);
      assert.deepEqual(errors,[]);
      assert.deepEqual(requests,[]);
      assert.equal(context.pages().length,1);
      return created;
    }

    await clear.click();
    const initial=await clean();
    await file.setInputFiles(video);
    await page.waitForFunction(()=>document.querySelector('#primary').textContent==='Try this shot'&&
      document.querySelector('#source').textContent==='Private video'&&document.querySelector('#clip').readyState>=2);
    const loaded=await audit();
    assert.ok(loaded.created>initial&&loaded.active>0,'No local file URL observed');
    const originalURL=await page.locator('#clip').evaluate(v=>v.currentSrc);
    assert.match(originalURL,/^blob:/);
    await page.locator('#primary').click();
    await page.locator('#overlay').waitFor({state:'visible'});
    await clear.click();
    await clean();

    // Verify that a fresh decoder cannot reopen the previously playable URL.
    const reopened=await page.evaluate(url=>new Promise((resolve,reject)=>{
      const v=document.createElement('video');
      const timer=setTimeout(()=>reject(Error("Revocation probe timed out")),5000);
      v.onloadedmetadata=()=>{clearTimeout(timer);resolve(true)};
      v.onerror=()=>{clearTimeout(timer);resolve(false)};
      v.src=url;
    }),originalURL);
    assert.equal(reopened,false,'Local URL still playable after clear');

    const motion=path.resolve(__dirname,'../examples/0011.mp4');
    await file.setInputFiles(motion);
    await page.waitForFunction(()=>document.querySelector('#primary').textContent==='Try a change');
    assert.deepEqual(await page.evaluate(()=>workers),{started:1,terminated:1,messages:1});
    await clear.click();await clean();
    // Cancel asynchronous readers during a private upload, including
    // pending frame seeks and camera overlays. None may resurrect UI.
    for(const id of ['track','smooth','reaction','stir','tether','changeJump']){
      await file.setInputFiles(path.resolve(__dirname,'../examples/jump.mp4'));
      await page.waitForSelector('#changeJump');
      await page.evaluate(id=>{
        document.getElementById(id).click();
        if(id==='track')document.getElementById('overlay').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
        document.getElementById('clear').click();
      },id);
      await clean();
    }
    await page.click('#quickLibrary');
    await page.hover('#outdoor-hover');await page.waitForSelector('#outdoor-hover video');
    await page.mouse.move(1,1);
    await page.locator('#outdoor-hover video').waitFor({state:'detached'});
    assert.equal((await audit()).active,0,'Moving away retained the hover preview URL');
    await page.click('#quickLibrary');await clean();
    const workerCount=(await page.evaluate(()=>workers)).terminated;
    // Force cancellation after the pixels have actually entered a worker.
    await page.evaluate(()=>{
      const post=Worker.prototype.postMessage;
      Worker.prototype.postMessage=function(...args){
        post.apply(this,args);
        queueMicrotask(()=>document.querySelector('#clear').click());
      };
    });
    await file.setInputFiles(motion);
    await page.waitForFunction(n=>workers.terminated===n+1,workerCount);
    await clean();

    // Cancel a second load synchronously, before its decoder can finish.
    await page.evaluate(()=>document.querySelector('#file').addEventListener('change',()=>{
      document.querySelector('#clear').click();
    },{once:true}));
    await file.setInputFiles(video);
    assert.ok(await clean()>loaded.created);
    await file.setInputFiles({name:'broken.mp4',mimeType:'video/mp4',buffer:Buffer.from('invalid')});
    await page.waitForFunction(()=>document.querySelector('#title').textContent==='Try a different clip');
    const total=await clean();

    // Negative controls after all app checks. Use only synthetic local data.
    await page.evaluate(async()=>{
      const url=URL.createObjectURL(new Blob(['test']));
      if(!(await privacyAudit()).active)throw Error('Object URL probe missed');
      URL.revokeObjectURL(url);
      localStorage.setItem('probe','test');
      localStorage.removeItem('probe');
      await fetch('data:text/plain,test').then(()=>{throw Error('Expected connect-src denial')},()=>{});
    });
    await page.waitForFunction(async()=> (await privacyAudit()).violations.includes('connect-src'));
    const controls=await audit();
    assert.deepEqual(controls.calls,['setItem','fetch']);
    assert.equal(controls.active,0);
    assert.equal(controls.local,0);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    console.log('Privacy smoke passed. Local upload, interaction, clear, cancellation and malformed file.',
      total,'object URLs released. No external requests or observed storage writes. Probes detected.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
