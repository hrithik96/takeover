// Run with Node, Playwright and Chrome. Extra file arguments are optional
// eight-second, 16 fps 4K clips for measuring full-rate sampling.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

(async()=>{
  const source=path.resolve(__dirname,'../src/decode.js');
  const browser=await chromium.launch(process.env.CHROME_PATH ?
    {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(source).href);
    await page.setContent('<input type=file>');
    await page.addScriptTag({path:source});
    const input=page.locator('input');
    const examples=['example','movement','second','blocked'].map(name=>path.resolve(__dirname,'../examples',name+'.mp4'));
    for (const file of [...examples,...process.argv.slice(2)]) {
      const extra=!examples.includes(file);
      await input.setInputFiles(file);
      const info=await page.evaluate(async()=>{
        const file=document.querySelector('input').files[0];
        const start=performance.now(), progress=[];
        const frames=await decodeSamples(file,{width:320,height:180,limit:10.1,hz:24,
          signal:new AbortController().signal,onProgress:t=>progress.push(t)});
        if (!frames) throw Error('No decoded frames for '+file.name);
        return {
          ms:Math.round(performance.now()-start),
          valid:frames.every(({t,width,height,data},i)=>width===320 && height===180 &&
            data instanceof Uint8ClampedArray && data.length===320*180*4 && data[3]===255 &&
            t===progress[i] && (i ? t>frames[i-1].t : t===0) && t<=10.1),
          times:frames.map(f=>f.t)
        };
      });
      assert.ok(info.valid);
      assert.ok(info.times.length>90 && info.times.length<=243);
      if (extra) assert.deepEqual(info.times,Array.from({length:128},(_,i)=>i/16));
      if (file===examples[0]) {
        assert.equal(info.times.length,243);
        for (const t of info.times) assert.ok(Math.abs(t*30000/1001-Math.round(t*30000/1001))<1e-7);
      }
      if (file===examples[1]) {
        assert.ok(info.times.includes(.32) && info.times.includes(.6));
        assert.ok(!info.times.some(t=>t>.32 && t<.6));
      }
      console.log(path.basename(file),info.times.length,'frames in',info.ms,'ms');
    }
    // Reproduce a display-size correction even on platforms that ignore
    // pixel aspect metadata. Preserve the actual VideoFrame and pixel data.
    await input.setInputFiles(examples[1]);
    const aspect=await page.evaluate(async()=>{
      const file=document.querySelector('input').files[0];
      const sample=()=>decodeSamples(file,{width:320,height:180,limit:1,hz:24});
      const proto=VideoFrame.prototype;
      const original=Object.getOwnPropertyDescriptor(proto,'displayWidth');
      try {
        const width=value=>Object.defineProperty(proto,'displayWidth',{configurable:true,get:()=>value});
        width(626);
        const corrected=await sample();
        width(4097);
        const oversized=await sample();
        return [corrected?.length>0,oversized===null];
      } finally { Object.defineProperty(proto,'displayWidth',original); }
    });
    assert.deepEqual(aspect,[true,true],'Allow aspect correction but enforce dimension limits');
    // Compare actual pixels with an independent video-element seek on
    // B-frames. Seek just inside each frame to avoid rounding at boundaries.
    await input.setInputFiles(examples[0]);
    const differences=await page.evaluate(async()=>{
      const file=document.querySelector('input').files[0], width=1000, height=528;
      const frames=await decodeSamples(file,{width,height,limit:1,hz:30});
      const v=document.createElement('video'), canvas=document.createElement('canvas');
      canvas.width=width;
      canvas.height=height;
      const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
      const url=URL.createObjectURL(file), diffs=[];
      try {
        await new Promise((resolve,reject)=>{
          v.onloadeddata=resolve;
          v.onerror=()=>reject(Error('media load'));
          v.src=url;
        });
        for (const i of [1,2,5,14,28]) {
          const {t,data}=frames[i];
          await new Promise((resolve,reject)=>{
            v.onseeked=resolve;
            v.onerror=()=>reject(Error('media seek'));
            v.currentTime=t+.003;
          });
          ctx.drawImage(v,0,0,width,height);
          const ref=ctx.getImageData(0,0,width,height).data;
          const error=pixels=>{
            let total=0;
            for (let j=0;j<data.length;j++) total+=Math.abs(pixels[j]-ref[j]);
            return total/data.length;
          };
          diffs.push([error(frames[i-1].data),error(data),error(frames[i+1].data)]);
        }
      } finally { URL.revokeObjectURL(url) }
      return diffs;
    });
    console.log('Mean per channel error for previous, selected and next frame',differences);
    assert.ok(differences.every(([prev,now,next])=>now<5 && now<prev && now<next));
    await input.setInputFiles(examples[3]);
    const bounds=await page.evaluate(async()=>{
      const file=document.querySelector('input').files[0];
      const sample=(opts={})=>decodeSamples(file,{width:80,height:45,limit:20,...opts});
      const small=await sample();
      const large=await sample({width:640,height:360});
      const short=await sample({limit:1,hz:4});
      const invalid=[];
      for (const opts of [{hz:0},{width:NaN},{height:-1},{width:4096,height:4096},{limit:Infinity}])
        invalid.push(await sample(opts));
      const aborted=[];
      for (const stage of ['before','read','decode']) {
        const c=new AbortController();
        if (stage==='before') c.abort();
        const pending=sample({signal:c.signal,onProgress:()=>c.abort()});
        if (stage==='read') c.abort();
        try { await pending; aborted.push('resolved') } catch(e) { aborted.push(e.name) }
      }
      const saved=globalThis.VideoDecoder;
      globalThis.VideoDecoder=undefined;
      try { invalid.push(await sample()) } finally { globalThis.VideoDecoder=saved }
      return {small:small.length,large:large.length,end:large.at(-1).t,short:short.map(f=>f.t),invalid,aborted};
    });
    assert.equal(bounds.small,300);
    assert.equal(bounds.large,Math.floor(85000000/(640*360*4)));
    assert.ok(bounds.end>19.9);
    assert.deepEqual(bounds.short,[0,7/30,.5,22/30,1]);
    assert.deepEqual(bounds.invalid,Array(6).fill(null));
    assert.deepEqual(bounds.aborted,Array(3).fill('AbortError'));

    // Mutate table headers in the bundled fixture. No frame
    // should be sent to a decoder when the container fails validation.
    const fixture=fs.readFileSync(examples[3]);
    const mutations=[
      ['ftyp',-4,2],['moov',-4,0xffffffff],['tkhd',44,0],['elst',8,2],
      ['mvhd',16,0],['mdhd',16,0],['stsz',12,0xffffffff],['stts',12,0xffffffff],
      ['stsc',12,0],['stsc',16,0xffffffff],['stco',12,1],['stss',12,2],
      ['ctts',8,0],['avcC',4,0],['avc1',0,'hvc1']
    ].map(([tag,offset,value])=>{
      const index=fixture.lastIndexOf(tag);
      assert.ok(index>=4,tag);
      return [index+offset,typeof value==='string'?Buffer.from(value).readUInt32BE():value,tag];
    });
    const malformed=await page.evaluate(async mutations=>{
      const file=document.querySelector('input').files[0], opts={width:80,height:45,limit:1};
      const raw=await file.arrayBuffer(), bad=[];
      const saved=globalThis.VideoDecoder;
      let calls=0;
      globalThis.VideoDecoder=class { constructor(){ calls++; throw Error('unexpected decode') } };
      try {
        for (const [index,value,tag] of mutations) {
          const bytes=raw.slice(0);
          new DataView(bytes).setUint32(index,value);
          if ((await decodeSamples(new Blob([bytes]),opts))!==null || calls) bad.push(tag);
          calls=0;
        }
        const fragment=new Blob([file,new Uint8Array([0,0,0,8]),'moof']);
        for (const blob of [fragment,file.slice(0,6),file.slice(0,file.size-1),new Blob(Array(24).fill(file))]) {
          if ((await decodeSamples(blob,opts))!==null || calls) bad.push(blob.size);
        }
      } finally { globalThis.VideoDecoder=saved }
      return bad;
    },mutations);
    assert.deepEqual(malformed,[]);
    assert.deepEqual(errors,[]);
    console.log('Passed timing, capacity, cancellation and malformed MP4 checks.');
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1});
