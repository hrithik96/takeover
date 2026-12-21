'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
  const page=await browser.newPage({offline:true,hasTouch:true,viewport:{width:390,height:818}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.goto(pathToFileURL(resolve(__dirname,'../dist/index.html')).href);
  await page.waitForSelector('#explore');
  const area=page.locator('[data-mode=probe]'),result=page.locator('#challenge .ch-result');
  const graph=page.locator('.probe-graph'),pin=page.locator('#challenge .ch-act');
  const check=async()=>assert.ok(await page.locator('#challenge').evaluate(d=>d.matches(':modal')&&d.scrollWidth<=d.clientWidth));
  await page.evaluate(()=>{
   const width=160,height=90;
   // Red appears on the left at 75 ms. White appears on the right 235 ms later.
   const frames=[0,.075,.14,.31,.4].map(t=>{
    const data=new Uint8ClampedArray(width*height*4);
    for(let i=0;i<width*height;i++){
     const x=i%width;
     if(t>=.075&&x<60)data[4*i]=255;
     if(t>=.31&&x>100)data.fill(255,4*i,4*i+3);
     data[4*i+3]=255;
    }
    return {t,width,height,data};
   });
   const reversed=frames.map(f=>({...f,data:f.data.slice()}));
   for(const f of reversed)for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4;
    f.data.fill((x<60&&f.t>=.31)||(x>100&&f.t>=.075)?255:0,i,i+3);
   }
   const pair=TakeoverProbe.findPair(reversed);
   if(pair[0].peak!==3||pair[1].peak!==1)throw Error('Labels should follow spatial order');
   const flash=frames.map(f=>({...f,data:new Uint8ClampedArray(f.data.length).fill(f.t>.1?255:0)}));
   if(TakeoverProbe.findPair(flash)||TakeoverProbe.findPair(frames.slice(0,3)))throw Error('No distinct pair');
   TakeoverProbe.open({frames,event:{x:.25,y:.5}});
  });
  await check();
  assert.equal(await result.innerText(),'Peak at 0.075 s');
  await page.click('.probe-quiz');
  assert.ok(await graph.isHidden()&&await result.isHidden());
  await page.click('.probe-skip');
  assert.equal(await result.innerText(),'Peak at 0.075 s');
  await page.click('.probe-quiz');
  await page.tap('.probe-b');
  assert.equal(await page.innerText('#probeTitle'),'A peaked first');
  assert.equal(await result.innerText(),'B peaks 235 ms after A');
  await page.click('.probe-quiz');
  await page.keyboard.press('Enter');
  assert.equal(await page.innerText('#probeTitle'),'Correct. A peaked first');
  assert.equal(await graph.getAttribute('aria-valuenow'),'1');
  const play=page.locator('.probe-play');
  await play.click();
  assert.equal(await play.innerText(),'Stop');
  await graph.press('End');
  assert.equal(await play.innerText(),'Replay ½×');
  await play.click();
  await page.waitForFunction(()=>document.querySelector('.probe-play').textContent!=='Stop');
  assert.equal(await graph.getAttribute('aria-valuenow'),'4');
  await pin.click();
  await page.touchscreen.tap(...await area.evaluate(el=>{const r=el.getBoundingClientRect();return [r.x+r.width*.25,r.y+r.height*.5]}));
  await page.click('.ch-extra');
  assert.equal(await graph.getAttribute('aria-valuenow'),'0');
  await page.click('.ch-extra');
  await pin.click();
  const r=await area.boundingBox();
  await page.touchscreen.tap(r.x+r.width*.75,r.y+r.height*.5);
  assert.equal(await result.innerText(),'B peaks 235 ms after A');
  assert.equal(await graph.getAttribute('aria-valuenow'),'3');
  await graph.press('ArrowLeft');
  assert.equal(await graph.getAttribute('aria-valuenow'),'2');
  await graph.press('End');assert.equal(await graph.getAttribute('aria-valuenow'),'4');
  await graph.press('Home');assert.equal(await graph.getAttribute('aria-valuenow'),'0');
  await pin.click();await area.press('Enter');
  await page.mouse.move(r.x+r.width*.77,r.y+40);await page.mouse.down();
  await page.mouse.move(r.x+r.width*.25,r.y+40,{steps:6});await page.mouse.up();
  assert.equal(await result.innerText(),'B peaks 235 ms before A');
  await pin.click();await area.click();
  assert.equal(await result.innerText(),'Little change here');
  assert.ok(await pin.isDisabled());
  await area.press('Shift+ArrowLeft');await area.press('Shift+ArrowLeft');
  assert.equal(await result.innerText(),'Peak at 0.075 s');
  await page.keyboard.press('Escape');
  assert.equal(await area.count(),0);
  await page.setViewportSize({width:320,height:660});
  await page.setInputFiles('#file',resolve(__dirname,'../examples/0014.mp4'));
  await page.click('#probe');await check();
  await graph.press('End');assert.equal(await graph.getAttribute('aria-valuenow'),await graph.getAttribute('aria-valuemax'));
  await play.click();
  await page.evaluate(()=>document.getElementById('clear').click());
  assert.equal(await area.count(),0);
  assert.deepEqual(errors,[]);
  console.log('Motion inspection timings, pin, drag, keys, touch, static patch and Clear passed offline');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
