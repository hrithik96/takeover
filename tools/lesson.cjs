// Make an offline exercise using the same samples, scoring and controls as the player.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const escapeHTML = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function render(frames, credit) {
  const body = JSON.stringify(frames);
  if (body.includes('<') || body.length > 32000000) throw Error('Invalid or oversized sample set');
  const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Takeover · Read the motion</title>
<style>${read('src/studio.css')}
${read('src/challenge.css')}
main{max-width:630px;padding:9vh 0}main p{color:var(--muted);overflow-wrap:anywhere}
main details{margin-top:28px}pre{white-space:pre-wrap}</style>
<main><b>Takeover / Motion study</b><h1>Read the motion</h1>
<p>Pick two spots and compare their strongest changes. Replay the samples at half speed to check what moved.</p>
<button id="play" class="gold">Open activity</button>
<p>This exercise includes sampled frames. It recalculates the measurements on your device each time you open it.</p>
<p>${escapeHTML(credit)} Excerpt resized, sampled and overlaid with measurements.</p>
<details><summary>Code license</summary><pre>${escapeHTML(read('LICENSE'))}</pre></details></main>
<script>${read('src/probe.js')}
const frames=${body}.map(f=>({...f,data:Uint8ClampedArray.from(atob(f.data),c=>c.charCodeAt(0))}));
const play=document.getElementById('play');
play.onclick=()=>{
  TakeoverProbe.open({frames,event:{x:.5,y:.5}});
  const quiz=document.querySelector('.probe-quiz');
  if(!quiz.hidden)quiz.click();
};
play.click();
</script></html>`;
  return require('./integrity.cjs')(html);
}

async function collect(input) {
  const stat=fs.statSync(input);
  if(!stat.isFile()||!stat.size||stat.size>60*1024*1024)throw Error('Expected a video up to 60 MiB');
  const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  try {
    const p=await browser.newPage({offline:true,serviceWorkers:'block'});
    await p.goto(pathToFileURL(path.join(root,'dist/index.html')).href);
    await p.evaluate(()=>{
      const open=TakeoverProbe.open;
      TakeoverProbe.open=item=>{
        window.lessonSamples=item.frames;
        return open(item);
      };
    });
    await p.setInputFiles('#file',input);
    await p.waitForSelector('#tryInsight',{timeout:60000});
    const frames=await p.evaluate(()=>{
      document.getElementById('probe').click();
      const samples=window.lessonSamples;
      if(!samples?.length||samples.reduce((n,f)=>n+f.data.length,0)>23000000)return null;
      return samples.map(({width,height,data,t})=>{
        let bytes='';
        for(let i=0;i<data.length;i+=8192)bytes+=String.fromCharCode(...data.subarray(i,i+8192));
        return {width,height,t,data:btoa(bytes)};
      });
    });
    if(!frames)throw Error('No suitable motion window. Try a shorter clip with a distinct change.');
    return frames;
  } finally {await browser.close()}
}

async function main([input,output,credit]) {
  if(!credit?.trim()||credit.length>2048||!output?.endsWith('.html')){
    throw Error('Usage: node tools/lesson.cjs video.mp4 exercise.html "Footage credit, source and license"');
  }
  const frames=await collect(input);
  fs.writeFileSync(output,render(frames,credit),{flag:'wx',mode:0o600});
  console.log('Saved',frames.length,'visible frames. Check the footage and attribution before sharing.');
}
module.exports={render,collect};
if(require.main===module)main(process.argv.slice(2)).catch(e=>{
  console.error(e.code||e.message.split('\n')[0]);process.exitCode=1;
});
