// Run after all three current browser reports have been collected.
// This records a development regression snapshot and leaves historical
// evaluation freeze manifests untouched.
'use strict';
const fs=require('node:fs'),{createHash}=require('node:crypto'),path=require('node:path');
process.chdir(path.join(__dirname,'..'));
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const files=['tools/vision.cjs','tools/video-model.cjs','tools/local-vision.py','tools/build.cjs','tools/integrity.cjs','tools/evaluate-current.cjs','tools/browser-eval.cjs','tests/library.cjs','dist/index.html','docs/library-results.json','docs/robustness.json','tools/robustness.cjs'];
for(const dir of ['src','examples','gallery','outdoors']){
 for(const file of fs.readdirSync(dir,{recursive:true})){
  const f=path.join(dir,file);
  if(fs.statSync(f).isFile()&&/\.(html|js|css|json|jpg|mp4)$/.test(file))files.push(f);
 }
}
const digest=hash('dist/index.html');
if(JSON.parse(fs.readFileSync('docs/robustness.json')).html!==digest)throw Error('Re-run tools/robustness.cjs');
for(const suite of ['benchmark','confirmation','replication']){
 const report=suite+'/studio-browser.json';
 if(JSON.parse(fs.readFileSync(report)).html!==digest)throw Error('Outdated '+report);
 files.push(report);
}
fs.writeFileSync('studio.sha256',files.sort().map(f=>hash(f)+'  '+f+'\n').join(''));
