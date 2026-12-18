'use strict';
// Check the visible player shell as a viewer uses it: one primary action,
// optional drawers, direct aiming, labeled comparison and saved playback state.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
  for(const [name,options] of [['desktop',{viewport:{width:1440,height:975}}],['mobile',{...devices['iPhone 13']}]]){
   const page=await browser.newPage({...options,offline:true});const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(18000);
   await page.goto(pathToFileURL(resolve(__dirname,'../dist/index.html')).href);
   await page.waitForFunction(()=>document.querySelector('#primary').textContent==='Try this shot');
   const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
   const open=async id=>{assert.equal(await page.locator('#'+id).evaluate(e=>e.open),false,id+' opened unprompted');await page.click('#'+id+' summary');assert.ok(await page.locator('#'+id).evaluate(e=>e.open))};
   assert.ok(await fits());
   assert.equal(await page.locator('#examples button:visible').count(),4,'The player should show four examples, not the full library');
   for(const id of ['explore','review','english','replayTools']){
    assert.ok(await page.locator('#'+id).evaluate(e=>e.hidden||!e.open),id+' should be out of the way');
   }
   assert.ok(await page.isHidden('#saveReplay'));
   // Pause at a recorded time. Returning should restore this playhead, not the contact frame.
   await page.click('#toggle');await page.locator('#clip').evaluate(v=>new Promise(done=>{v.addEventListener('seeked',()=>done(),{once:true});v.currentTime=1.2}));
   await page.waitForFunction(()=>!document.querySelector('#clip').seeking&&document.querySelector('#clip').paused);
   const saved=await page.locator('#clip').evaluate(v=>v.currentTime);
   await page.click('#primary');assert.match(await page.textContent('#flag'),/Aim/);
   assert.ok(await page.locator('#english').isVisible());
   await open('english');
   await page.locator('[data-spin=".60"]').click();assert.equal(await page.locator('[data-spin=".60"]').getAttribute('aria-pressed'),'true');
   const box=await page.locator('#overlay').boundingBox();
   await page.mouse.click(box.x+box.width*.6,box.y+box.height*.52);
   assert.equal(await page.textContent('#primary'),'Shoot','Aiming tap must not fire');
   assert.match(await page.textContent('#flag'),/Aim/);
   assert.equal(await page.locator('#clip').evaluate(v=>v.paused),true);
   await page.click('#primary');await page.waitForFunction(()=>document.querySelector('#flag').textContent==='Your simulation');
   assert.equal(await page.locator('#replayTools').evaluate(e=>e.open),false,'Replay export should wait for the drawer');
   await open('replayTools');assert.ok(await page.isVisible('#saveReplay'));
   await page.click('#compare');await page.waitForSelector('#stage.both');
   assert.equal(await page.textContent('#attemptPane'),'Simulation');
   const panes=await page.locator('#stage').evaluate(s=>['#clip','#overlay'].map(q=>{const r=s.querySelector(q).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}}));
   for(const r of panes){assert.ok(Math.abs(r.w/r.h-1000/528)<.02,'Comparison pane should preserve the recording ratio');}
   if(name==='desktop'){
    assert.ok(Math.abs(panes[0].w-panes[1].w)<1&&Math.abs(panes[0].y-panes[1].y)<1,'Desktop panes should be side by side');
    assert.ok(panes[1].x>panes[0].x+panes[0].w);
   }else{
    assert.ok(Math.abs(panes[0].w-panes[1].w)<1&&panes[1].y>=panes[0].y+panes[0].h,'Phone panes should stack');
   }
   assert.ok(await fits());
   // Escape exits from a focused action button, not only from the canvas.
   await page.locator('#compare').focus();await page.keyboard.press('Escape');
   await page.waitForFunction(()=>document.querySelector('#primary').textContent==='Try this shot');
   assert.ok(await page.isHidden('#overlay'));assert.ok(await page.locator('#clip').evaluate(v=>v.paused));
   assert.ok(Math.abs(await page.locator('#clip').evaluate(v=>v.currentTime)-saved)<.001,'Watch original should restore the saved playhead');
   // The full catalog and filters live in Library.
   await page.click('#quickLibrary');await page.waitForSelector('#filters');
   assert.equal(await page.locator('#examples button:visible').count(),41);
   assert.ok(await page.isHidden('#viewer'));
   await page.fill('#search','jump');assert.equal(await page.locator('#examples button:visible').count(),1);
   await page.fill('#search','no-such-video');assert.ok(await page.isVisible('#noMatches'));
   await page.click('#resetFilter');assert.equal(await page.locator('#examples button:visible').count(),41);
   await page.keyboard.press('Escape');assert.ok(await page.isVisible('#viewer'));assert.ok(await fits());
   if(name==='mobile'){
    const boxes=await page.locator('#rail').evaluate(r=>['#toggle','#scrub','#time','#speed'].map(q=>r.querySelector(q).getBoundingClientRect().toJSON()));
    for(let i=1;i<boxes.length;i++)assert.ok(boxes[i].x>=boxes[i-1].x+boxes[i-1].width,'Playback controls overlap');
   }
   assert.deepEqual(errors,[]);console.log(name+' PASS single action, drawers, aim without firing, labeled panes, Escape, saved playhead, library and controls');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
