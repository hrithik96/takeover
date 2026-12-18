// Real user paths in the compiled, offline document. No test APIs in the app.
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  try{
    const errors=[];
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:820},acceptDownloads:true});
    page.setDefaultTimeout(18000);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',msg=>{if(msg.text().includes('Analysis unavailable'))errors.push(msg.text())});
    const click=id=>page.click('#'+id);
    const text=id=>page.textContent('#'+id);
    const wait=async()=>page.waitForFunction(()=>!document.querySelector('#title').textContent.startsWith('Finding'));
    const preset=async id=>{await click('quickLibrary');await click(id);await wait();assert.deepEqual(errors,[]);console.log(id,await text('title'))};
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
    const csv=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),click('download')]);
      const data=fs.readFileSync(await download.path(),'utf8');
      await download.delete();
      return data.trim().split('\r\n');
    };
    await page.goto(pathToFileURL(resolve(__dirname,'../dist/index.html')).href);
    await wait();assert.equal(await text('primary'),'Try this shot');
    await click('primary');await page.click('#english summary');await click('finder');
    await page.waitForFunction(()=>document.querySelector('#finder').textContent==='Restore aim');
    await click('finder');await click('back');
    assert.ok(await page.isHidden('#english'),'Shot tools should close on leaving aim');
    await preset('ball');assert.equal(await text('primary'),'Try a change');
    await click('primary');const before=await text('title');
    await page.locator('#overlay').press('ArrowLeft');
    assert.notEqual(await text('title'),before);
    await page.locator('#overlay').press('Enter');
    assert.match(await text('flag'),/Photographic/);
    await click('paths');assert.equal(await text('paths'),'Hide paths');
    await click('compare');await page.waitForSelector('#stage.both');assert.equal(await text('paths'),'Hide paths');await click('back');
    await page.click('#review summary');
    assert.match(await text('evidence'),/320 px wide/);
    await page.waitForSelector('#stills button:nth-child(6)');
    assert.ok(await page.isHidden('#saveSheet'));
    await click('peak');await page.waitForTimeout(350);
    assert.equal(await text('loop'),'Stop loop');
    await click('loop');
    const rows=await csv();assert.ok(rows.length>20&&rows.slice(1).every(r=>r.split(',').length===10&&r.split(',').every(v=>v!==''&&Number.isFinite(+v))));
    await preset('jump');assert.match(await text('title'),/Air time · 0\.4/);
    await click('primary');
    await page.waitForTimeout(2100);
    assert.ok(await page.evaluate(()=>clip.currentTime>1.3&&clip.currentTime<2&&!clip.paused));
    await click('loop');await page.waitForFunction(()=>!clip.seeking);
    await click('pin');await page.waitForSelector('#stage.pinned');
    await click('forward');await page.waitForFunction(()=>!clip.seeking);
    await click('pin');assert.ok(await page.isHidden('#reference'));
    const flight=await csv();assert.equal(flight.length,2);assert.ok(+flight[1].split(',')[2]>.4);
    await preset('ramp');
    if(process.platform==='linux' && await text('primary')==='Drag through time'){
      // Linux Chrome may decline the ramp fit. Verify real scrubbing, then
      // exercise the same drag-and-compare contract on another path overlay.
      await click('primary');
      assert.equal(await text('flag'),'Recorded motion');
      await page.locator('#overlay').press('ArrowRight');
      assert.match(await text('powerRead'),/Sample 2\b/);
      await click('back');
      await preset('rebound');
      assert.equal(await text('primary'),'Try a change');
    }else assert.match(await text('tip'),/Turns at/);
    await click('primary');
    const box=await page.locator('#overlay').boundingBox();
    await page.mouse.move(box.x+box.width*.35,box.y+box.height*.25);
    await page.mouse.down();await page.mouse.move(box.x+box.width*.55,box.y+box.height*.24,{steps:6});await page.mouse.up();
    await page.waitForSelector('#compare');assert.match(await text('flag'),/overlay/);
    await click('compare');
    for(const width of [320,375,768,1280]){
      await page.setViewportSize({width,height:815});await fits();
    }
    await page.setViewportSize({width:375,height:815});
    for(const id of ['peg','roll','second','magnet']){
      await preset(id);await fits();await click('primary');await fits();
      if(id==='magnet')assert.match(await text('primary'),/play|watch|resume/i);
      else {await click('primary');await page.waitForSelector('#compare');await fits()}
    }
    for(const name of ['toss','rebound','wheel']){
      await preset(name);assert.equal(await text('primary'),'Try a change');
      await page.click('#explore summary');await click('grab');await page.locator('#overlay').press('ArrowRight');assert.match(await text('powerRead'),/Sample 2/);
      await click('back');await click('primary');await click('primary');await page.waitForSelector('#compare');
    }
    await preset('basket');await fits();
    await page.click('#explore summary');
    if(await page.isVisible('#cut')){
      await click('cut');await click('choice0');await click('choice1');
      await page.waitForFunction(()=>document.querySelector('#primary').textContent==='Replay edit');
    }
    await page.setInputFiles('#file',resolve(__dirname,'../examples/0011.mp4'));await wait();
    assert.equal(await text('source'),'Private video');assert.equal(await text('primary'),'Try a change');
    await page.click('#review summary');await page.waitForSelector('#saveSheet');
    await page.click('#stills button:nth-child(3)');
    const [image]=await Promise.all([page.waitForEvent('download'),click('saveSheet')]);
    const bytes=fs.readFileSync(await image.path());
    assert.equal(bytes.readUInt16BE(0),0xffd8);assert.ok(bytes.length>5000);
    await image.delete();
    await click('clear');assert.equal(await page.locator('#stills canvas').count(),0);assert.ok(await page.isHidden('#review'));
    assert.deepEqual(errors,[]);
    console.log('PASS presets, upload, arrow and pointer control, compare, CSV, timing, pose and responsive layout');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
