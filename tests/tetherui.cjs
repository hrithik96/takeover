'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
 const p=await b.newPage({offline:true,viewport:{width:390,height:844},hasTouch:true}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(14000);
 await p.goto(pathToFileURL(resolve(__dirname,'../dist/index.html')).href);
 await p.tap('#quickLibrary');assert.ok(await p.isHidden('#viewer'));await p.tap('#jump');
 await p.tap('#moment');await p.waitForFunction(()=>document.querySelector('#moment').textContent.startsWith('Track')&&!document.querySelector('#clip').seeking);
 await p.tap('#moment');await p.waitForSelector('#overlay');await p.tap('#back');
 await p.tap('#pool');await p.tap('#explore summary');await p.tap('#tether');
 const button=name=>p.getByRole('button',{name,exact:true});
 await button('Suggest a pivot').tap();await button('Release').waitFor();
 const v=p.locator('#tetherView');await v.press('ArrowRight');await v.press('Enter');
 await p.waitForFunction(()=>!document.querySelector('#clip').paused);
 await button('Show original').tap();await button('Done').tap();await p.tap('#explore summary');await p.waitForSelector('#tools');
 assert.equal(await v.count(),0);assert.deepEqual(errors,[]);
 console.log('Mobile library, motion jump, point picker and tracked pendulum passed');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
