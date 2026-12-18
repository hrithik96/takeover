// Offline, compiled player. Force skipped pairs only after a real preview.
'use strict';
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
  const page=await browser.newPage({offline:true,viewport:{width:390,height:844}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(18000);
  const click=id=>page.click('#'+id),text=id=>page.textContent('#'+id);
  await page.goto(pathToFileURL(resolve(__dirname,'../dist/index.html')).href);
  await page.waitForFunction(()=>!document.querySelector('#primary').hidden);
  const time=()=>page.$eval('#clip',v=>v.currentTime);
  const before=await time();
  const open=()=>page.click('#explore summary');
  await open();await click('smooth');await page.waitForSelector('#slowView');
  await page.waitForFunction(()=>+document.querySelector('#slowSeek').value>1);
  await click('slowPlay');assert.equal(await text('slowPlay'),'Play');
  const step=()=>page.$eval('#slowSeek',e=>{e.value=1;e.dispatchEvent(new Event('input'))});
  await step();assert.match(await text('slowBar'),/Estimated/);
  const pixels=()=>page.$eval('#slowView',c=>Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data.slice(0,80)));
  await click('slowRecorded');assert.match(await text('slowBar'),/Held/);
  const held=await pixels();assert.ok(held.some(Boolean));
  await page.press('#slowSeek','Home');assert.deepEqual(await pixels(),held);
  await page.press('#slowSeek','End');assert.equal(await text('slowPlay'),'Replay');
  await click('slowPlay');assert.equal(await text('slowPlay'),'Pause');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click('slowExit');assert.ok(Math.abs(await time()-before)<.002);
  assert.equal(await page.locator('#slowView,#slowBar').count(),0);
  await page.evaluate(()=>{globalThis.interpolateFrame=()=>null});
  await open();await click('smooth');await page.waitForFunction(()=>document.querySelector('#tip').textContent.includes('No reliable intermediate'));
  assert.ok(await page.isVisible('#clip'));
  await page.evaluate(()=>{document.querySelector('#smooth').click();document.querySelector('#clear').click()});
  await page.waitForSelector('#empty');assert.equal(await page.locator('#slowView,#slowBar').count(),0);
  assert.deepEqual(errors,[]);console.log('Slow motion playback, comparison, fallback and cleanup passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
