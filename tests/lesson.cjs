'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {resolve,join}=require('node:path');
const fs=require('node:fs');
const {tmpdir}=require('node:os');
const {pathToFileURL}=require('node:url');
const {collect,render}=require('../tools/lesson.cjs');
(async()=>{
  const dir=fs.mkdtempSync(join(tmpdir(),'takeover-lesson-'));
  const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  try {
    const input=join(dir,'personal-name.mp4');
    fs.copyFileSync(resolve(__dirname,'../examples/0020.mp4'),input);
    const frames=await collect(input);
    const hostile='</p><script>window.unwanted=1</script>';
    const html=render(frames,hostile);
    assert(!html.includes('personal-name')&&!html.includes(dir)&&!html.includes(hostile));
    assert.throws(()=>render([{data:'<'}],''));
    assert.match(html,/script-src 'sha256-/);
    const output=join(dir,'exercise.html');
    fs.writeFileSync(output,html);
    const p=await browser.newPage({offline:true,viewport:{width:360,height:800},hasTouch:true});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    await p.goto(pathToFileURL(output).href);
    await p.waitForSelector('#challenge');
    assert.equal(await p.evaluate(()=>window.unwanted),undefined);
    assert.ok((await p.textContent('main')).includes(hostile));
    if(await p.isVisible('.probe-b')){
      await p.tap('.probe-b');assert.match(await p.innerText('.ch-result'),/ms/);
    }
    await p.click('.probe-play');await p.click('.ch-close');await p.click('#play');
    assert.ok(await p.isVisible('#challenge'));
    assert.deepEqual(errors,[]);
    console.log('Exercise export, offline reopen, escaped credit, playback and filename checks passed');
  }finally{
    await browser.close();fs.rmSync(dir,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
