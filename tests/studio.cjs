'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
 const p=await b.newPage({offline:true,acceptDownloads:true,viewport:{width:1420,height:940}}),errors=[];
 p.setDefaultTimeout(20000);p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(path.resolve(__dirname,'../dist/index.html')).href);
 const click=id=>p.click('#'+id),wait=id=>p.waitForSelector('#'+id);
 await p.setInputFiles('#file',path.resolve(__dirname,'../examples/jump.mp4'));
 await click('changeJump');await wait('overlay');
 const first=await p.textContent('#title');
 await p.locator('#overlay').press('ArrowDown');assert.notEqual(await p.textContent('#title'),first);
 await click('primary');await click('compare');await wait('stage.both');await p.click('#replayTools summary');
 const [d]=await Promise.all([p.waitForEvent('download'),click('saveReplay')]);
 const file=await d.path();
 const data=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',file]));
 assert.equal(data.streams.length,1);const v=data.streams[0];
 assert.equal(v.codec_name,'vp8');assert.ok(+v.nb_read_frames>=24);assert.equal(v.width,1440);
 assert.equal(data.format.tags.title,'Takeover local comparison');
 execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-']);
 console.log(v.nb_read_frames,'VP8 comparison frames',data.format.duration,'seconds');
 await d.delete();await click('back');await wait('changeJump');
 await click('quickLibrary');await click('e09');await p.click('#explore summary');await click('stir');await wait('overlay');assert.match(await p.textContent('#title'),/Stir/);
 await click('primary');await click('compare');await wait('stage.both');await click('back');await wait('explore');
 await click('pool');await click('primary');await click('primary');await p.click('#replayTools summary');await click('saveReplay');await click('clear');
 await wait('empty');assert.equal(await p.locator('#saveReplay').isVisible(),false);assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
